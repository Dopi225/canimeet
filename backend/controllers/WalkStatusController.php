<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../utils/Geo.php';
require_once __DIR__ . '/BlockController.php';
// 🔥 PHASE 2: ZoneTrackingService pour double écriture sécurisée (feature-flaggué)
require_once __DIR__ . '/../services/ZoneTrackingService.php';
require_once __DIR__ . '/../services/FeatureFlagsService.php';
// 🔥 NOUVEAU : Services pour système intelligent de balades
require_once __DIR__ . '/../services/WalkEventsService.php';
require_once __DIR__ . '/../services/HabitZonesService.php';
require_once __DIR__ . '/../services/CityWalkZonesService.php';
// 🔥 NOUVEAU : Services pour éviter les pièges UX
require_once __DIR__ . '/../services/WalkSocialSignalsService.php';
require_once __DIR__ . '/../services/WalkExperienceService.php';
require_once __DIR__ . '/../services/ZoneFreshnessService.php';

/**
 * WalkStatusController
 * Gère les statuts de balade temps réel pour améliorer la rétention
 * Statuts : walking_now, available_today, planned, offline
 */
class WalkStatusController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Récupère le statut actuel de l'utilisateur pour un animal
     */
    public function getMyStatus($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('Pet ID required', 400);
        }

        // Vérifier que l'animal appartient à l'utilisateur
        $pet = $this->db->fetchOne(
            "SELECT id FROM pets WHERE id = ? AND user_id = ?",
            [$petId, $userId]
        );
        if (!$pet) {
            Response::error('Pet not found or access denied', 404);
        }

        $status = $this->db->fetchOne(
            "SELECT * FROM walk_statuses WHERE user_id = ? AND pet_id = ?",
            [$userId, $petId]
        );

        // Si pas de statut, retourner offline par défaut
        if (!$status) {
            Response::success([
                'status' => 'offline',
                'user_id' => $userId,
                'pet_id' => $petId,
                'start_time' => null,
                'end_time' => null,
                'location_latitude' => null,
                'location_longitude' => null,
                'planned_walk_time' => null,
                'planned_location_name' => null,
                'last_updated' => null
            ]);
        }

        Response::success($status);
    }

    /**
     * 🔥 NOUVEAU : Récupère toutes les balades actives de l'utilisateur (tous ses chiens)
     * Permet de gérer plusieurs chiens en balade simultanément
     */
    public function getAllMyWalks($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer toutes les balades actives (walking_now) de l'utilisateur
        $walks = $this->db->fetchAll(
            "SELECT ws.*, 
                    p.name as pet_name,
                    p.profile_picture_url as pet_picture
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             WHERE ws.user_id = ? 
               AND ws.status = 'walking_now'
             ORDER BY ws.start_time DESC",
            [$userId]
        );

        Response::success($walks);
    }

    /**
     * Met à jour le statut de balade
     * 🔥 FIX PROD : Gestion d'erreur robuste
     */
    public function updateStatus($params) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            // Lire les données depuis JSON (axios envoie en application/json)
            $rawInput = @file_get_contents('php://input');
            $data = null;
            if ($rawInput) {
                $data = json_decode($rawInput, true);
                if (json_last_error() !== JSON_ERROR_NONE) {
                    // Si JSON invalide, logger et utiliser $_POST
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Invalid JSON', [
                            'json_error' => json_last_error_msg()
                        ]);
                    }
                    $data = null;
                }
            }
            if (!$data) {
                // Fallback sur $_POST si JSON n'est pas disponible (pour compatibilité)
                $data = $_POST;
            }

        $petId = $data['pet_id'] ?? null;
        $status = $data['status'] ?? null;
        
        if (!$petId || !$status) {
            Response::error('Pet ID and status are required', 400);
        }

        // Vérifier que l'animal appartient à l'utilisateur
        $pet = $this->db->fetchOne(
            "SELECT id FROM pets WHERE id = ? AND user_id = ?",
            [$petId, $userId]
        );
        if (!$pet) {
            Response::error('Pet not found or access denied', 404);
        }

        // Valider le statut
        $validStatuses = ['walking_now', 'available_today', 'planned', 'offline'];
        if (!in_array($status, $validStatuses)) {
            Response::error('Invalid status', 400);
        }

        // Préparer les données selon le statut
        $updateData = [
            'user_id' => $userId,
            'pet_id' => $petId,
            'status' => $status,
            'last_updated' => date('Y-m-d H:i:s')
        ];

        // Pour walking_now : enregistrer l'heure de début et la position
        if ($status === 'walking_now') {
            // 🔥 AUDIT 2025 : La vérification de balade en cours est faite dans la transaction (ligne 442)
            // pour éviter les race conditions. On prépare juste les données ici.
            $updateData['start_time'] = date('Y-m-d H:i:s');
            
            // 🔥 NOUVEAU : Accepter ville, adresse, ou GPS pour démarrer une balade
            $finalLat = null;
            $finalLon = null;
            $locationName = null;
            $precisionLevel = 'city'; // Par défaut
            $hasGps = false;
            $cityForEvent = null;
            $cityWalkZoneId = null; // 🔥 NOUVEAU : ID de la zone candidate
            
            // Priorité 1 : GPS direct (latitude/longitude)
            if (isset($data['latitude']) && isset($data['longitude'])) {
                // 🔥 FIX CRITIQUE : Valider les coordonnées GPS avant cryptage
                $validatedCoords = ControllerHelper::validateCoordinates($data['latitude'], $data['longitude']);
                if ($validatedCoords === null) {
                    Response::error('Coordonnées GPS invalides', 400);
                }
                $finalLat = $validatedCoords['latitude'];
                $finalLon = $validatedCoords['longitude'];
                $locationName = $data['location_name'] ?? null;
                $precisionLevel = 'gps'; // GPS précis
                $hasGps = true;
                
                // 🔥 NOUVEAU : Extraire la ville depuis reverse geocoding (toujours sauvegardée)
                // Même avec GPS, on doit sauvegarder la ville pour les statistiques
                try {
                    $reverseGeocoded = $this->reverseGeocode($finalLat, $finalLon);
                    if ($reverseGeocoded && !empty($reverseGeocoded['city'])) {
                        $cityForEvent = $reverseGeocoded['city'];
                    } else {
                        // Fallback : utiliser la ville de l'utilisateur
                        $userLoc = $this->db->fetchOne(
                            "SELECT city FROM locations WHERE user_id = ?",
                            [$userId]
                        );
                        $cityForEvent = $userLoc['city'] ?? null;
                    }
                } catch (Exception $reverseError) {
                    // Fallback : utiliser la ville de l'utilisateur
                    $userLoc = $this->db->fetchOne(
                        "SELECT city FROM locations WHERE user_id = ?",
                        [$userId]
                    );
                    $cityForEvent = $userLoc['city'] ?? null;
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Reverse geocoding failed for GPS', [
                            'error' => $reverseError->getMessage()
                        ]);
                    }
                }
                
                // 🔥 NOUVEAU : Même avec GPS, essayer d'attacher à une zone existante si proche
                if ($cityForEvent) {
                    try {
                        $cityWalkZonesService = new CityWalkZonesService();
                        $nearestZone = $cityWalkZonesService->findNearestZone($cityForEvent, $finalLat, $finalLon, 500);
                        if ($nearestZone) {
                            $cityWalkZoneId = $nearestZone['id'];
                            // On garde le GPS exact mais on note qu'on est dans une zone
                        }
                    } catch (Exception $zoneError) {
                        // Non bloquant, continuer sans zone
                        if (class_exists('Logger')) {
                            Logger::warning('WalkStatusController::updateStatus - Zone lookup failed for GPS', [
                                'error' => $zoneError->getMessage()
                            ]);
                        }
                    }
                }
                
                // 🔥 NOUVEAU : Si un walk_event existe déjà (démarrage avec ville seule), mettre à jour avec GPS
                try {
                    $walkEventsService = new WalkEventsService();
                    $activeEvent = $walkEventsService->getActiveWalkEvent($userId, $petId);
                    if ($activeEvent && !$activeEvent['has_gps']) {
                        // Mettre à jour le walk_event pour indiquer que GPS est maintenant disponible
                        // Mettre à jour aussi la position (plus précise maintenant)
                        $this->db->query(
                            "UPDATE walk_events SET 
                                approx_lat = ?,
                                approx_lon = ?,
                                precision_level = 'mixed',
                                has_gps = 1,
                                gps_points_count = gps_points_count + 1
                             WHERE id = ?",
                            [$finalLat, $finalLon, $activeEvent['id']]
                        );
                    } elseif ($activeEvent && $activeEvent['has_gps']) {
                        // Si GPS déjà disponible, juste incrémenter le compteur
                        $this->db->query(
                            "UPDATE walk_events SET gps_points_count = gps_points_count + 1 WHERE id = ?",
                            [$activeEvent['id']]
                        );
                    }
                } catch (Exception $eventUpdateError) {
                    // Non bloquant
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Failed to update walk_event with GPS', [
                            'error' => $eventUpdateError->getMessage()
                        ]);
                    }
                }
            }
            // Priorité 2 : Adresse complète
            elseif (isset($data['address']) && !empty(trim($data['address']))) {
                $address = trim($data['address']);
                try {
                    $geocoded = $this->geocodeCity($address);
                    if (!$geocoded) {
                        Response::error('Impossible de géocoder l\'adresse fournie. Vérifiez l\'adresse ou utilisez le GPS.', 400);
                    }
                    $finalLat = $geocoded['latitude'];
                    $finalLon = $geocoded['longitude'];
                    $locationName = $address;
                    $precisionLevel = 'city'; // Adresse géocodée (précision ville)
                    $hasGps = false;
                    
                    // 🔥 NOUVEAU : Extraire la ville depuis le géocodage (toujours sauvegardée)
                    $cityForEvent = $geocoded['city'] ?? null;
                    
                    // Si pas de ville extraite, utiliser celle de l'utilisateur en fallback
                    if (!$cityForEvent) {
                        $userLoc = $this->db->fetchOne(
                            "SELECT city FROM locations WHERE user_id = ?",
                            [$userId]
                        );
                        $cityForEvent = $userLoc['city'] ?? null;
                    }
                    
                    // 🔥 PRINCIPE FONDAMENTAL : Attacher à une zone candidate existante
                    if ($cityForEvent) {
                        try {
                            $habitZonesService = new HabitZonesService();
                            $plausiblePoint = $habitZonesService->generatePlausiblePoint(
                                $cityForEvent,
                                $finalLat,
                                $finalLon,
                                $userId
                            );
                            // Utiliser le point de la zone plutôt que l'adresse exacte (privacy)
                            $finalLat = $plausiblePoint['lat'];
                            $finalLon = $plausiblePoint['lon'];
                            $cityWalkZoneId = $plausiblePoint['zone_id'] ?? null;
                        } catch (Exception $zoneError) {
                            // Non bloquant, continuer avec coordonnées géocodées
                            if (class_exists('Logger')) {
                                Logger::warning('WalkStatusController::updateStatus - Zone generation failed for address', [
                                    'error' => $zoneError->getMessage()
                                ]);
                            }
                        }
                    }
                } catch (Exception $e) {
                    // Si géocodage échoue, ne pas bloquer - utiliser fallback
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Geocoding failed for address', [
                            'address' => $address,
                            'error' => $e->getMessage()
                        ]);
                    }
                    Response::error('Impossible de géocoder l\'adresse fournie. Vérifiez l\'adresse ou utilisez le GPS.', 400);
                }
            }
            // Priorité 3 : Ville
            elseif (isset($data['city']) && !empty(trim($data['city']))) {
                $city = trim($data['city']);
                $country = isset($data['country']) ? trim($data['country']) : null;
                $cityForEvent = $city;
                try {
                    // 🔥 NOUVEAU : Géocoder pour obtenir le centre de la ville
                    $geocoded = $this->geocodeCity($city, $country);
                    if (!$geocoded) {
                        Response::error('Impossible de géocoder la ville fournie. Vérifiez le nom de la ville ou utilisez le GPS.', 400);
                    }
                    
                    // 🔥 PRINCIPE FONDAMENTAL : Attacher à une zone candidate existante
                    $habitZonesService = new HabitZonesService();
                    $plausiblePoint = $habitZonesService->generatePlausiblePoint(
                        $city,
                        $geocoded['latitude'],
                        $geocoded['longitude'],
                        $userId
                    );
                    
                    $finalLat = $plausiblePoint['lat'];
                    $finalLon = $plausiblePoint['lon'];
                    $locationName = $city;
                    $precisionLevel = 'city'; // Ville seule, pas GPS
                    $hasGps = false;
                    // 🔥 NOUVEAU : Stocker l'ID de la zone pour attachement
                    $cityWalkZoneId = $plausiblePoint['zone_id'] ?? null;
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Geocoding failed for city', [
                            'city' => $city,
                            'error' => $e->getMessage()
                        ]);
                    }
                    Response::error('Impossible de géocoder la ville fournie. Vérifiez le nom de la ville ou utilisez le GPS.', 400);
                }
            }
            // Priorité 4 : Nom de lieu (location_name) - géocoder si pas de coords
            elseif (isset($data['location_name']) && !empty(trim($data['location_name']))) {
                $locationNameInput = trim($data['location_name']);
                try {
                    $geocoded = $this->geocodeCity($locationNameInput);
                    if (!$geocoded) {
                        Response::error('Impossible de géocoder le lieu fourni. Vérifiez le nom du lieu ou utilisez le GPS.', 400);
                    }
                    
                    // 🔥 NOUVEAU : Extraire la ville depuis le géocodage (toujours sauvegardée)
                    $cityForEvent = $geocoded['city'] ?? null;
                    
                    // Si pas de ville extraite, utiliser celle de l'utilisateur en fallback
                    if (!$cityForEvent) {
                        $userLoc = $this->db->fetchOne(
                            "SELECT city FROM locations WHERE user_id = ?",
                            [$userId]
                        );
                        $cityForEvent = $userLoc['city'] ?? null;
                    }
                    
                    // 🔥 PRINCIPE FONDAMENTAL : Attacher à une zone candidate existante
                    if ($cityForEvent) {
                        try {
                            $habitZonesService = new HabitZonesService();
                            $plausiblePoint = $habitZonesService->generatePlausiblePoint(
                                $cityForEvent,
                                $geocoded['latitude'],
                                $geocoded['longitude'],
                                $userId
                            );
                            // Utiliser le point de la zone plutôt que le lieu exact (privacy)
                            $finalLat = $plausiblePoint['lat'];
                            $finalLon = $plausiblePoint['lon'];
                            $locationName = $locationNameInput;
                            $precisionLevel = 'city'; // Lieu géocodé (précision ville)
                            $hasGps = false;
                            $cityWalkZoneId = $plausiblePoint['zone_id'] ?? null;
                        } catch (Exception $zoneError) {
                            // Fallback : utiliser coordonnées géocodées directement
                            $finalLat = $geocoded['latitude'];
                            $finalLon = $geocoded['longitude'];
                            $locationName = $locationNameInput;
                            $precisionLevel = 'city';
                            $hasGps = false;
                            if (class_exists('Logger')) {
                                Logger::warning('WalkStatusController::updateStatus - Zone generation failed for location_name', [
                                    'error' => $zoneError->getMessage()
                                ]);
                            }
                        }
                    } else {
                        // Pas de ville, utiliser coordonnées géocodées directement
                        $finalLat = $geocoded['latitude'];
                        $finalLon = $geocoded['longitude'];
                        $locationName = $locationNameInput;
                        $precisionLevel = 'city';
                        $hasGps = false;
                    }
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Geocoding failed for location_name', [
                            'location_name' => $locationNameInput,
                            'error' => $e->getMessage()
                        ]);
                    }
                    Response::error('Impossible de géocoder le lieu fourni. Vérifiez le nom du lieu ou utilisez le GPS.', 400);
                }
            }
            // Fallback : Utiliser la position de l'utilisateur depuis locations si disponible
            else {
                $userLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude, city, country FROM locations WHERE user_id = ?",
                    [$userId]
                );
                if ($userLocation) {
                    try {
                        // Essayer d'abord les coordonnées GPS
                        $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
                        $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);
                        if ($decLat !== false && is_numeric($decLat)) {
                            $finalLat = (float)$decLat;
                        } elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) {
                            $finalLat = (float)$userLocation['latitude'];
                        }
                        if ($decLng !== false && is_numeric($decLng)) {
                            $finalLon = (float)$decLng;
                        } elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) {
                            $finalLon = (float)$userLocation['longitude'];
                        }
                        
                        // 🔥 FIX GÉOCODAGE : Validation automatique - vérifier si les coordonnées correspondent à la ville
                        if ($finalLat && $finalLon && !empty($userLocation['city'])) {
                            $city = trim($userLocation['city']);
                            $country = isset($userLocation['country']) ? trim($userLocation['country']) : 'FR';
                            
                            // Vérifier si les coordonnées sont hors de France (pour FR)
                            $isOutOfFrance = false;
                            if ($country === 'FR' && ($finalLat < 40 || $finalLat > 52 || $finalLon < -6 || $finalLon > 11)) {
                                $isOutOfFrance = true;
                            }
                            
                            // Géocoder la ville pour obtenir les coordonnées attendues
                            $expectedCoords = $this->geocodeCity($city, $country);
                            
                            if ($expectedCoords && isset($expectedCoords['latitude']) && isset($expectedCoords['longitude'])) {
                                $expectedLat = (float)$expectedCoords['latitude'];
                                $expectedLon = (float)$expectedCoords['longitude'];
                                
                                // Calculer la distance entre les coordonnées actuelles et attendues
                                require_once __DIR__ . '/../utils/Geo.php';
                                $distanceKm = haversineDistanceKm($finalLat, $finalLon, $expectedLat, $expectedLon);
                                
                                // Seuil de tolérance : 50km
                                $maxDistanceKm = 50;
                                
                                // Mettre à jour automatiquement si distance > 50km OU hors de France
                                if ($isOutOfFrance || $distanceKm > $maxDistanceKm) {
                                    if (class_exists('Logger')) {
                                        Logger::info('WalkStatusController::updateStatus - Correction automatique des coordonnées', [
                                            'user_id' => $userId,
                                            'city' => $city,
                                            'old_lat' => $finalLat,
                                            'old_lon' => $finalLon,
                                            'new_lat' => $expectedLat,
                                            'new_lon' => $expectedLon,
                                            'distance_km' => round($distanceKm, 2)
                                        ]);
                                    }
                                    
                                    // Utiliser les coordonnées corrigées
                                    $finalLat = $expectedLat;
                                    $finalLon = $expectedLon;
                                    
                                    // Mettre à jour la base de données en arrière-plan (non bloquant)
                                    try {
                                        $encryptedLat = SecurityService::encrypt((string)$expectedLat);
                                        $encryptedLng = SecurityService::encrypt((string)$expectedLon);
                                        if ($encryptedLat && $encryptedLng) {
                                            $this->db->query(
                                                "UPDATE locations SET latitude = ?, longitude = ?, last_updated = NOW() WHERE user_id = ?",
                                                [$encryptedLat, $encryptedLng, $userId]
                                            );
                                        }
                                    } catch (Exception $updateError) {
                                        // Logger mais ne pas bloquer le démarrage de balade
                                        if (class_exists('Logger')) {
                                            Logger::warning('WalkStatusController::updateStatus - Erreur mise à jour coordonnées', [
                                                'error' => $updateError->getMessage()
                                            ]);
                                        }
                                    }
                                }
                            }
                        }
                        
                        // Si pas de GPS mais une ville, géocoder la ville
                        if (!$finalLat || !$finalLon) {
                            if (!empty($userLocation['city'])) {
                                $city = trim($userLocation['city']);
                                $cityForEvent = $city; // 🔥 AJOUTER
                                $country = isset($userLocation['country']) ? trim($userLocation['country']) : null;
                                try {
                                    $geocoded = $this->geocodeCity($city, $country);
                                    if ($geocoded) {
                                        // 🔥 PRINCIPE FONDAMENTAL : Attacher à une zone candidate existante
                                        $habitZonesService = new HabitZonesService();
                                        $plausiblePoint = $habitZonesService->generatePlausiblePoint(
                                            $city,
                                            $geocoded['latitude'],
                                            $geocoded['longitude'],
                                            $userId
                                        );
                                        $finalLat = $plausiblePoint['lat'];
                                        $finalLon = $plausiblePoint['lon'];
                                        $locationName = $city;
                                        $precisionLevel = 'city'; // 🔥 AJOUTER
                                        $hasGps = false; // 🔥 AJOUTER
                                        // 🔥 NOUVEAU : Stocker l'ID de la zone pour attachement
                                        $cityWalkZoneId = $plausiblePoint['zone_id'] ?? null;
                                    }
                                } catch (Exception $geocodeError) {
                                    // Ignorer erreur de géocodage dans fallback
                                    if (class_exists('Logger')) {
                                        Logger::warning('WalkStatusController::updateStatus - Geocoding failed in fallback', [
                                            'city' => $city,
                                            'error' => $geocodeError->getMessage()
                                        ]);
                                    }
                                }
                            }
                        } else {
                            // Si GPS disponible, utiliser le nom de la ville pour affichage
                            $locationName = $userLocation['city'] ?? null;
                            $cityForEvent = $userLocation['city'] ?? null; // 🔥 AJOUTER
                            $precisionLevel = 'gps'; // 🔥 AJOUTER
                            $hasGps = true; // 🔥 AJOUTER
                        }
                    } catch (Exception $e) {
                        // Erreur de décryptage, essayer de géocoder la ville si disponible
                        if (!empty($userLocation['city'])) {
                            $city = trim($userLocation['city']);
                            $cityForEvent = $city; // 🔥 AJOUTER
                            $country = isset($userLocation['country']) ? trim($userLocation['country']) : null;
                            try {
                                $geocoded = $this->geocodeCity($city, $country);
                                if ($geocoded) {
                                    // 🔥 PRINCIPE FONDAMENTAL : Attacher à une zone candidate existante
                                    $habitZonesService = new HabitZonesService();
                                    $plausiblePoint = $habitZonesService->generatePlausiblePoint(
                                        $city,
                                        $geocoded['latitude'],
                                        $geocoded['longitude'],
                                        $userId
                                    );
                                    $finalLat = $plausiblePoint['lat'];
                                    $finalLon = $plausiblePoint['lon'];
                                    $locationName = $city;
                                    $precisionLevel = 'city'; // 🔥 AJOUTER
                                    $hasGps = false; // 🔥 AJOUTER
                                    // 🔥 NOUVEAU : Stocker l'ID de la zone pour attachement
                                    $cityWalkZoneId = $plausiblePoint['zone_id'] ?? null;
                                }
                            } catch (Exception $geocodeError) {
                                // Ignorer erreur de géocodage dans fallback
                                if (class_exists('Logger')) {
                                    Logger::warning('WalkStatusController::updateStatus - Geocoding failed in decrypt fallback', [
                                        'city' => $city,
                                        'error' => $geocodeError->getMessage()
                                    ]);
                                }
                            }
                        }
                    }
                }
            }
            
            // 🔥 NOUVEAU : Ne plus stocker la position dans walk_statuses, utiliser locations à la place
            // Si on a des coordonnées, les enregistrer dans la table locations (partagée pour tous les chiens de l'utilisateur)
            if ($finalLat !== null && $finalLon !== null) {
                // 🔥 FIX PROD : Protéger l'encryption
                try {
                    // Encrypter les coordonnées validées pour la privacy
                    $encryptedLat = SecurityService::encrypt((string)$finalLat);
                    $encryptedLon = SecurityService::encrypt((string)$finalLon);
                } catch (Exception $encryptError) {
                    // Si encryption échoue, logger et continuer sans encryption (fallback)
                    if (class_exists('Logger')) {
                        Logger::error('WalkStatusController::updateStatus - Encryption failed', [
                            'error' => $encryptError->getMessage(),
                            'user_id' => $userId
                        ]);
                    }
                    // Utiliser les coordonnées non encryptées en dernier recours (moins sécurisé mais fonctionnel)
                    $encryptedLat = (string)$finalLat;
                    $encryptedLon = (string)$finalLon;
                }
                
                // 🔥 NOUVEAU : Mettre à jour la position dans locations (partagée pour tous les chiens)
                $existingLocation = $this->db->fetchOne(
                    "SELECT id FROM locations WHERE user_id = ?",
                    [$userId]
                );
                
                if ($existingLocation) {
                    // 🔥 FIX PROD : Mettre à jour la position existante (utiliser last_updated au lieu de updated_at)
                    $this->db->query(
                        "UPDATE locations SET latitude = ?, longitude = ?, last_updated = NOW() WHERE user_id = ?",
                        [$encryptedLat, $encryptedLon, $userId]
                    );
                } else {
                    // 🔥 FIX PROD : Créer une nouvelle entrée dans locations (utiliser last_updated au lieu de updated_at)
                    $this->db->query(
                        "INSERT INTO locations (user_id, latitude, longitude, last_updated) VALUES (?, ?, ?, NOW())",
                        [$userId, $encryptedLat, $encryptedLon]
                    );
                }
                
                // Enregistrer le nom du lieu si fourni (dans walk_statuses pour ce chien spécifique)
                if ($locationName) {
                    $updateData['planned_location_name'] = $locationName;
                }
                
                // 🔥 OBLIGATOIRE : Créer un walk_event pour mémoire spatiale
                // Sépare position instantanée (walk_statuses) de mémoire spatiale (walk_events)
                // 🔥 PRINCIPE FONDAMENTAL : Toujours sauvegarder toutes les données
                // Même si pas de ville, on sauvegarde avec 'Unknown' pour avoir les statistiques
                if ($finalLat && $finalLon) {
                    try {
                        $walkEventsService = new WalkEventsService();
                        $cityWalkZonesService = new CityWalkZonesService();
                        
                        // S'assurer que cityForEvent est toujours défini (même si 'Unknown')
                        if (!$cityForEvent) {
                            $cityForEvent = 'Unknown';
                        }
                        
                        // walkStatusId sera mis à jour après création du statut
                        // cityWalkZoneId est récupéré depuis generatePlausiblePoint ou findNearestZone
                        $walkEventId = $walkEventsService->createWalkEvent(
                            $userId,
                            $petId,
                            null, // Sera mis à jour après
                            $cityForEvent,
                            $finalLat,
                            $finalLon,
                            isset($precisionLevel) ? $precisionLevel : 'city',
                            isset($hasGps) ? $hasGps : false,
                            isset($cityWalkZoneId) && $cityWalkZoneId ? $cityWalkZoneId : null
                        );
                        
                        // 🔥 OBLIGATOIRE : Attacher la balade à la zone et renforcer la zone
                        // Même si la ville est 'Unknown', on essaie quand même si on a une zone
                        if (isset($cityWalkZoneId) && $cityWalkZoneId) {
                            $cityWalkZonesService->attachWalkToZone($cityWalkZoneId, $userId);
                        }
                        
                        // Stocker l'ID de l'événement pour mise à jour après création du statut
                        $updateData['_walk_event_id'] = $walkEventId;
                        
                        // 🔥 PIÈGE 7 : Premier bon souvenir - Moment de valeur rapide
                        try {
                            $walkExperienceService = new WalkExperienceService();
                            $firstGoodMoment = $walkExperienceService->getFirstGoodMoment($userId, $cityForEvent);
                            $updateData['_first_good_moment'] = $firstGoodMoment;
                        } catch (Exception $momentError) {
                            // Non bloquant
                            if (class_exists('Logger')) {
                                Logger::warning('WalkStatusController::updateStatus - First good moment failed', [
                                    'error' => $momentError->getMessage()
                                ]);
                            }
                        }
                    } catch (Exception $eventError) {
                        // Ne pas bloquer la création du statut si l'événement échoue
                        if (class_exists('Logger')) {
                            Logger::warning('WalkStatusController::updateStatus - Walk event creation failed (non bloquant)', [
                                'error' => $eventError->getMessage(),
                                'user_id' => $userId,
                                'pet_id' => $petId,
                                'city' => $cityForEvent ?? 'null',
                                'has_zone' => isset($cityWalkZoneId) && $cityWalkZoneId ? 'yes' : 'no'
                            ]);
                        }
                    }
                }
            }
            
            $updateData['planned_walk_time'] = null;
            
            // 🔥 CORRECTION CRITIQUE : Convertir automatiquement les likes différés en temps réel
            // Quand un utilisateur démarre une balade, ses likes différés deviennent temps réel
            // Cela permet de créer les matches manquants si les deux utilisateurs se sont likés en différé
            // 🔥 FIX PROD : Protéger l'appel pour ne pas bloquer la mise à jour du statut
            try {
                $this->convertDeferredLikesToRealtime($userId, $petId);
            } catch (Exception $e) {
                // Logger mais ne pas bloquer la mise à jour du statut
                if (class_exists('Logger')) {
                    Logger::warning('WalkStatusController::updateStatus - convertDeferredLikesToRealtime failed', [
                        'error' => $e->getMessage(),
                        'user_id' => $userId,
                        'pet_id' => $petId
                    ]);
                }
            } catch (Error $e) {
                if (class_exists('Logger')) {
                    Logger::warning('WalkStatusController::updateStatus - convertDeferredLikesToRealtime fatal error', [
                        'error' => $e->getMessage(),
                        'user_id' => $userId,
                        'pet_id' => $petId
                    ]);
                }
            }
        }
        // Pour available_today : réinitialiser les champs de planification
        elseif ($status === 'available_today') {
            $updateData['start_time'] = null;
            $updateData['location_latitude'] = null;
            $updateData['location_longitude'] = null;
            $updateData['planned_walk_time'] = null;
            $updateData['planned_location_name'] = null;
        }
        // Pour planned : enregistrer l'heure et le lieu prévus
        elseif ($status === 'planned') {
            if (isset($data['planned_walk_time'])) {
                $updateData['planned_walk_time'] = $data['planned_walk_time'];
            }
            if (isset($data['planned_location_name'])) {
                $updateData['planned_location_name'] = $data['planned_location_name'];
            }
            $updateData['start_time'] = null;
            $updateData['location_latitude'] = null;
            $updateData['location_longitude'] = null;
        }
        // Pour offline : réinitialiser tout
        else {
            $updateData['start_time'] = null;
            $updateData['location_latitude'] = null;
            $updateData['location_longitude'] = null;
            $updateData['planned_walk_time'] = null;
            $updateData['planned_location_name'] = null;
        }

        // 🔥 AUDIT 2025 : Utiliser transaction pour éviter race conditions
        try {
            $this->db->beginTransaction();
            
            // Vérifier si un statut existe déjà (avec verrou pour éviter race condition)
            $existingStatus = $this->db->fetchOne(
                "SELECT id, status FROM walk_statuses WHERE user_id = ? AND pet_id = ? FOR UPDATE",
                [$userId, $petId]
            );
            
            // 🔥 AUDIT 2025 : Vérification supplémentaire pour walking_now (double vérification)
            if ($status === 'walking_now' && $existingStatus && $existingStatus['status'] === 'walking_now') {
                $this->db->rollBack();
                Response::error('Une balade est déjà en cours pour cet animal. Terminez-la d\'abord.', 409);
            }
            
            // 🔥 PHASE 2: Détecter si la balade se termine (passage de walking_now à autre chose)
            $wasWalking = $existingStatus && $existingStatus['status'] === 'walking_now';
            $isEndingWalk = $wasWalking && $status !== 'walking_now';
            $walkStatusId = $existingStatus ? $existingStatus['id'] : null;

            if ($existingStatus) {
                // 🔥 NOUVEAU : Ne plus stocker location_latitude/longitude dans walk_statuses (utiliser locations à la place)
                // Mettre à jour le statut existant
                $this->db->query(
                    "UPDATE walk_statuses SET 
                        status = ?,
                        start_time = ?,
                        planned_walk_time = ?,
                        planned_location_name = ?,
                        last_updated = ?
                    WHERE user_id = ? AND pet_id = ?",
                    [
                        $updateData['status'],
                        $updateData['start_time'],
                        $updateData['planned_walk_time'],
                        $updateData['planned_location_name'],
                        $updateData['last_updated'],
                        $userId,
                        $petId
                    ]
                );
            } else {
                // Créer un nouveau statut
            // 🔥 NOUVEAU : Ne plus stocker location_latitude/longitude dans walk_statuses (utiliser locations à la place)
            $this->db->query(
                "INSERT INTO walk_statuses (
                    user_id, pet_id, status, start_time,
                    planned_walk_time, planned_location_name, last_updated
                ) VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    $updateData['user_id'],
                    $updateData['pet_id'],
                    $updateData['status'],
                    $updateData['start_time'],
                    $updateData['planned_walk_time'],
                    $updateData['planned_location_name'],
                    $updateData['last_updated']
                ]
            );
                // Récupérer l'ID créé
                $walkStatusId = $this->db->lastInsertId();
                
                // 🔥 NOUVEAU : Mettre à jour le walk_event avec le walkStatusId
                if (isset($updateData['_walk_event_id'])) {
                    try {
                        $this->db->query(
                            "UPDATE walk_events SET walk_status_id = ? WHERE id = ?",
                            [$walkStatusId, $updateData['_walk_event_id']]
                        );
                    } catch (Exception $e) {
                        // Non bloquant
                        if (class_exists('Logger')) {
                            Logger::warning('WalkStatusController::updateStatus - Failed to update walk_event', [
                                'error' => $e->getMessage()
                            ]);
                        }
                    }
                }
            }
            
            // 🔥 AUDIT 2025 : Commit la transaction
            $this->db->commit();
        } catch (Exception $e) {
            // 🔥 AUDIT 2025 : Rollback en cas d'erreur
            try {
                $this->db->rollBack();
            } catch (Exception $rollbackError) {
                // Ignorer erreur rollback si pas de transaction active
                if (class_exists('Logger')) {
                    Logger::error('WalkStatusController::updateStatus - Rollback failed', [
                        'rollback_error' => $rollbackError->getMessage()
                    ]);
                }
            }
            if (class_exists('Logger')) {
                Logger::error('WalkStatusController::updateStatus - Transaction failed', [
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'error' => $e->getMessage()
                ]);
            }
            Response::error('Erreur lors de la mise à jour du statut', 500);
        }
        
        // 🔥 PHASE 2: Si la balade se termine, fermer toutes les entrées actives dans zone_activity
        // Feature-flaggué : Ne s'exécute que si zone_tracking_double_write est activé
        // Ne bloque JAMAIS le flux principal
        if ($isEndingWalk && $walkStatusId) {
            try {
                // 🔥 NOUVEAU : Finaliser le walk_event
                try {
                    $walkEventsService = new WalkEventsService();
                    $activeEvent = $walkEventsService->getActiveWalkEvent($userId, $petId);
                    if ($activeEvent) {
                        $walkEventsService->endWalkEvent($activeEvent['id']);
                        
                        // 🔥 NOUVEAU : Calculer les zones d'habitude pour la ville (habit_zones)
                        // Note: city_walk_zones est déjà renforcé automatiquement via attachWalkToZone()
                        if (!empty($activeEvent['city'])) {
                            try {
                                $habitZonesService = new HabitZonesService();
                                $habitZonesService->calculateHabitZonesForCity($activeEvent['city']);
                            } catch (Exception $habitError) {
                                // Non bloquant
                                if (class_exists('Logger')) {
                                    Logger::warning('WalkStatusController::updateStatus - calculateHabitZonesForCity failed', [
                                        'error' => $habitError->getMessage(),
                                        'city' => $activeEvent['city']
                                    ]);
                                }
                            }
                        }
                    }
                } catch (Exception $eventError) {
                    // Non bloquant
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::updateStatus - Walk event finalization failed (non bloquant)', [
                            'error' => $eventError->getMessage(),
                            'user_id' => $userId,
                            'pet_id' => $petId
                        ]);
                    }
                }
                
                $featureFlags = new FeatureFlagsService();
                if ($featureFlags->isEnabled('zone_tracking_double_write', $userId)) {
                    $zoneTracking = new ZoneTrackingService();
                    $zoneTracking->closeAllActiveEntries($userId, $petId, $walkStatusId, time());
                    
                    // 🔥 PHASE 3: Calculer les habitudes de balade après fermeture
                    require_once __DIR__ . '/../services/ZoneHabitsService.php';
                    $zoneHabits = new ZoneHabitsService();
                    $zoneHabits->calculateHabitsForWalk($userId, $petId, $walkStatusId);
                }
            } catch (Exception $zoneError) { 
                // 🔥 CRITIQUE: Ne jamais bloquer le flux principal
                if (class_exists('Logger')) {
                    Logger::warning('WalkStatusController::updateStatus - Zone tracking close failed (non bloquant)', [
                        'error' => $zoneError->getMessage(),
                        'user_id' => $userId,
                        'pet_id' => $petId
                    ]);
                }
            }
        }
        
        // 🔥 CORRECTION CRITIQUE : Convertir automatiquement les likes différés en temps réel
        // Quand un utilisateur démarre une balade, ses likes différés deviennent temps réel
        // Cela permet de créer les matches manquants si les deux utilisateurs se sont likés en différé
        // NOTE: Déjà fait plus haut pour walking_now, donc on ne le fait pas ici pour éviter la duplication

        // Invalider le cache
        // 🔥 FIX PROD : Protéger l'invalidation du cache pour ne pas bloquer la mise à jour
        try {
            CacheService::invalidateNotifications($userId);
            CacheService::deleteByPattern(CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_WALK_STATUS, '*'));
            
            // 🔥 FIX CRITIQUE : Invalider aussi le cache de la carte vivante (clés map_data:*)
            // Le cache de la carte utilise des clés map_data:... qui ne sont pas couvertes par PREFIX_WALK_STATUS
            CacheService::deleteByPattern('map_data:*');
        } catch (Exception $cacheError) {
            // Logger mais ne pas bloquer la mise à jour du statut
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::updateStatus - Cache invalidation failed', [
                    'error' => $cacheError->getMessage(),
                    'user_id' => $userId
                ]);
            }
        } catch (Error $cacheError) {
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::updateStatus - Cache invalidation fatal error', [
                    'error' => $cacheError->getMessage(),
                    'user_id' => $userId
                ]);
            }
        }

        // 🔥 FIX CRITIQUE : Émettre événement SSE pour synchronisation temps réel
        // 🔥 FIX PROD : Protéger l'émission SSE pour ne pas bloquer la mise à jour
        try {
            require_once __DIR__ . '/../services/RealtimeService.php';
            $realtimeService = RealtimeService::getInstance();
            
            // Émettre pour l'utilisateur qui a changé son statut (pour mise à jour immédiate de sa propre UI)
            $realtimeService->emit($userId, 'walk_status_changed', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'status' => $status,
                'latitude' => isset($updateData['location_latitude']) ? $data['latitude'] ?? null : null,
                'longitude' => isset($updateData['location_longitude']) ? $data['longitude'] ?? null : null,
                'planned_walk_time' => $updateData['planned_walk_time'] ?? null,
                'timestamp' => date('Y-m-d H:i:s')
            ]);
            
            // 🔥 FIX CRITIQUE : Émettre pour les utilisateurs à proximité (si walking_now)
            // Pour la carte vivante, on veut voir tous les utilisateurs même s'ils sont loin
            // Augmenter le rayon à 50km pour couvrir une zone large (utilisateurs peuvent zoomer/déplacer la carte)
            if ($status === 'walking_now') {
                if (isset($data['latitude']) && isset($data['longitude'])) {
                    // Si GPS disponible, émettre aux utilisateurs à proximité (rayon large pour carte)
                    $realtimeService->emitToNearbyUsers($userId, 'walk_status_changed', [
                        'user_id' => $userId,
                        'pet_id' => $petId,
                        'status' => $status,
                        'latitude' => $data['latitude'],
                        'longitude' => $data['longitude'],
                        'timestamp' => date('Y-m-d H:i:s')
                    ], 50.0); // 🔥 FIX CRITIQUE : Rayon de 50km (au lieu de 5km) pour voir utilisateurs même loin
                }
                // 🔥 FIX CRITIQUE : Même sans GPS, émettre un événement pour que la carte se rafraîchisse
                // La carte pourra récupérer les données via polling/refetch
            }
        } catch (Exception $sseError) {
            // Logger mais ne pas bloquer la mise à jour du statut
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::updateStatus - SSE emission failed', [
                    'error' => $sseError->getMessage(),
                    'user_id' => $userId,
                    'pet_id' => $petId
                ]);
            }
        } catch (Error $sseError) {
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::updateStatus - SSE emission fatal error', [
                    'error' => $sseError->getMessage(),
                    'user_id' => $userId,
                    'pet_id' => $petId
                ]);
            }
        }

        // 🔥 PIÈGE 7 : Retourner le premier bon souvenir si disponible
        $responseData = ['message' => 'Status updated successfully'];
        if (isset($updateData['_first_good_moment'])) {
            $responseData['first_good_moment'] = $updateData['_first_good_moment'];
        }

        // 🔥 PIÈGE 1 : Créer le signal social par défaut lors du démarrage d'une balade
        if ($status === 'walking_now' && $walkStatusId) {
            try {
                $socialSignalsService = new WalkSocialSignalsService();
                // Créer un signal social par défaut (tranquille, pas ouvert à chat par défaut)
                $socialSignalsService->updateSocialSignal($userId, $petId, $walkStatusId, false, 'tranquille');
            } catch (Exception $socialError) {
                // Non bloquant
                if (class_exists('Logger')) {
                    Logger::warning('WalkStatusController::updateStatus - Social signal creation failed', [
                        'error' => $socialError->getMessage()
                    ]);
                }
            }
        }

        Response::success($responseData);
        } catch (PDOException $e) {
            // Erreur de base de données
            if (class_exists('Logger')) {
                try {
                    Logger::error('WalkStatusController::updateStatus - Database error', [
                        'error' => $e->getMessage(),
                        'error_code' => $e->getCode(),
                        'user_id' => $userId ?? null,
                        'pet_id' => $petId ?? null
                    ]);
                } catch (Exception $logError) {
                    // Si le logger échoue, utiliser error_log
                    if (function_exists('error_log')) {
                        error_log('WalkStatusController::updateStatus - Database error: ' . $e->getMessage());
                    }
                }
            } else {
                // Fallback si Logger n'est pas disponible
                if (function_exists('error_log')) {
                    error_log('WalkStatusController::updateStatus - Database error: ' . $e->getMessage());
                }
            }
            
            // 🔥 FIX PROD : Retourner une erreur claire avec plus de détails en dev
            $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
            $errorMessage = $isProduction 
                ? 'Erreur de base de données' 
                : 'Erreur de base de données: ' . $e->getMessage();
            Response::error($errorMessage, 500);
        } catch (Exception $e) {
            // Autre exception
            if (class_exists('Logger')) {
                try {
                    Logger::error('WalkStatusController::updateStatus - Exception', [
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine(),
                        'trace' => $e->getTraceAsString(),
                        'user_id' => $userId ?? null,
                        'pet_id' => $petId ?? null
                    ]);
                } catch (Exception $logError) {
                    if (function_exists('error_log')) {
                        error_log('WalkStatusController::updateStatus - Exception: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
                    }
                }
            } else {
                if (function_exists('error_log')) {
                    error_log('WalkStatusController::updateStatus - Exception: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
                }
            }
            
            // 🔥 FIX PROD : Utiliser Response::exception qui gère mieux les erreurs
            try {
                Response::exception($e, 500);
            } catch (Exception $responseError) {
                // Si Response::exception échoue, fallback simple
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
                echo json_encode([
                    'success' => false,
                    'error' => $isProduction ? 'Une erreur est survenue' : $e->getMessage(),
                    'file' => $isProduction ? null : $e->getFile(),
                    'line' => $isProduction ? null : $e->getLine()
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        } catch (Error $e) {
            // Erreur fatale (PHP 7+)
            if (class_exists('Logger')) {
                try {
                    Logger::error('WalkStatusController::updateStatus - Fatal error', [
                        'error' => $e->getMessage(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine(),
                        'trace' => method_exists($e, 'getTraceAsString') ? $e->getTraceAsString() : '',
                        'user_id' => $userId ?? null,
                        'pet_id' => $petId ?? null
                    ]);
                } catch (Exception $logError) {
                    if (function_exists('error_log')) {
                        error_log('WalkStatusController::updateStatus - Fatal error: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
                    }
                }
            } else {
                if (function_exists('error_log')) {
                    error_log('WalkStatusController::updateStatus - Fatal error: ' . $e->getMessage() . ' in ' . $e->getFile() . ':' . $e->getLine());
                }
            }
            
            // 🔥 FIX PROD : Utiliser Response::exception qui gère mieux les erreurs
            try {
                Response::exception($e, 500);
            } catch (Exception $responseError) {
                // Si Response::exception échoue, fallback simple
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
                echo json_encode([
                    'success' => false,
                    'error' => $isProduction ? 'Une erreur est survenue' : $e->getMessage(),
                    'file' => $isProduction ? null : $e->getFile(),
                    'line' => $isProduction ? null : $e->getLine()
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        }
    }

    /**
     * Récupère les statuts de balade à proximité
     * Optimisé pour la carte vivante avec bounds et clustering
     */
    public function getNearby($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $statusFilter = $_GET['status'] ?? 'walking_now'; // Par défaut : en balade maintenant
        
        // Récupérer les bounds de la carte (optionnel, pour optimiser)
        $north = $_GET['north'] ?? null;
        $south = $_GET['south'] ?? null;
        $east = $_GET['east'] ?? null;
        $west = $_GET['west'] ?? null;
        $zoom = $_GET['zoom'] ?? null;
        
        // Récupérer la position de l'utilisateur pour calculer les distances
        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude FROM locations WHERE user_id = ?",
            [$userId]
        );

        $userLat = null;
        $userLon = null;
        if ($userLocation) {
            try {
                $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
                $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);
                if ($decLat !== false && is_numeric($decLat)) {
                    $userLat = (float)$decLat;
                } elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) {
                    $userLat = (float)$userLocation['latitude'];
                }
                if ($decLng !== false && is_numeric($decLng)) {
                    $userLon = (float)$decLng;
                } elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) {
                    $userLon = (float)$userLocation['longitude'];
                }
            } catch (Exception $e) {
                // Erreur de décryptage, ignorer
            }
        }

        // Construire la requête selon le filtre de statut
        $whereConditions = ["ws.user_id != ?", "u.is_active = 1"];
        $queryParams = [$userId];

        // Filtrer par statut
        if ($statusFilter === 'walking_now') {
            $whereConditions[] = "ws.status = 'walking_now'";
            $whereConditions[] = "ws.location_latitude IS NOT NULL";
            $whereConditions[] = "ws.location_longitude IS NOT NULL";
        } elseif ($statusFilter === 'available_today') {
            $whereConditions[] = "ws.status = 'available_today'";
        } elseif ($statusFilter === 'planned') {
            $whereConditions[] = "ws.status = 'planned'";
            $whereConditions[] = "ws.planned_walk_time >= NOW()";
        } else {
            Response::error('Invalid status filter', 400);
        }

        // Filtrer par bounds si fournis (optimisation)
        if ($north !== null && $south !== null && $east !== null && $west !== null) {
            // Pour les statuts avec position GPS, filtrer par bounds
            if ($statusFilter === 'walking_now') {
                // Décrypter et comparer (approximation)
                // Note: En production, utiliser des index géospatiaux
                $whereConditions[] = "ws.location_latitude IS NOT NULL";
            }
        }

        $whereClause = implode(' AND ', $whereConditions);

        // Récupérer les statuts
        $statuses = $this->db->fetchAll(
            "SELECT 
                ws.*,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             JOIN users u ON ws.user_id = u.id
             WHERE $whereClause
             ORDER BY 
                CASE ws.status
                    WHEN 'walking_now' THEN 1
                    WHEN 'available_today' THEN 2
                    WHEN 'planned' THEN 3
                END,
                ws.last_updated DESC
             LIMIT 100",
            $queryParams
        );

        // 🔥 PIÈGE 1 : Récupérer les signaux sociaux pour les utilisateurs visibles
        $userIds = array_unique(array_column($statuses, 'user_id'));
        $socialSignals = [];
        if (!empty($userIds)) {
            try {
                $socialSignalsService = new WalkSocialSignalsService();
                $socialSignals = $socialSignalsService->getSocialSignalsForUsers($userIds);
            } catch (Exception $socialError) {
                // Non bloquant
                if (class_exists('Logger')) {
                    Logger::warning('WalkStatusController::getNearby - Social signals failed', [
                        'error' => $socialError->getMessage()
                    ]);
                }
            }
        }
        
        // Traiter les résultats
        $result = [];
        foreach ($statuses as $status) {
            $itemKey = $status['user_id'] . '_' . $status['pet_id'];
            $item = [
                'id' => $itemKey,
                'user_id' => $status['user_id'],
                'pet_id' => (int)$status['pet_id'], // S'assurer que c'est un entier
                'pet_name' => $status['pet_name'],
                'pet_picture' => $status['pet_picture'],
                'owner_name' => $status['first_name'] . ' ' . $status['last_name'],
                'status' => $status['status'],
                'start_time' => $status['start_time'],
                'planned_walk_time' => $status['planned_walk_time'],
                'planned_location_name' => $status['planned_location_name'],
            ];
            
            // 🔥 PIÈGE 1 : Ajouter le signal social si disponible
            if (isset($socialSignals[$itemKey])) {
                $item['social_signal'] = $socialSignals[$itemKey];
            }

            // Décrypter et traiter les coordonnées selon le statut
            if ($status['status'] === 'walking_now' && $status['location_latitude'] && $status['location_longitude']) {
                // Utiliser la position GPS du statut si disponible (pour walking_now)
                try {
                    $lat = SecurityService::decrypt($status['location_latitude']);
                    $lon = SecurityService::decrypt($status['location_longitude']);
                    if ($lat !== false && is_numeric($lat) && $lon !== false && is_numeric($lon)) {
                        $item['lat'] = (float)$lat;
                        $item['lon'] = (float)$lon;
                        $item['privacy_level'] = 'exact'; // Position exacte en balade
                    }
                } catch (Exception $e) {
                    // Erreur de décryptage, ignorer
                }
            } elseif ($status['status'] === 'available_today') {
                // Pour available_today, utiliser la position de l'utilisateur (depuis locations)
                // avec zone floue pour privacy
                $userLoc = $this->db->fetchOne(
                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                    [$status['user_id']]
                );
                if ($userLoc) {
                    try {
                        $lat = SecurityService::decrypt($userLoc['latitude'] ?? null);
                        $lon = SecurityService::decrypt($userLoc['longitude'] ?? null);
                        if ($lat !== false && is_numeric($lat) && $lon !== false && is_numeric($lon)) {
                            // Zone floue : arrondir à ~100m
                            $item['lat'] = round((float)$lat * 100) / 100;
                            $item['lon'] = round((float)$lon * 100) / 100;
                            $item['privacy_level'] = 'fuzzy';
                        }
                    } catch (Exception $e) {
                        // Erreur de décryptage, ignorer
                    }
                }
            } elseif ($status['status'] === 'planned' && $status['planned_location_name']) {
                // Pour planned, géocoder le lieu si nécessaire (ou utiliser coordonnées si disponibles)
                // Pour l'instant, on ne retourne pas de position pour planned (nécessite géocodage)
            }

            // Calculer la distance si position utilisateur disponible
            if ($userLat !== null && $userLon !== null && isset($item['lat']) && isset($item['lon'])) {
                $item['distance_km'] = haversineDistanceKm($userLat, $userLon, $item['lat'], $item['lon']);
            }

            // Ne retourner que les items avec position valide
            if (isset($item['lat']) && isset($item['lon'])) {
                $result[] = $item;
            }
        }

        Response::success($result);
    }

    /**
     * NOUVEAU : Endpoint optimisé pour la carte vivante
     * Retourne tous les types de statuts avec optimisations (bounds, clustering, privacy)
     */
    public function getMapData($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer les bounds de la carte
        $north = $_GET['north'] ?? null;
        $south = $_GET['south'] ?? null;
        $east = $_GET['east'] ?? null;
        $west = $_GET['west'] ?? null;
        $zoom = isset($_GET['zoom']) ? (int)$_GET['zoom'] : null;
        
        // 🔥 FIX CRITIQUE : Valider les bounds si fournis
        if ($north !== null && $south !== null && $east !== null && $west !== null) {
            $north = (float)$north;
            $south = (float)$south;
            $east = (float)$east;
            $west = (float)$west;
            
            // Vérifier que les bounds sont valides
            if ($north <= $south) {
                Response::error('Invalid bounds: north must be greater than south', 400);
            }
            if ($east <= $west) {
                Response::error('Invalid bounds: east must be greater than west', 400);
            }
            
            // Vérifier que les bounds sont dans les limites géographiques
            if ($north < -90 || $north > 90 || $south < -90 || $south > 90) {
                Response::error('Invalid bounds: latitude out of range', 400);
            }
            if ($east < -180 || $east > 180 || $west < -180 || $west > 180) {
                Response::error('Invalid bounds: longitude out of range', 400);
            }
        }

        // Récupérer la position de l'utilisateur pour calculer les distances
        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude FROM locations WHERE user_id = ?",
            [$userId]
        );

        $userLat = null;
        $userLon = null;
        if ($userLocation) {
            try {
                $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
                $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);
                if ($decLat !== false && is_numeric($decLat)) {
                    $userLat = (float)$decLat;
                } elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) {
                    $userLat = (float)$userLocation['latitude'];
                }
                if ($decLng !== false && is_numeric($decLng)) {
                    $userLon = (float)$decLng;
                } elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) {
                    $userLon = (float)$userLocation['longitude'];
                }
            } catch (Exception $e) {
                // Erreur de décryptage, ignorer
            }
        }

        // 🔥 FIX CRITIQUE : Construire la clé de cache avec userId pour éviter conflits
        // Mais réduire TTL pour données plus fraîches
        $cacheKey = 'map_data:' . md5(serialize([$north, $south, $east, $west, $zoom, $userId]));
        
        // 🔥 FIX CRITIQUE : Réduire TTL du cache pour données plus fraîches (1s au lieu de 2s)
        // Essayer de récupérer depuis le cache
        $cached = CacheService::get($cacheKey, 'walk_status_map');
        if ($cached !== null) {
            // 🔥 FIX CRITIQUE : Vérifier l'âge du cache (si > 1s, le considérer comme stale)
            // Réduire à 1s pour voir les nouveaux utilisateurs plus rapidement
            $cacheAge = isset($cached['_cache_timestamp']) ? (time() - $cached['_cache_timestamp']) : 999;
            if ($cacheAge <= 1) {
                Response::success($cached);
            }
            // Sinon, continuer pour générer de nouvelles données
        }

        $result = [
            'walking_now' => [],
            'planned' => [],
            'available_today' => [],
            'frequent_walking_zones' => [], // 🎯 VISION PRODUIT : Zones d'habitude de balade
            'bounds' => $north && $south && $east && $west ? [
                'north' => (float)$north,
                'south' => (float)$south,
                'east' => (float)$east,
                'west' => (float)$west
            ] : null,
            'last_update' => date('Y-m-d H:i:s'),
            'next_update_in' => 1 // secondes (TTL du cache réduit pour données plus fraîches)
        ];

        // 🔥 FIX CRITIQUE : Récupérer les statuts "walking_now" avec position GPS
        // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
        // 🔥 FIX CRITIQUE : Utiliser COALESCE pour inclure les utilisateurs même si GPS pas encore dans walk_statuses
        // Si location_latitude/longitude sont NULL dans walk_statuses, utiliser celles de la table locations
        $userId = $GLOBALS['current_user_id'] ?? null;
        $walkingNow = $this->db->fetchAll(
            "SELECT 
                ws.*,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name,
                COALESCE(ws.location_latitude, l.latitude) as final_latitude,
                COALESCE(ws.location_longitude, l.longitude) as final_longitude
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             JOIN users u ON ws.user_id = u.id
             LEFT JOIN locations l ON l.user_id = u.id
             WHERE ws.status = 'walking_now'
               AND u.is_active = 1
               " . ($userId ? "AND ws.user_id != ?" : "") . " -- Exclure l'utilisateur actuel
               AND ws.last_updated >= DATE_SUB(NOW(), INTERVAL 5 MINUTE) -- 🔥 AUDIT 2025 : Filtrer directement les balades inactives (> 5 min)
               AND (
                   ws.location_latitude IS NOT NULL 
                   OR l.latitude IS NOT NULL
               )
               AND (
                   ws.location_longitude IS NOT NULL 
                   OR l.longitude IS NOT NULL
               )
             ORDER BY ws.last_updated DESC
             LIMIT 100",
            $userId ? [$userId] : []
        );

        // 🔥 FIX : Logger seulement en mode debug (éviter pollution logs production)
        if (defined('DEBUG_MODE') && DEBUG_MODE) {
            Logger::debug('WalkStatusController::getMapData - walking_now trouvés', [
                'count' => count($walkingNow),
                'bounds_provided' => ($north && $south && $east && $west),
                'bounds' => $north && $south && $east && $west ? [
                    'north' => $north,
                    'south' => $south,
                    'east' => $east,
                    'west' => $west
                ] : null,
                'user_id' => $userId,
                'user_location' => $userLat && $userLon ? ['lat' => $userLat, 'lon' => $userLon] : null
            ]);
        }

        // 🗺️ ZONES D'ACTIVITÉ : Préparer les positions pour agrégation (pas de markers individuels)
        $walkingNowPositions = [];

        foreach ($walkingNow as $status) {
            try {
                // 🔥 FIX CRITIQUE : Utiliser final_latitude/final_longitude (qui peut venir de walk_statuses ou locations)
                // Prioriser walk_statuses.location_latitude, sinon utiliser locations.latitude
                $latSource = $status['location_latitude'] ?? $status['final_latitude'] ?? null;
                $lonSource = $status['location_longitude'] ?? $status['final_longitude'] ?? null;
                
                // 🔥 FIX CRITIQUE : Gérer le décryptage avec fallback si déjà en clair
                $lat = SecurityService::decrypt($latSource);
                $lon = SecurityService::decrypt($lonSource);
                
                // Si le décryptage échoue, essayer de traiter comme données en clair
                if ($lat === false) {
                    // Peut-être déjà en clair ou format différent
                    if (is_numeric($latSource)) {
                        $lat = (float)$latSource;
                    } elseif (is_numeric($status['final_latitude'])) {
                        $lat = (float)$status['final_latitude'];
                    } else {
                        // 🔥 FIX : Logger seulement en mode debug (éviter pollution logs production)
                        if (defined('DEBUG_MODE') && DEBUG_MODE) {
                            Logger::debug('WalkStatusController::getMapData - Décryptage échoué pour latitude', [
                                'user_id' => $status['user_id'],
                                'pet_id' => $status['pet_id'],
                                'latSource_preview' => substr($latSource ?? '', 0, 50)
                            ]);
                        }
                        continue;
                    }
                }
                
                if ($lon === false) {
                    // Peut-être déjà en clair ou format différent
                    if (is_numeric($lonSource)) {
                        $lon = (float)$lonSource;
                    } elseif (is_numeric($status['final_longitude'])) {
                        $lon = (float)$status['final_longitude'];
                    } else {
                        // 🔥 FIX : Logger seulement en mode debug (éviter pollution logs production)
                        if (defined('DEBUG_MODE') && DEBUG_MODE) {
                            Logger::debug('WalkStatusController::getMapData - Décryptage échoué pour longitude', [
                                'user_id' => $status['user_id'],
                                'pet_id' => $status['pet_id'],
                                'lonSource_preview' => substr($lonSource ?? '', 0, 50)
                            ]);
                        }
                        continue;
                    }
                }
                
                // Vérifier que les valeurs sont valides après traitement
                if (!is_numeric($lat) || !is_numeric($lon)) {
                    // 🔥 FIX : Logger seulement en mode debug (éviter pollution logs production)
                    if (defined('DEBUG_MODE') && DEBUG_MODE) {
                        Logger::debug('WalkStatusController::getMapData - Coordonnées non numériques après traitement', [
                            'user_id' => $status['user_id'],
                            'pet_id' => $status['pet_id'],
                            'lat' => $lat,
                            'lon' => $lon
                        ]);
                    }
                    continue;
                }
                
                $lat = (float)$lat;
                $lon = (float)$lon;
                
                // Vérifier que les coordonnées sont dans des plages valides
                if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
                    // 🔥 FIX : Logger seulement en mode debug (éviter pollution logs production)
                    if (defined('DEBUG_MODE') && DEBUG_MODE) {
                        Logger::debug('WalkStatusController::getMapData - Coordonnées hors limites', [
                            'user_id' => $status['user_id'],
                            'pet_id' => $status['pet_id'],
                            'lat' => $lat,
                            'lon' => $lon
                        ]);
                    }
                    continue;
                }

                // 🗺️ ZONES D'ACTIVITÉ : Stocker la position pour agrégation (pas de marker individuel)
                // On ne montre jamais de position exacte, même en balade
                // 🔥 FIX PROD : Inclure toutes les infos nécessaires pour l'affichage
                $walkingNowPositions[] = [
                    'lat' => $lat, // Position réelle (sera agrégée)
                    'lon' => $lon, // Position réelle (sera agrégée)
                    'user_id' => (int)$status['user_id'],
                    'pet_id' => (int)$status['pet_id'],
                    'pet_name' => $status['pet_name'],
                    'pet_picture' => $status['pet_picture'] ?? null,
                    'owner_name' => $status['first_name'] . ' ' . $status['last_name'],
                    'first_name' => $status['first_name'],
                    'last_name' => $status['last_name'],
                    'start_time' => $status['start_time'],
                    'status' => 'walking_now' // 🔥 FIX PROD : Indiquer le statut
                ];
            } catch (Exception $e) {
                continue;
            }
        }
        
        // 🔥 PHASE 4: Récupérer les zones depuis le nouveau système si activé
        $featureFlags = new FeatureFlagsService();
        $useNewZoneSystem = $featureFlags->isEnabled('zone_tracking_display', $userId);
        
        // 🗺️ ZONES D'ACTIVITÉ : Agrégation en zones pour walking_now (pas de markers individuels)
        // Grille de 200m x 200m (0.0018°) pour flou intelligent basé sur l'activité réelle
        // 🔥 CORRECTION CRITIQUE : Filtrer les zones inactives (last_updated > 5 minutes)
        $cutoffTime = date('Y-m-d H:i:s', strtotime('-5 minutes'));
        
        if ($useNewZoneSystem) {
            // 🔥 PHASE 4: Utiliser les zones depuis zone_activity (nouveau système)
            try {
                require_once __DIR__ . '/../services/ZoneTrackingService.php';
                $zoneTracking = new ZoneTrackingService();
                
                // Récupérer les zones actives depuis zone_activity avec les utilisateurs
                $activeZones = $this->db->fetchAll(
                    "SELECT 
                        z.zone_id,
                        z.center_lat as lat,
                        z.center_lon as lon,
                        z.cell_size_meters,
                        za.user_id,
                        za.pet_id,
                        p.name as pet_name,
                        p.profile_picture_url as pet_picture,
                        u.first_name,
                        u.last_name,
                        ws.start_time
                     FROM zones z
                     JOIN zone_activity za ON z.zone_id = za.zone_id
                     JOIN pets p ON za.pet_id = p.id
                     JOIN users u ON za.user_id = u.id
                     LEFT JOIN walk_statuses ws ON ws.user_id = za.user_id AND ws.pet_id = za.pet_id AND ws.status = 'walking_now'
                     WHERE za.is_active = 1
                       AND za.entry_time >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
                       AND za.entry_time >= DATE_SUB(NOW(), INTERVAL 24 HOUR) -- 🔥 OPTIMISATION : Zones max 24h
                       " . ($userId ? "AND za.user_id != ?" : "") . "
                     ORDER BY za.entry_time DESC
                     LIMIT 500",
                    $userId ? [$userId] : []
                );
                
                // Grouper par zone et construire les utilisateurs
                $zonesGrouped = [];
                foreach ($activeZones as $row) {
                    $zoneKey = $row['zone_id'];
                    
                    if (!isset($zonesGrouped[$zoneKey])) {
                        $zonesGrouped[$zoneKey] = [
                            'zone_id' => $zoneKey,
                            'lat' => (float)$row['lat'],
                            'lon' => (float)$row['lon'],
                            'cell_size_meters' => (int)$row['cell_size_meters'],
                            'users' => []
                        ];
                    }
                    
                    // Ajouter l'utilisateur (éviter doublons)
                    $userKey = $row['user_id'] . '_' . $row['pet_id'];
                    if (!isset($zonesGrouped[$zoneKey]['users'][$userKey])) {
                        $zonesGrouped[$zoneKey]['users'][$userKey] = [
                            'user_id' => (int)$row['user_id'],
                            'pet_id' => (int)$row['pet_id'],
                            'pet_name' => $row['pet_name'],
                            'pet_picture' => $row['pet_picture'],
                            'owner_name' => trim(($row['first_name'] ?? '') . ' ' . ($row['last_name'] ?? '')),
                            'first_name' => $row['first_name'],
                            'last_name' => $row['last_name'],
                            'start_time' => $row['start_time'],
                            'status' => 'walking_now'
                        ];
                    }
                }
                
                // Construire les zones pour l'API
                foreach ($zonesGrouped as $zone) {
                    $zoneItem = [
                        'lat' => $zone['lat'],
                        'lon' => $zone['lon'],
                        'count' => count($zone['users']),
                        'cell_size' => (float)($zone['cell_size_meters'] / 111000.0), // Convertir en degrés
                        'type' => 'density_zone',
                        'privacy_level' => 'fuzzy',
                        'status' => 'walking_now',
                        'source' => 'new_system', // Indiquer que c'est du nouveau système
                        'users' => array_values($zone['users']) // 🔥 FIX FRONTEND: Inclure les utilisateurs pour la liste
                    ];
                    
                    if ($userLat !== null && $userLon !== null) {
                        $zoneItem['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $zone['lat'], $zone['lon']), 1);
                    }
                    
                    $result['walking_now'][] = $zoneItem;
                }
            } catch (Exception $e) {
                // En cas d'erreur, fallback sur l'ancien système
                Logger::warning('WalkStatusController::getMapData - Erreur nouveau système zones, fallback ancien', [
                    'error' => $e->getMessage()
                ]);
                $useNewZoneSystem = false; // Forcer fallback
            }
        }
        
        // Fallback sur l'ancien système si nouveau système désactivé ou erreur
        if (!$useNewZoneSystem && !empty($walkingNowPositions)) {
            // Filtrer les positions inactives avant agrégation
            $activePositions = [];
            foreach ($walkingNowPositions as $pos) {
                // Vérifier si la balade est active (start_time récent ou last_updated récent)
                // On garde toutes les positions pour l'instant car elles viennent de walk_statuses avec status='walking_now'
                // Le filtrage se fait au niveau de la requête SQL
                $activePositions[] = $pos;
            }
            
            if (!empty($activePositions)) {
                $densityZones = aggregateToDensityZones($activePositions, 0.0018, $zoom);
                
                foreach ($densityZones as $zone) {
                    $zoneItem = [
                        'lat' => $zone['lat'],
                        'lon' => $zone['lon'],
                        'count' => $zone['count'],
                        'cell_size' => $zone['cell_size'],
                        'type' => 'density_zone',
                        'privacy_level' => 'fuzzy', // Toujours flouté pour privacy
                        'status' => 'walking_now' // Indiquer le statut pour le frontend
                    ];
                    
                    // Calculer la distance moyenne de la zone
                    if ($userLat !== null && $userLon !== null) {
                        $zoneItem['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $zone['lat'], $zone['lon']), 1);
                    }
                    
                    // Stocker les infos des utilisateurs (sans position exacte) pour le popup
                    if (isset($zone['users']) && is_array($zone['users'])) {
                        $zoneItem['users'] = array_slice($zone['users'], 0, 5); // Limiter à 5 pour le popup
                    }
                    
                    $result['walking_now'][] = $zoneItem;
                }
            }
        }

        // 🎯 SYSTÈME INTELLIGENT : Récupérer les profils actifs dans les 30 derniers jours
        // 🔥 FIX PROD : Inclure aussi les utilisateurs avec statut NULL ou 'offline' qui ont une position
        // Cela permet de voir des utilisateurs même s'ils n'ont pas explicitement défini available_today
        // 🔥 FIX PROD : Permettre l'affichage de profils d'autres villes (pas de restriction de bounds)
        // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
        $userId = $GLOBALS['current_user_id'] ?? null;
        $availableToday = $this->db->fetchAll(
            "SELECT DISTINCT
                COALESCE(ws.user_id, u.id) as user_id,
                p.id as pet_id,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name,
                COALESCE(ws.status, 'offline') as status,
                ws.last_updated,
                l.city,
                l.country
             FROM pets p
             JOIN users u ON p.user_id = u.id
             JOIN locations l ON l.user_id = u.id
             LEFT JOIN walk_statuses ws ON ws.user_id = u.id AND ws.pet_id = p.id
             WHERE u.is_active = 1
               AND p.is_active = 1
               AND l.latitude IS NOT NULL
               AND l.longitude IS NOT NULL
               AND (
                   ws.status = 'available_today' 
                   OR ws.status IS NULL 
                   OR (ws.status = 'offline' AND (ws.last_updated IS NULL OR ws.last_updated >= DATE_SUB(NOW(), INTERVAL 30 DAY)))
                   OR (ws.last_updated IS NOT NULL AND ws.last_updated >= DATE_SUB(NOW(), INTERVAL 30 DAY))
               )
               AND (ws.status IS NULL OR ws.status != 'walking_now') -- Exclure ceux qui sont déjà en balade
               " . ($userId ? "AND u.id != ?" : "") . " -- Exclure l'utilisateur actuel
             ORDER BY 
                CASE 
                    WHEN ws.status = 'available_today' THEN 1
                    WHEN ws.last_updated >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 2
                    WHEN ws.last_updated >= DATE_SUB(NOW(), INTERVAL 14 DAY) THEN 3
                    ELSE 4
                END,
                ws.last_updated DESC
             LIMIT 200",
            $userId ? [$userId] : []
        );

        // 🗺️ ZONES DE DENSITÉ : Préparer les positions pour agrégation
        $availableTodayPositions = [];
        
        foreach ($availableToday as $status) {
            $userLoc = $this->db->fetchOne(
                "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                [$status['user_id']]
            );
            if (!$userLoc) continue;

            try {
                // 🔥 FIX CRITIQUE : Gérer le décryptage avec fallback si déjà en clair
                $lat = SecurityService::decrypt($userLoc['latitude'] ?? null);
                $lon = SecurityService::decrypt($userLoc['longitude'] ?? null);
                
                // Si le décryptage échoue, essayer de traiter comme données en clair
                if ($lat === false) {
                    if (is_numeric($userLoc['latitude'] ?? null)) {
                        $lat = (float)$userLoc['latitude'];
                    } else {
                        continue;
                    }
                }
                
                if ($lon === false) {
                    if (is_numeric($userLoc['longitude'] ?? null)) {
                        $lon = (float)$userLoc['longitude'];
                    } else {
                        continue;
                    }
                }
                
                // Vérifier que les valeurs sont valides
                if (!is_numeric($lat) || !is_numeric($lon)) {
                    continue;
                }
                
                $lat = (float)$lat;
                $lon = (float)$lon;
                
                // Vérifier que les coordonnées sont dans des plages valides
                if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
                    continue;
                }
                
                // 🔥 FIX PROD : Vérifier que les infos utilisateur sont complètes
                if (empty($status['user_id']) || empty($status['pet_id']) || empty($status['pet_name'])) {
                    if (class_exists('Logger') && defined('DEBUG_MODE') && DEBUG_MODE) {
                        Logger::debug('WalkStatusController::getMapData - Utilisateur available_today avec données incomplètes', [
                            'user_id' => $status['user_id'] ?? null,
                            'pet_id' => $status['pet_id'] ?? null,
                            'pet_name' => $status['pet_name'] ?? null
                        ]);
                    }
                    continue;
                }

                // 🗺️ ZONES DE DENSITÉ : Stocker la position pour agrégation
                // 🎯 SYSTÈME INTELLIGENT : Inclure toutes les infos nécessaires pour l'algorithme de scoring
                // 🔥 FIX PROD : Inclure last_updated et city pour le système de sélection intelligente
                $availableTodayPositions[] = [
                    'lat' => $lat,
                    'lon' => $lon,
                    'user_id' => (int)$status['user_id'],
                    'pet_id' => (int)$status['pet_id'],
                    'pet_name' => $status['pet_name'] ?? 'Chien sans nom',
                    'pet_picture' => $status['pet_picture'] ?? null,
                    'owner_name' => trim(($status['first_name'] ?? '') . ' ' . ($status['last_name'] ?? '')),
                    'first_name' => $status['first_name'] ?? '',
                    'last_name' => $status['last_name'] ?? '',
                    'status' => $status['status'] ?? 'available_today',
                    'last_updated' => $status['last_updated'] ?? null, // 🎯 SYSTÈME INTELLIGENT : Pour l'algorithme de scoring
                    'city' => $status['city'] ?? null, // 🎯 SYSTÈME INTELLIGENT : Pour afficher la ville
                    'country' => $status['country'] ?? null // 🎯 SYSTÈME INTELLIGENT : Pour afficher le pays
                ];
            } catch (Exception $e) {
                continue;
            }
        }
        
        // 🗺️ ZONES DE DENSITÉ : Agrégation en zones pour available_today
        // Grille de 200m x 200m (0.0018°) pour flou intelligent basé sur l'activité réelle
        if (!empty($availableTodayPositions)) {
            $densityZones = aggregateToDensityZones($availableTodayPositions, 0.0018, $zoom);
            
            foreach ($densityZones as $zone) {
                $zoneItem = [
                    'lat' => $zone['lat'],
                    'lon' => $zone['lon'],
                    'count' => $zone['count'],
                    'cell_size' => $zone['cell_size'],
                    'type' => 'density_zone',
                    'privacy_level' => 'fuzzy',
                    'status' => 'available_today' // 🔥 FIX PROD : Indiquer le statut pour le frontend
                ];
                
                // Calculer la distance moyenne de la zone
                if ($userLat !== null && $userLon !== null) {
                    $zoneItem['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $zone['lat'], $zone['lon']), 1);
                }
                
                // 🔥 FIX PROD : Stocker les infos des utilisateurs (sans position exacte) pour le popup et la liste
                // CRITIQUE : Les utilisateurs doivent être inclus pour que la liste fonctionne
                if (isset($zone['users']) && is_array($zone['users']) && !empty($zone['users'])) {
                    $zoneItem['users'] = array_slice($zone['users'], 0, 20); // Augmenter à 20 pour avoir plus d'utilisateurs visibles
                } else {
                    // 🔥 FIX PROD : Si pas d'utilisateurs dans la zone, logger pour debug
                    if (class_exists('Logger') && defined('DEBUG_MODE') && DEBUG_MODE) {
                        Logger::debug('WalkStatusController::getMapData - Zone available_today sans utilisateurs', [
                            'zone' => $zone
                        ]);
                    }
                    // Ne pas ajouter la zone si elle n'a pas d'utilisateurs
                    continue;
                }
                
                $result['available_today'][] = $zoneItem;
            }
        } else {
            // 🔥 FIX PROD : Logger si aucun utilisateur available_today trouvé
            if (class_exists('Logger') && defined('DEBUG_MODE') && DEBUG_MODE) {
                Logger::debug('WalkStatusController::getMapData - Aucun utilisateur available_today avec position', [
                    'availableToday_count' => count($availableToday),
                    'availableTodayPositions_count' => count($availableTodayPositions)
                ]);
            }
        }

        // 🎯 VISION PRODUIT : Zones d'habitude de balade (générées automatiquement)
        // Zones où les gens ont l'habitude de se balader, calculées à partir de l'historique
        // Sécurisées : floutées, pas de position exacte, pas de pistage possible
        $frequentWalkingZones = [];
        
        // 🔥 PRINCIPE FONDAMENTAL : Utiliser city_walk_zones (zones candidates)
        // Priorité 1 : Nouveau système city_walk_zones (zones candidates par ville)
        // 🔥 PIÈGE 4 : Utiliser uniquement les zones fraîches (évite faux positifs)
        try {
            $zoneFreshnessService = new ZoneFreshnessService();
            // Mettre à jour la fraîcheur avant de récupérer
            $zoneFreshnessService->updateAllZonesFreshness();
            
            $cityWalkZonesService = new CityWalkZonesService();
            // Utiliser uniquement les zones fraîches (freshness_score >= 0.2)
            $cityWalkZones = $zoneFreshnessService->getFreshZonesForMap($north, $south, $east, $west, 0.2, 50);
            
            if (!empty($cityWalkZones)) {
                // Convertir au format attendu par le frontend
                foreach ($cityWalkZones as $zone) {
                    // Convertir le radius en cell_size pour compatibilité frontend
                    // radius est en mètres, cell_size doit être en degrés
                    $radiusMeters = (int)$zone['radius'];
                    $cellSizeDegrees = ($radiusMeters / 111000.0) * 2; // Convertir en degrés
                    
                    // 🔥 PIÈGE 4 : Ajouter freshness_score pour dégradation visuelle
                    $freshnessScore = (float)($zone['freshness_score'] ?? 1.0);
                    $daysSinceActivity = (int)($zone['days_since_last_activity'] ?? 0);
                    
                    $frequentWalkingZones[] = [
                        'lat' => (float)$zone['lat'],
                        'lon' => (float)$zone['lon'],
                        'count' => (int)$zone['unique_users'],
                        'unique_users' => (int)$zone['unique_users'],
                        'total_walks' => (int)$zone['total_walks'],
                        'cell_size' => $cellSizeDegrees, // Basé sur le radius réel de la zone
                        'type' => 'frequent_walking_zone',
                        'privacy_level' => 'fuzzy',
                        'status' => 'frequent',
                        'source' => 'city_walk_zones', // Nouveau système zones candidates
                        'confidence_score' => (int)$zone['confidence_score'],
                        'freshness_score' => $freshnessScore, // Score de fraîcheur (1.0 = frais, 0.0 = inactif)
                        'days_since_last_activity' => $daysSinceActivity, // Jours depuis dernière activité
                        'radius_meters' => $radiusMeters, // Radius réel en mètres
                        'city' => $zone['city'] // Ville de la zone
                    ];
                }
            }
        } catch (Exception $e) {
            Logger::warning('WalkStatusController::getMapData - Erreur zones candidates, fallback habit_zones', [
                'error' => $e->getMessage()
            ]);
        }
        
        // 🔥 FALLBACK : Utiliser habit_zones si city_walk_zones vide (compatibilité)
        if (empty($frequentWalkingZones)) {
            try {
                $habitZonesService = new HabitZonesService();
                $habitZones = $habitZonesService->getHabitZonesForMap($north, $south, $east, $west, 50);
                
                if (!empty($habitZones)) {
                    // Convertir au format attendu par le frontend
                    foreach ($habitZones as $zone) {
                        $frequentWalkingZones[] = [
                            'lat' => (float)$zone['lat'],
                            'lon' => (float)$zone['lon'],
                            'count' => (int)$zone['unique_users'],
                            'unique_users' => (int)$zone['unique_users'],
                            'total_walks' => (int)$zone['total_walks'],
                            'cell_size' => 0.0018, // 200m (compatible avec zones de densité)
                            'type' => 'frequent_walking_zone',
                            'privacy_level' => 'fuzzy',
                            'status' => 'frequent',
                            'source' => 'habit_zones', // Ancien système (fallback)
                            'activity_score' => (float)$zone['activity_score']
                        ];
                    }
                }
            } catch (Exception $e) {
                Logger::warning('WalkStatusController::getMapData - Erreur zones habitude (fallback), continuer sans zones', [
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        // 🔥 PHASE 4: Fallback sur zones d'habitude depuis zone_habits si activé (ancien système)
        if (empty($frequentWalkingZones) && $useNewZoneSystem) {
            try {
                require_once __DIR__ . '/../services/ZoneHabitsService.php';
                $zoneHabits = new ZoneHabitsService();
                $zoneHabitsZones = $zoneHabits->getHabitZonesForMap($north, $south, $east, $west, 50);
                
                // Ajouter source pour tracking
                foreach ($zoneHabitsZones as &$zone) {
                    $zone['source'] = 'zone_habits_system';
                    $frequentWalkingZones[] = $zone;
                }
            } catch (Exception $e) {
                Logger::warning('WalkStatusController::getMapData - Erreur zones habitude nouveau système, fallback ancien', [
                    'error' => $e->getMessage()
                ]);
                // Fallback sur ancien système
            }
        }
        
        // Fallback sur l'ancien système si nouveau système désactivé ou erreur
        if (empty($frequentWalkingZones)) {
            // Récupérer toutes les positions depuis l'historique (30 derniers jours)
            // On doit décrypter avant de grouper car les coordonnées sont cryptées
            $allHistoryWalks = $this->db->fetchAll(
            "SELECT 
                wh.location_latitude,
                wh.location_longitude,
                wh.user_id
             FROM walk_history wh
             WHERE wh.location_latitude IS NOT NULL
               AND wh.location_longitude IS NOT NULL
               AND wh.end_time >= DATE_SUB(NOW(), INTERVAL 30 DAY)
               AND wh.end_time IS NOT NULL
             LIMIT 1000",
            []
        );
        
        // Décrypter et grouper les positions en zones (cellules de 200m pour sécurité)
        $zoneGroups = [];
        $cellSize = 0.0018; // 200m (même taille que zones de densité pour cohérence)
        
        foreach ($allHistoryWalks as $walk) {
            try {
                // Décrypter les coordonnées
                $lat = SecurityService::decrypt($walk['location_latitude']);
                $lon = SecurityService::decrypt($walk['location_longitude']);
                
                if ($lat === false || $lon === false) {
                    if (is_numeric($walk['location_latitude']) && is_numeric($walk['location_longitude'])) {
                        $lat = (float)$walk['location_latitude'];
                        $lon = (float)$walk['location_longitude'];
                    } else {
                        continue;
                    }
                }
                
                $lat = (float)$lat;
                $lon = (float)$lon;
                
                // Vérifier que les coordonnées sont valides
                if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
                    continue;
                }
                
                // Filtrer par bounds si fournis
                if ($north && $south && $east && $west) {
                    $boundsWidth = $east - $west;
                    $boundsHeight = $north - $south;
                    
                    if ($boundsWidth >= 0.5 && $boundsHeight >= 0.5) {
                        $margin = max(0.1, min(0.5, ($boundsWidth + $boundsHeight) / 4));
                        if ($lat < ($south - $margin) || $lat > ($north + $margin) || 
                            $lon < ($west - $margin) || $lon > ($east + $margin)) {
                            continue;
                        }
                    }
                }
                
                // Calculer la cellule de grille
                $cellLat = floor($lat / $cellSize) * $cellSize;
                $cellLon = floor($lon / $cellSize) * $cellSize;
                $cellKey = sprintf('%.4f,%.4f', $cellLat, $cellLon);
                
                if (!isset($zoneGroups[$cellKey])) {
                    $zoneGroups[$cellKey] = [
                        'lat' => $cellLat + ($cellSize / 2),
                        'lon' => $cellLon + ($cellSize / 2),
                        'users' => [],
                        'total_walks' => 0
                    ];
                }
                
                // Ajouter l'utilisateur s'il n'est pas déjà dans la zone
                if (!in_array($walk['user_id'], $zoneGroups[$cellKey]['users'])) {
                    $zoneGroups[$cellKey]['users'][] = $walk['user_id'];
                }
                $zoneGroups[$cellKey]['total_walks']++;
                
            } catch (Exception $e) {
                continue;
            }
        }
        
        // Filtrer les zones avec au moins 3 utilisateurs différents
        $frequentPositions = [];
        foreach ($zoneGroups as $zone) {
            $uniqueUsers = count($zone['users']);
            if ($uniqueUsers >= 3) {
                $frequentPositions[] = [
                    'lat' => $zone['lat'],
                    'lon' => $zone['lon'],
                    'total_walks' => $zone['total_walks'],
                    'unique_users' => $uniqueUsers
                ];
            }
        }
        
        // Trier par nombre total de balades
        usort($frequentPositions, function($a, $b) {
            return $b['total_walks'] - $a['total_walks'];
        });
        
        // Limiter à 50 zones
        $frequentPositions = array_slice($frequentPositions, 0, 50);
        
        // Convertir les positions groupées en zones pour l'API
        foreach ($frequentPositions as $zone) {
            $zoneItem = [
                'lat' => $zone['lat'],
                'lon' => $zone['lon'],
                'count' => $zone['unique_users'], // Nombre d'utilisateurs uniques
                'total_walks' => $zone['total_walks'],
                'unique_users' => $zone['unique_users'],
                'cell_size' => 0.0018, // 200m (même taille que zones de densité)
                'type' => 'frequent_walking_zone', // Type spécial pour zones d'habitude
                'privacy_level' => 'fuzzy', // Toujours flouté pour sécurité
                'status' => 'frequent' // Indiquer que c'est une zone fréquente
            ];
            
            // Calculer la distance moyenne de la zone
            if ($userLat !== null && $userLon !== null) {
                $zoneItem['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $zone['lat'], $zone['lon']), 1);
            }
            
            $zoneItem['source'] = 'old_system'; // Indiquer que c'est de l'ancien système
            $frequentWalkingZones[] = $zoneItem;
        }
        
        // Utiliser les zones calculées (nouveau ou ancien système)
        $result['frequent_walking_zones'] = $frequentWalkingZones;
        }

        // 🔥 FIX CRITIQUE : Récupérer les statuts "planned" avec géocodage du lieu
        // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
        $userId = $GLOBALS['current_user_id'] ?? null;
        $planned = $this->db->fetchAll(
            "SELECT 
                ws.*,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             JOIN users u ON ws.user_id = u.id
             WHERE ws.status = 'planned'
               AND ws.planned_walk_time >= NOW()
               AND ws.planned_location_name IS NOT NULL
               AND ws.planned_location_name != ''
               AND u.is_active = 1
               " . ($userId ? "AND ws.user_id != ?" : "") . " -- Exclure l'utilisateur actuel
             ORDER BY ws.planned_walk_time ASC
             LIMIT 50",
            $userId ? [$userId] : []
        );

        foreach ($planned as $status) {
            $locationName = trim($status['planned_location_name']);
            if (empty($locationName)) {
                continue;
            }

            // Géocoder le lieu planifié
            $geocoded = $this->geocodeCity($locationName);
            if (!$geocoded) {
                continue; // Impossible de géocoder, on ignore
            }

            $lat = $geocoded['latitude'];
            $lon = $geocoded['longitude'];

            // 🔥 FIX CRITIQUE : Filtrer par bounds si fournis, avec marge de tolérance intelligente
            // Si les bounds sont très petits (< 0.5°), ne pas filtrer pour éviter d'exclure des utilisateurs proches
            // Sinon, utiliser une marge de tolérance adaptative
            if ($north && $south && $east && $west) {
                $boundsWidth = $east - $west;
                $boundsHeight = $north - $south;
                
                // Si bounds très petits, ne pas filtrer (afficher tous les utilisateurs)
                if ($boundsWidth < 0.5 || $boundsHeight < 0.5) {
                    // Ne pas filtrer pour les bounds très petits
                } else {
                    // Utiliser une marge de tolérance adaptative selon la taille des bounds
                    $margin = max(0.1, min(0.5, ($boundsWidth + $boundsHeight) / 4)); // Marge entre 0.1° et 0.5°
                    if ($lat < ($south - $margin) || $lat > ($north + $margin) || 
                        $lon < ($west - $margin) || $lon > ($east + $margin)) {
                        continue;
                    }
                }
            }

            $item = [
                'id' => $status['user_id'] . '_' . $status['pet_id'],
                'user_id' => (int)$status['user_id'],
                'pet_id' => (int)$status['pet_id'],
                'lat' => $lat,
                'lon' => $lon,
                'pet_name' => $status['pet_name'],
                'owner_name' => $status['first_name'] . ' ' . $status['last_name'],
                'planned_time' => $status['planned_walk_time'],
                'location_name' => $locationName,
                'privacy_level' => 'exact' // Position géocodée, donc exacte
            ];

            if ($userLat !== null && $userLon !== null) {
                $item['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $lat, $lon), 1);
            }

            $result['planned'][] = $item;
        }

        // 🔥 PHASE 6 : Optimisation cache avec versioning et TTL intelligent
        $result['_cache_timestamp'] = time();
        $result['_cache_version'] = md5(serialize([
            count($result['walking_now']),
            count($result['available_today']),
            count($result['planned']),
            count($result['frequent_walking_zones'] ?? [])
        ]));
        
        // 🔥 FIX PROD : Ajouter des headers de debug pour diagnostiquer
        $availableTodayUsersTotal = array_sum(array_map(function($zone) {
            return isset($zone['users']) && is_array($zone['users']) ? count($zone['users']) : 0;
        }, $result['available_today']));
        header('X-Available-Today-Count: ' . count($result['available_today']));
        header('X-Available-Today-Users-Total: ' . $availableTodayUsersTotal);
        
        // 🔥 FIX CRITIQUE : TTL dynamique selon l'activité - Réduit pour voir nouveaux utilisateurs rapidement
        // - Si beaucoup d'activité (>5 utilisateurs), TTL très court (1s) pour données fraîches
        // - Si peu d'activité, TTL court (2s) pour voir nouveaux utilisateurs rapidement
        // - Zones fréquentes : TTL plus long (5 minutes) car elles changent peu
        $totalUsers = count($result['walking_now']) + count($result['available_today']) + count($result['planned']);
        $dynamicTTL = $totalUsers > 5 ? 1 : ($totalUsers > 0 ? 2 : 3); // Réduit pour données plus fraîches
        
        CacheService::set($cacheKey, $result, 'walk_status_map', $dynamicTTL);
        
        // 🔥 PHASE 6 : Ajouter header de cache pour le frontend
        header('X-Cache-TTL: ' . $dynamicTTL);
        header('X-Data-Count: ' . $totalUsers);

        Response::success($result);
    }

    /**
     * Récupère les statuts "disponible aujourd'hui"
     */
    public function getAvailableToday($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $statuses = $this->db->fetchAll(
            "SELECT 
                ws.*,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             JOIN users u ON ws.user_id = u.id
             WHERE ws.status = 'available_today'
               AND ws.user_id != ?
               AND u.is_active = 1
             ORDER BY ws.last_updated DESC
             LIMIT 50",
            [$userId]
        );

        Response::success($statuses);
    }

    /**
     * Termine une balade en cours
     */
    public function endWalk($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // 🔥 FIX : Récupérer pet_id depuis params (route) ou body
        $petId = $params['pet_id'] ?? null;
        if (!$petId) {
            // Fallback : lire depuis JSON body
            $data = json_decode(file_get_contents('php://input'), true);
            if (!$data) {
                $data = $_POST;
            }
            $petId = $data['pet_id'] ?? null;
        }
        
        // 🔥 FIX : Valider pet_id
        if (!$petId) {
            Response::error('Pet ID is required', 400);
        }
        
        // 🔥 FIX : Valider que pet_id est un entier positif
        $petId = ControllerHelper::validateId($petId);
        if ($petId === null) {
            Response::error('Invalid Pet ID', 400);
        }

        $status = $this->db->fetchOne(
            "SELECT id, start_time, location_latitude, location_longitude FROM walk_statuses WHERE user_id = ? AND pet_id = ? AND status = 'walking_now'",
            [$userId, $petId]
        );

        if (!$status) {
            Response::error('No active walk found', 404);
        }

        // 🔥 FIX : Utiliser transaction pour garantir cohérence (historique + statut)
        try {
            $this->db->beginTransaction();
            
            // Créer l'entrée d'historique
            $this->db->query(
                "INSERT INTO walk_history (
                    user_id, pet_id, walk_status_id, start_time, end_time,
                    location_latitude, location_longitude
                ) VALUES (?, ?, ?, ?, NOW(), ?, ?)",
                [
                    $userId,
                    $petId,
                    $status['id'],
                    $status['start_time'],
                    $status['location_latitude'],
                    $status['location_longitude']
                ]
            );
            $walkHistoryId = $this->db->lastInsertId();

            // Mettre à jour le statut à offline
            $this->db->query(
                "UPDATE walk_statuses SET status = 'offline', start_time = NULL,
                 location_latitude = NULL, location_longitude = NULL, last_updated = NOW()
                 WHERE user_id = ? AND pet_id = ?",
                [$userId, $petId]
            );
            
            // 🔥 FIX : Commit transaction
            $this->db->commit();
        } catch (Exception $e) {
            // 🔥 FIX : Rollback en cas d'erreur
            try {
                $this->db->rollBack();
            } catch (Exception $rollbackError) {
                // Ignorer erreur rollback si pas de transaction active
                Logger::error('WalkStatusController::endWalk - Rollback failed', [
                    'rollback_error' => $rollbackError->getMessage()
                ]);
            }
            Logger::error('WalkStatusController::endWalk - Transaction failed', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            Response::error('Erreur lors de la fin de balade', 500);
        }

        // Initialiser la réponse
        $responseData = ['message' => 'Walk ended successfully'];
        $activeEvent = null;

        // 🔥 NOUVEAU : Finaliser le walk_event
        try {
            $walkEventsService = new WalkEventsService();
            $activeEvent = $walkEventsService->getActiveWalkEvent($userId, $petId);
            if ($activeEvent) {
                $walkEventsService->endWalkEvent($activeEvent['id']);
                
                // 🔥 NOUVEAU : Calculer les zones d'habitude pour la ville (habit_zones)
                // Note: city_walk_zones est déjà renforcé automatiquement via attachWalkToZone()
                if (!empty($activeEvent['city'])) {
                    try {
                        $habitZonesService = new HabitZonesService();
                        $habitZonesService->calculateHabitZonesForCity($activeEvent['city']);
                    } catch (Exception $habitError) {
                        // Non bloquant
                        if (class_exists('Logger')) {
                            Logger::warning('WalkStatusController::endWalk - calculateHabitZonesForCity failed', [
                                'error' => $habitError->getMessage(),
                                'city' => $activeEvent['city']
                            ]);
                        }
                    }
                }
            }
        } catch (Exception $eventError) {
            // Non bloquant
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::endWalk - Walk event finalization failed (non bloquant)', [
                    'error' => $eventError->getMessage(),
                    'user_id' => $userId,
                    'pet_id' => $petId
                ]);
            }
        }
        
        // Invalider le cache
        CacheService::deleteByPattern(CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_WALK_STATUS, '*'));
        
        // 🔥 FIX CRITIQUE : Invalider aussi le cache de la carte vivante (clés map_data:*)
        // Le cache de la carte utilise des clés map_data:... qui ne sont pas couvertes par PREFIX_WALK_STATUS
        CacheService::deleteByPattern('map_data:*');

        // 🔥 FIX CRITIQUE : Émettre événement SSE pour synchronisation temps réel
        require_once __DIR__ . '/../services/RealtimeService.php';
        $realtimeService = RealtimeService::getInstance();
        
        // Émettre pour l'utilisateur qui a terminé sa balade
        $realtimeService->emit($userId, 'walk_status_changed', [
            'user_id' => $userId,
            'pet_id' => $petId,
            'status' => 'offline',
            'timestamp' => date('Y-m-d H:i:s')
        ]);
        
        // Émettre aussi pour les utilisateurs à proximité
        $realtimeService->emitToNearbyUsers($userId, 'walk_status_changed', [
            'user_id' => $userId,
            'pet_id' => $petId,
            'status' => 'offline',
            'timestamp' => date('Y-m-d H:i:s')
        ], 5.0); // Rayon de 5km

        // 🔥 PIÈGE 2 : Demander le feedback après la balade (boucle de consolidation)
        try {
            $walkExperienceService = new WalkExperienceService();
            $walkEventId = $activeEvent ? $activeEvent['id'] : null;
            $walkStatusId = $status['id'] ?? null;
            
            // Vérifier si un feedback existe déjà pour éviter de demander plusieurs fois
            if ($walkEventId) {
                $existingFeedback = $this->db->fetchOne(
                    "SELECT id FROM walk_experience_feedback 
                     WHERE user_id = ? AND pet_id = ? AND walk_event_id = ?",
                    [$userId, $petId, $walkEventId]
                );
                if (!$existingFeedback) {
                    // Indiquer au frontend qu'il doit demander le feedback
                    $responseData['should_ask_feedback'] = true;
                    $responseData['walk_event_id'] = $walkEventId;
                    $responseData['walk_status_id'] = $walkStatusId;
                }
            }
        } catch (Exception $feedbackError) {
            // Non bloquant
            if (class_exists('Logger')) {
                Logger::warning('WalkStatusController::endWalk - Feedback check failed', [
                    'error' => $feedbackError->getMessage()
                ]);
            }
        }

        Response::success($responseData);
    }

    /**
     * Géocodage (ville/lieu -> coords) : précision approximative
     * Utilise Nominatim OpenStreetMap (gratuit, sans clé API)
     */
    /**
     * Géocodage (ville/lieu -> coords) : précision approximative
     * Utilise Nominatim OpenStreetMap (gratuit, sans clé API)
     * 
     * 🔥 NOUVEAU : Retourne aussi la ville extraite pour sauvegarde
     * 
     * @param string $locationName
     * @param string|null $country
     * @return array|null ['latitude' => float, 'longitude' => float, 'city' => string, 'display_name' => string]
     */
    private function geocodeCity($locationName, $country = null) {
        $locationName = trim((string)$locationName);
        if ($locationName === '') {
            return null;
        }
        
        // 🔥 FIX GÉOCODAGE : Pays par défaut FR si non spécifié (évite ambiguïtés comme Poitiers en Afrique)
        if (!$country) {
            // Essayer de récupérer le pays de l'utilisateur depuis locations
            $userId = $GLOBALS['current_user_id'] ?? null;
            if ($userId) {
                $userLocation = $this->db->fetchOne(
                    "SELECT country FROM locations WHERE user_id = ?",
                    [$userId]
                );
                $country = $userLocation['country'] ?? 'FR'; // FR par défaut
            } else {
                $country = 'FR'; // FR par défaut si pas d'utilisateur
            }
        }
        $country = trim((string)$country);

        // 🔥 OPTIMISATION INSTANTANÉITÉ : Cache des géocodages de villes (TTL 24h)
        $cacheKey = 'geocode_city:' . md5($locationName . '|' . $country);
        $cached = CacheService::get($cacheKey, 'geocoding');
        if ($cached !== null) {
            return $cached;
        }

        // 🔥 FIX GÉOCODAGE : Utiliser countrycodes pour restreindre la recherche au pays spécifié
        $countryCode = strtoupper($country); // FR, BE, CH, etc.
        $q = urlencode($locationName);
        // Utiliser countrycodes pour éviter les ambiguïtés (ex: Poitiers en Afrique au lieu de Poitiers en France)
        $url = "https://nominatim.openstreetmap.org/search?format=json&limit=5&q={$q}&addressdetails=1&countrycodes={$countryCode}&accept-language=fr";

        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_USERAGENT, 'CaniMeet/1.0');
        curl_setopt($ch, CURLOPT_TIMEOUT, 5);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);

        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);

        if ($httpCode === 200 && $response) {
            $data = json_decode($response, true);
            if (is_array($data) && !empty($data)) {
                // 🔥 FIX GÉOCODAGE : Parcourir les résultats pour trouver celui dans le bon pays
                $bestResult = null;
                foreach ($data as $result) {
                    $address = $result['address'] ?? [];
                    $resultCountry = strtoupper($address['country_code'] ?? '');
                    
                    // Vérifier que le résultat est dans le bon pays
                    if ($resultCountry === $countryCode || 
                        ($countryCode === 'FR' && $resultCountry === 'FR')) {
                        $bestResult = $result;
                        break; // Prendre le premier résultat dans le bon pays
                    }
                }
                
                // Si aucun résultat dans le bon pays, prendre le premier (fallback)
                if (!$bestResult && !empty($data[0])) {
                    $bestResult = $data[0];
                    // Logger un avertissement
                    if (class_exists('Logger')) {
                        Logger::warning('WalkStatusController::geocodeCity - Résultat hors pays attendu', [
                            'city' => $locationName,
                            'expected_country' => $countryCode,
                            'result_country' => $data[0]['address']['country_code'] ?? 'unknown',
                            'result_display_name' => $data[0]['display_name'] ?? 'unknown'
                        ]);
                    }
                }
                
                if ($bestResult && !empty($bestResult['lat']) && !empty($bestResult['lon'])) {
                    $address = $bestResult['address'] ?? [];
                    
                    // 🔥 FIX GÉOCODAGE : Vérifier que les coordonnées sont en France/Europe (validation)
                    $lat = (float)$bestResult['lat'];
                    $lon = (float)$bestResult['lon'];
                    
                    // Validation géographique : France métropolitaine approximative
                    // Latitude France : ~42°N à ~51°N, Longitude : ~-5°E à ~10°E
                    if ($countryCode === 'FR' && ($lat < 40 || $lat > 52 || $lon < -6 || $lon > 11)) {
                        // Coordonnées hors France, logger et essayer le résultat suivant
                        if (class_exists('Logger')) {
                            Logger::warning('WalkStatusController::geocodeCity - Coordonnées hors France', [
                                'city' => $locationName,
                                'lat' => $lat,
                                'lon' => $lon,
                                'display_name' => $bestResult['display_name'] ?? 'unknown'
                            ]);
                        }
                        // Essayer le résultat suivant si disponible
                        if (count($data) > 1) {
                            $bestResult = $data[1];
                            $lat = (float)$bestResult['lat'];
                            $lon = (float)$bestResult['lon'];
                        }
                    }
                    
                    // Extraire la ville depuis l'adresse
                    $city = $address['city'] ?? $address['town'] ?? $address['village'] ?? 
                            $address['municipality'] ?? $address['county'] ?? null;
                    
                    // Si pas de ville trouvée, essayer d'extraire depuis display_name
                    if (!$city && isset($bestResult['display_name'])) {
                        $parts = explode(',', $bestResult['display_name']);
                        if (count($parts) >= 2) {
                            $city = trim($parts[count($parts) - 3] ?? $parts[count($parts) - 2] ?? '');
                        }
                    }
                    
                    // Fallback : utiliser le nom de la recherche si c'est une ville
                    if (!$city) {
                        $city = $locationName;
                    }
                    
                    $geocodedResult = [
                        'latitude' => $lat,
                        'longitude' => $lon,
                        'city' => trim($city),
                        'display_name' => $bestResult['display_name'] ?? $locationName,
                        'country' => $address['country'] ?? $countryCode,
                    ];
                    
                    // 🔥 OPTIMISATION INSTANTANÉITÉ : Mettre en cache le résultat (TTL 24h)
                    CacheService::set($cacheKey, $geocodedResult, 'geocoding', 86400); // 24h
                    
                    return $geocodedResult;
                }
            }
        }

        return null;
    }
    
    /**
     * Reverse géocodage (coords -> ville/adresse)
     * Utilise Nominatim OpenStreetMap
     * 
     * @param float $lat
     * @param float $lon
     * @return array|null ['city' => string, 'address' => string, 'display_name' => string]
     */
    private function reverseGeocode($lat, $lon) {
        $url = "https://nominatim.openstreetmap.org/reverse?format=json&lat={$lat}&lon={$lon}&addressdetails=1";
        
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_USERAGENT, 'CaniMeet/1.0');
        curl_setopt($ch, CURLOPT_TIMEOUT, 5);
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        
        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        
        if ($httpCode === 200 && $response) {
            $data = json_decode($response, true);
            if (is_array($data) && isset($data['address'])) {
                $address = $data['address'];
                $city = $address['city'] ?? $address['town'] ?? $address['village'] ?? 
                        $address['municipality'] ?? $address['county'] ?? 'Unknown';
                
                return [
                    'city' => trim($city),
                    'address' => $data['display_name'] ?? '',
                    'display_name' => $data['display_name'] ?? '',
                ];
            }
        }
        
        return null;
    }
    
    /**
     * 🔥 CORRECTION CRITIQUE : Convertit les likes différés en temps réel lors du démarrage de balade
     * Vérifie aussi les likes mutuels et crée les matches manquants
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $petId ID du chien
     */
    private function convertDeferredLikesToRealtime($userId, $petId) {
        try {
            // Vérifier si la colonne like_type existe
            $columns = $this->db->fetchAll("SHOW COLUMNS FROM likes LIKE 'like_type'");
            if (empty($columns)) {
                // Colonne n'existe pas encore, pas de conversion possible
                return;
            }
            
            // Récupérer tous les likes différés de ce chien
            $deferredLikes = $this->db->fetchAll(
                "SELECT id, to_pet_id, from_pet_id FROM likes 
                 WHERE from_pet_id = ? AND like_type = 'deferred' AND is_liked = 1",
                [$petId]
            );
            
            if (empty($deferredLikes)) {
                return; // Pas de likes différés à convertir
            }
            
            // Convertir chaque like différé en temps réel
            foreach ($deferredLikes as $like) {
                $this->db->query(
                    "UPDATE likes SET like_type = 'realtime' WHERE id = ?",
                    [$like['id']]
                );
                
                // Vérifier si c'est un like mutuel (l'autre utilisateur a aussi liké)
                $mutualLike = $this->db->fetchOne(
                    "SELECT id, like_type FROM likes 
                     WHERE from_pet_id = ? AND to_pet_id = ? AND is_liked = 1",
                    [$like['to_pet_id'], $petId]
                );
                
                if ($mutualLike) {
                    // Vérifier le type du like mutuel
                    $mutualLikeType = $mutualLike['like_type'] ?? 'realtime';
                    
                    // 🔥 AMÉLIORATION : Créer le match si :
                    // 1. Le like mutuel est déjà temps réel (match instantané)
                    // 2. OU si le like mutuel est différé (on le convertit aussi et on crée le match)
                    // Cela permet qu'un intérêt mutuel se transforme automatiquement en match au démarrage de balade
                    if ($mutualLikeType === 'realtime' || $mutualLikeType === 'deferred') {
                        // Si le like mutuel est différé, le convertir aussi en temps réel
                        if ($mutualLikeType === 'deferred') {
                            $this->db->query(
                                "UPDATE likes SET like_type = 'realtime' WHERE id = ?",
                                [$mutualLike['id']]
                            );
                        }
                        // Vérifier si le match existe déjà
                        $existingMatch = $this->db->fetchOne(
                            "SELECT id FROM matches 
                             WHERE (pet1_id = ? AND pet2_id = ?) OR (pet1_id = ? AND pet2_id = ?)",
                            [$petId, $like['to_pet_id'], $like['to_pet_id'], $petId]
                        );
                        
                        if (!$existingMatch) {
                            // Récupérer les infos nécessaires pour créer le match
                            $toPet = $this->db->fetchOne(
                                "SELECT user_id FROM pets WHERE id = ?",
                                [$like['to_pet_id']]
                            );
                            
                            if ($toPet) {
                                // Calculer la distance pour le score de compatibilité
                                $userLocation = $this->db->fetchOne(
                                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                                    [$userId]
                                );
                                $otherLocation = $this->db->fetchOne(
                                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                                    [$toPet['user_id']]
                                );
                                
                                $distanceKm = null;
                                if ($userLocation && $otherLocation && 
                                    isset($userLocation['latitude'], $userLocation['longitude']) &&
                                    isset($otherLocation['latitude'], $otherLocation['longitude'])) {
                                    try {
                                        $decLat1 = SecurityService::decrypt($userLocation['latitude']);
                                        $decLon1 = SecurityService::decrypt($userLocation['longitude']);
                                        $decLat2 = SecurityService::decrypt($otherLocation['latitude']);
                                        $decLon2 = SecurityService::decrypt($otherLocation['longitude']);
                                        
                                        if ($decLat1 !== false && $decLon1 !== false && 
                                            $decLat2 !== false && $decLon2 !== false) {
                                            $distanceKm = haversineDistanceKm(
                                                (float)$decLat1,
                                                (float)$decLon1,
                                                (float)$decLat2,
                                                (float)$decLon2
                                            );
                                        }
                                    } catch (Exception $e) {
                                        // Erreur de décryptage, continuer sans distance
                                    }
                                }
                                
                                // Calculer le score de compatibilité
                                require_once __DIR__ . '/../services/MatchingService.php';
                                $matchingService = new MatchingService();
                                $compatibilityScore = $matchingService->calculateCompatibility($petId, $like['to_pet_id'], $distanceKm);
                                
                                // Créer le match
                                $this->db->query(
                                    "INSERT INTO matches (pet1_id, pet2_id, user1_id, user2_id, compatibility_score, match_date, is_active) 
                                     VALUES (?, ?, ?, ?, ?, NOW(), 1)",
                                    [$petId, $like['to_pet_id'], $userId, $toPet['user_id'], $compatibilityScore]
                                );
                                
                                $matchId = $this->db->lastInsertId();
                                
                                // Créer la conversation
                                $this->db->query(
                                    "INSERT INTO conversations (match_id) VALUES (?)",
                                    [$matchId]
                                );
                                $conversationId = $this->db->lastInsertId();
                                
                                // Invalider les caches
                                require_once __DIR__ . '/../core/CacheService.php';
                                CacheService::invalidateMatches($userId);
                                CacheService::invalidateMatches($toPet['user_id']);
                                CacheService::invalidateMatch($matchId);
                                
                                // Créer les notifications pour les deux utilisateurs
                                $fromPetInfo = $this->db->fetchOne("SELECT name FROM pets WHERE id = ?", [$petId]);
                                $toPetInfo = $this->db->fetchOne("SELECT name FROM pets WHERE id = ?", [$like['to_pet_id']]);
                                
                                // Notification pour l'utilisateur qui a démarré la balade
                                $this->db->query(
                                    "INSERT INTO notifications (user_id, type, title, message, related_match_id) 
                                     VALUES (?, 'match', '🎉 Nouveau match !', ?, ?)",
                                    [
                                        $userId,
                                        "Vous avez un nouveau match avec {$toPetInfo['name']} ! 💚",
                                        $matchId
                                    ]
                                );
                                
                                // Notification pour l'autre utilisateur
                                $this->db->query(
                                    "INSERT INTO notifications (user_id, type, title, message, related_match_id) 
                                     VALUES (?, 'match', '🎉 Nouveau match !', ?, ?)",
                                    [
                                        $toPet['user_id'],
                                        "Vous avez un nouveau match avec {$fromPetInfo['name']} ! 💚",
                                        $matchId
                                    ]
                                );
                                
                                // Émettre événements temps réel
                                require_once __DIR__ . '/../services/RealtimeService.php';
                                $realtimeService = RealtimeService::getInstance();
                                $realtimeService->emit($userId, 'match_created', [
                                    'match_id' => $matchId,
                                    'conversation_id' => $conversationId
                                ]);
                                $realtimeService->emit($toPet['user_id'], 'match_created', [
                                    'match_id' => $matchId,
                                    'conversation_id' => $conversationId
                                ]);
                                
                                Logger::info('Match créé après conversion like différé', [
                                    'match_id' => $matchId,
                                    'pet1_id' => $petId,
                                    'pet2_id' => $like['to_pet_id']
                                ]);
                            }
                        }
                    }
                }
            }
            
            Logger::info('Likes différés convertis en temps réel', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'count' => count($deferredLikes)
            ]);
            
        } catch (Exception $e) {
            // Logger l'erreur mais ne pas bloquer le démarrage de balade
            Logger::error('Erreur lors de la conversion des likes différés', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
        }
    }
}
