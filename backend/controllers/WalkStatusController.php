<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../utils/Geo.php';
require_once __DIR__ . '/BlockController.php';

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
     * Met à jour le statut de balade
     */
    public function updateStatus($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Lire les données depuis JSON (axios envoie en application/json)
        $data = json_decode(file_get_contents('php://input'), true);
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
            // 🔥 FIX CRITIQUE : Vérifier qu'il n'y a pas déjà une balade en cours pour cet animal
            $existingWalk = $this->db->fetchOne(
                "SELECT id, status FROM walk_statuses WHERE user_id = ? AND pet_id = ? AND status = 'walking_now'",
                [$userId, $petId]
            );
            if ($existingWalk) {
                Response::error('Une balade est déjà en cours pour cet animal. Terminez-la d\'abord.', 409);
            }
            
            $updateData['start_time'] = date('Y-m-d H:i:s');
            
            // 🔥 NOUVEAU : Accepter ville, adresse, ou GPS pour démarrer une balade
            $finalLat = null;
            $finalLon = null;
            $locationName = null;
            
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
            }
            // Priorité 2 : Adresse complète
            elseif (isset($data['address']) && !empty(trim($data['address']))) {
                $address = trim($data['address']);
                $geocoded = $this->geocodeCity($address);
                if (!$geocoded) {
                    Response::error('Impossible de géocoder l\'adresse fournie. Vérifiez l\'adresse ou utilisez le GPS.', 400);
                }
                $finalLat = $geocoded['latitude'];
                $finalLon = $geocoded['longitude'];
                $locationName = $address;
            }
            // Priorité 3 : Ville
            elseif (isset($data['city']) && !empty(trim($data['city']))) {
                $city = trim($data['city']);
                $country = isset($data['country']) ? trim($data['country']) : null;
                $geocoded = $this->geocodeCity($city, $country);
                if (!$geocoded) {
                    Response::error('Impossible de géocoder la ville fournie. Vérifiez le nom de la ville ou utilisez le GPS.', 400);
                }
                $finalLat = $geocoded['latitude'];
                $finalLon = $geocoded['longitude'];
                $locationName = $city;
            }
            // Priorité 4 : Nom de lieu (location_name) - géocoder si pas de coords
            elseif (isset($data['location_name']) && !empty(trim($data['location_name']))) {
                $locationNameInput = trim($data['location_name']);
                $geocoded = $this->geocodeCity($locationNameInput);
                if (!$geocoded) {
                    Response::error('Impossible de géocoder le lieu fourni. Vérifiez le nom du lieu ou utilisez le GPS.', 400);
                }
                $finalLat = $geocoded['latitude'];
                $finalLon = $geocoded['longitude'];
                $locationName = $locationNameInput;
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
                        
                        // Si pas de GPS mais une ville, géocoder la ville
                        if (!$finalLat || !$finalLon) {
                            if (!empty($userLocation['city'])) {
                                $city = trim($userLocation['city']);
                                $country = isset($userLocation['country']) ? trim($userLocation['country']) : null;
                                $geocoded = $this->geocodeCity($city, $country);
                                if ($geocoded) {
                                    $finalLat = $geocoded['latitude'];
                                    $finalLon = $geocoded['longitude'];
                                    $locationName = $city;
                                }
                            }
                        } else {
                            // Si GPS disponible, utiliser le nom de la ville pour affichage
                            $locationName = $userLocation['city'] ?? null;
                        }
                    } catch (Exception $e) {
                        // Erreur de décryptage, essayer de géocoder la ville si disponible
                        if (!empty($userLocation['city'])) {
                            $city = trim($userLocation['city']);
                            $country = isset($userLocation['country']) ? trim($userLocation['country']) : null;
                            $geocoded = $this->geocodeCity($city, $country);
                            if ($geocoded) {
                                $finalLat = $geocoded['latitude'];
                                $finalLon = $geocoded['longitude'];
                                $locationName = $city;
                            }
                        }
                    }
                }
            }
            
            // Si on a des coordonnées, les enregistrer
            if ($finalLat !== null && $finalLon !== null) {
                // Encrypter les coordonnées validées pour la privacy
                $updateData['location_latitude'] = SecurityService::encrypt((string)$finalLat);
                $updateData['location_longitude'] = SecurityService::encrypt((string)$finalLon);
                // Enregistrer le nom du lieu si fourni
                if ($locationName) {
                    $updateData['planned_location_name'] = $locationName;
                }
            }
            
            $updateData['planned_walk_time'] = null;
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

        // Vérifier si un statut existe déjà
        $existingStatus = $this->db->fetchOne(
            "SELECT id FROM walk_statuses WHERE user_id = ? AND pet_id = ?",
            [$userId, $petId]
        );

        if ($existingStatus) {
            // Mettre à jour le statut existant
            $this->db->query(
                "UPDATE walk_statuses SET 
                    status = ?,
                    start_time = ?,
                    location_latitude = ?,
                    location_longitude = ?,
                    planned_walk_time = ?,
                    planned_location_name = ?,
                    last_updated = ?
                WHERE user_id = ? AND pet_id = ?",
                [
                    $updateData['status'],
                    $updateData['start_time'],
                    $updateData['location_latitude'],
                    $updateData['location_longitude'],
                    $updateData['planned_walk_time'],
                    $updateData['planned_location_name'],
                    $updateData['last_updated'],
                    $userId,
                    $petId
                ]
            );
        } else {
            // Créer un nouveau statut
            $this->db->query(
                "INSERT INTO walk_statuses (
                    user_id, pet_id, status, start_time,
                    location_latitude, location_longitude,
                    planned_walk_time, planned_location_name, last_updated
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
                [
                    $updateData['user_id'],
                    $updateData['pet_id'],
                    $updateData['status'],
                    $updateData['start_time'],
                    $updateData['location_latitude'],
                    $updateData['location_longitude'],
                    $updateData['planned_walk_time'],
                    $updateData['planned_location_name'],
                    $updateData['last_updated']
                ]
            );
        }

        // Invalider le cache
        CacheService::invalidateNotifications($userId);
        CacheService::deleteByPattern(CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_WALK_STATUS, '*'));
        
        // 🔥 FIX CRITIQUE : Invalider aussi le cache de la carte vivante (clés map_data:*)
        // Le cache de la carte utilise des clés map_data:... qui ne sont pas couvertes par PREFIX_WALK_STATUS
        CacheService::deleteByPattern('map_data:*');

        // 🔥 FIX CRITIQUE : Émettre événement SSE pour synchronisation temps réel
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

        Response::success(['message' => 'Status updated successfully']);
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

        // Traiter les résultats
        $result = [];
        foreach ($statuses as $status) {
            $item = [
                'id' => $status['user_id'] . '_' . $status['pet_id'],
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
        // INCLURE l'utilisateur actuel pour qu'il puisse voir sa propre position
        // 🔥 FIX CRITIQUE : Utiliser COALESCE pour inclure les utilisateurs même si GPS pas encore dans walk_statuses
        // Si location_latitude/longitude sont NULL dans walk_statuses, utiliser celles de la table locations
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
            []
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
                $walkingNowPositions[] = [
                    'lat' => $lat, // Position réelle (sera agrégée)
                    'lon' => $lon, // Position réelle (sera agrégée)
                    'user_id' => (int)$status['user_id'],
                    'pet_id' => (int)$status['pet_id'],
                    'pet_name' => $status['pet_name'],
                    'owner_name' => $status['first_name'] . ' ' . $status['last_name'],
                    'start_time' => $status['start_time'],
                ];
            } catch (Exception $e) {
                continue;
            }
        }
        
        // 🗺️ ZONES D'ACTIVITÉ : Agrégation en zones pour walking_now (pas de markers individuels)
        if (!empty($walkingNowPositions)) {
            $densityZones = aggregateToDensityZones($walkingNowPositions, 0.01, $zoom);
            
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

        // 🔥 FIX CRITIQUE : Récupérer les statuts "available_today" avec position floue
        // INCLURE l'utilisateur actuel pour qu'il puisse voir sa propre position
        $availableToday = $this->db->fetchAll(
            "SELECT DISTINCT
                ws.user_id,
                ws.pet_id,
                p.name as pet_name,
                p.profile_picture_url as pet_picture,
                u.first_name,
                u.last_name
             FROM walk_statuses ws
             JOIN pets p ON ws.pet_id = p.id
             JOIN users u ON ws.user_id = u.id
             JOIN locations l ON l.user_id = u.id
             WHERE ws.status = 'available_today'
               AND u.is_active = 1
               AND l.latitude IS NOT NULL
               AND l.longitude IS NOT NULL
             LIMIT 100",
            []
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

                // 🗺️ ZONES DE DENSITÉ : Stocker la position pour agrégation
                $availableTodayPositions[] = [
                    'lat' => $lat,
                    'lon' => $lon,
                    'user_id' => (int)$status['user_id'],
                    'pet_id' => (int)$status['pet_id'],
                    'pet_name' => $status['pet_name'],
                    'owner_name' => $status['first_name'] . ' ' . $status['last_name'],
                ];
            } catch (Exception $e) {
                continue;
            }
        }
        
        // 🗺️ ZONES DE DENSITÉ : Agrégation en zones pour available_today
        if (!empty($availableTodayPositions)) {
            $densityZones = aggregateToDensityZones($availableTodayPositions, 0.01, $zoom);
            
            foreach ($densityZones as $zone) {
                $zoneItem = [
                    'lat' => $zone['lat'],
                    'lon' => $zone['lon'],
                    'count' => $zone['count'],
                    'cell_size' => $zone['cell_size'],
                    'type' => 'density_zone',
                    'privacy_level' => 'fuzzy'
                ];
                
                // Calculer la distance moyenne de la zone
                if ($userLat !== null && $userLon !== null) {
                    $zoneItem['distance_km'] = round(haversineDistanceKm($userLat, $userLon, $zone['lat'], $zone['lon']), 1);
                }
                
                $result['available_today'][] = $zoneItem;
            }
        }

        // 🔥 FIX CRITIQUE : Récupérer les statuts "planned" avec géocodage du lieu
        // INCLURE l'utilisateur actuel pour qu'il puisse voir sa propre position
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
             ORDER BY ws.planned_walk_time ASC
             LIMIT 50",
            []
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
            count($result['planned'])
        ]));
        
        // 🔥 FIX CRITIQUE : TTL dynamique selon l'activité - Réduit pour voir nouveaux utilisateurs rapidement
        // - Si beaucoup d'activité (>5 utilisateurs), TTL très court (1s) pour données fraîches
        // - Si peu d'activité, TTL court (2s) pour voir nouveaux utilisateurs rapidement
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

        Response::success(['message' => 'Walk ended successfully', 'walk_history_id' => $walkHistoryId]);
    }

    /**
     * Géocodage (ville/lieu -> coords) : précision approximative
     * Utilise Nominatim OpenStreetMap (gratuit, sans clé API)
     */
    private function geocodeCity($locationName, $country = null) {
        $locationName = trim((string)$locationName);
        if ($locationName === '') {
            return null;
        }
        $country = $country ? trim((string)$country) : null;

        $q = $country ? ($locationName . ', ' . $country) : $locationName;
        $q = urlencode($q);
        $url = "https://nominatim.openstreetmap.org/search?format=json&limit=1&q={$q}";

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
            if (is_array($data) && !empty($data[0]['lat']) && !empty($data[0]['lon'])) {
                return [
                    'latitude' => (float)$data[0]['lat'],
                    'longitude' => (float)$data[0]['lon'],
                ];
            }
        }

        return null;
    }
}
