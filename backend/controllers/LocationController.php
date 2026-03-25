<?php

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../services/AuditService.php';

class LocationController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    public function updateLocation() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }
        
        // Sanitization des données
        $data = Validator::sanitizeInput($data);
        
        $validator = new Validator();

        if (!$validator->validate($data, [
            // IMPORTANT: la position exacte n'est jamais obligatoire.
            // On accepte (ville) OU (latitude/longitude) OU les deux.
            'latitude' => 'latitude',
            'longitude' => 'longitude',
            'city' => 'max:100',
            'country' => 'max:100',
            'address' => 'max:500',
            'address_validated' => 'boolean'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }
        
        // Entrées
        $city = !empty($data['city']) ? trim($data['city']) : null;
        $country = !empty($data['country']) ? trim($data['country']) : null;
        $address = !empty($data['address']) ? trim($data['address']) : null;
        $addressValidated = isset($data['address_validated']) ? (int)(bool)$data['address_validated'] : 0;

        $hasLat = isset($data['latitude']) && $data['latitude'] !== null && $data['latitude'] !== '' && is_numeric($data['latitude']);
        $hasLng = isset($data['longitude']) && $data['longitude'] !== null && $data['longitude'] !== '' && is_numeric($data['longitude']);

        $latitude = $hasLat ? (float)$data['latitude'] : null;
        $longitude = $hasLng ? (float)$data['longitude'] : null;

        // Au moins une information doit être disponible (ville ou coords).
        if ((!$city || $city === '') && ($latitude === null || $longitude === null)) {
            Response::error('Veuillez renseigner une ville ou une position', 400);
        }

        // Validation des coordonnées GPS déjà faite par le Validator avec les règles 'latitude' et 'longitude'

        // Détection automatique de la ville si non fournie (si coords disponibles)
        if ((!$city || $city === '') && $latitude !== null && $longitude !== null) {
            $city = $this->reverseGeocode($latitude, $longitude);
        }

        $location = $this->db->fetchOne("SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated FROM locations WHERE user_id = ?", [$userId]);

        // Si pas de coords fournies mais une ville est fournie, géocoder la ville (précision ville, respect vie privée).
        // Fallback: conserver les coords existantes si déjà présentes, sinon utiliser un centre pays (best-effort).
        if (($latitude === null || $longitude === null) && $city) {
            $coords = $this->geocodeCity($city, $country);
            if ($coords && isset($coords['latitude']) && isset($coords['longitude'])) {
                $latitude = (float)$coords['latitude'];
                $longitude = (float)$coords['longitude'];
                // Une ville géocodée ne doit pas être traitée comme une adresse validée/exacte.
                $addressValidated = 0;
                if (!$address) $address = null;
            } else {
                // Si on a déjà une localisation, ne pas casser: garder les anciennes coords
                if ($location) {
                    $prevLat = SecurityService::decrypt($location['latitude']);
                    $prevLng = SecurityService::decrypt($location['longitude']);
                    $latitude = ($prevLat !== false && is_numeric($prevLat)) ? (float)$prevLat : (is_numeric($location['latitude']) ? (float)$location['latitude'] : 48.8566);
                    $longitude = ($prevLng !== false && is_numeric($prevLng)) ? (float)$prevLng : (is_numeric($location['longitude']) ? (float)$location['longitude'] : 2.3522);
                } else {
                    // Fallback très coarse: centre France (évite un blocage).
                    $latitude = 46.2276;
                    $longitude = 2.2137;
                }
                $addressValidated = 0;
                if (!$address) $address = null;
            }
        }

        // Chiffrer les coordonnées GPS sensibles
        $encryptedLatitude = SecurityService::encrypt((string)$latitude);
        $encryptedLongitude = SecurityService::encrypt((string)$longitude);
        
        if (!$encryptedLatitude || !$encryptedLongitude) {
            Logger::error('Failed to encrypt location', ['user_id' => $userId]);
            Response::error('Erreur lors du chiffrement de la localisation', 500);
        }
        
        if ($location) {
            $this->db->query(
                "UPDATE locations SET latitude = ?, longitude = ?, city = ?, country = ?, address = ?, address_validated = ?, last_updated = NOW() 
                 WHERE user_id = ?",
                [
                    $encryptedLatitude,
                    $encryptedLongitude,
                    $city,
                    $country,
                    $address,
                    $addressValidated,
                    $userId
                ]
            );
        } else {
            $this->db->query(
                "INSERT INTO locations (user_id, latitude, longitude, city, country, address, address_validated) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    $userId,
                    $encryptedLatitude,
                    $encryptedLongitude,
                    $city,
                    $country,
                    $address,
                    $addressValidated
                ]
            );
        }

        $location = $this->db->fetchOne("SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated FROM locations WHERE user_id = ?", [$userId]);
        
        // Déchiffrer pour la réponse
        if ($location) {
            // Vérifier si les valeurs sont chiffrées (commencent par base64 valide) ou sont des nombres bruts
            $decryptedLat = SecurityService::decrypt($location['latitude']);
            $decryptedLng = SecurityService::decrypt($location['longitude']);
            
            // Si le déchiffrement échoue, essayer de traiter comme valeur numérique brute (anciennes données)
            if ($decryptedLat === false && is_numeric($location['latitude'])) {
                $location['latitude'] = (float)$location['latitude'];
            } elseif ($decryptedLat !== false) {
                $location['latitude'] = (float)$decryptedLat;
            } else {
                $location['latitude'] = null;
            }
            
            if ($decryptedLng === false && is_numeric($location['longitude'])) {
                $location['longitude'] = (float)$location['longitude'];
            } elseif ($decryptedLng !== false) {
                $location['longitude'] = (float)$decryptedLng;
            } else {
                $location['longitude'] = null;
            }
        }
        
        // Invalider le cache car la localisation change affecte les matches potentiels
        // Invalider le cache utilisateur avec matches potentiels
        CacheService::invalidateUser($userId, true);

        try {
            (new AuditService())->log('location_updated', [], $userId);
        } catch (Exception $e) {
            // Ne pas faire échouer la mise à jour
        }
        
        // Ajouter un signal de précision (additif, non bloquant) pour l'UI
        if ($location) {
            $location['geo_precision'] = ($location['address_validated'] ?? false) ? 'exact' : 'city';
        }

        // 🔥 INSTANTANÉ : Émettre événement SSE pour synchronisation temps réel immédiate
        try {
            require_once __DIR__ . '/../services/RealtimeService.php';
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emit($userId, 'location_updated', [
                'user_id' => $userId,
                'location' => $location,
                'timestamp' => date('Y-m-d H:i:s')
            ]);
        } catch (Exception $e) {
            // Ne pas bloquer la réponse si l'événement SSE échoue
            Logger::warning('LocationController::updateLocation - Failed to emit SSE event', [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }

        Response::success($location, 'Localisation mise à jour');
    }

    public function getLocation() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer uniquement la ligne locations (pas de RIGHT JOIN qui renverrait une ligne avec l.id NULL)
        $location = $this->db->fetchOne(
            "SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated 
             FROM locations WHERE user_id = ?",
            [$userId]
        );
        
        // Si pas de ligne locations (nouveau compte), ne pas renvoyer de localisation → l'utilisateur doit la définir
        if (!$location) {
            $user = $this->db->fetchOne("SELECT id, city FROM users WHERE id = ?", [$userId]);
            if ($user && !empty($user['city'])) {
                // Créer une location basée sur la ville du profil
                $coords = $this->geocodeCity($user['city'], 'FR');
                if ($coords) {
                    $encryptedLat = SecurityService::encrypt((string)$coords['latitude']);
                    $encryptedLng = SecurityService::encrypt((string)$coords['longitude']);
                    if ($encryptedLat && $encryptedLng) {
                        $this->db->query(
                            "INSERT INTO locations (user_id, latitude, longitude, city, country, address_validated) 
                             VALUES (?, ?, ?, ?, 'FR', 0)",
                            [$userId, $encryptedLat, $encryptedLng, $user['city']]
                        );
                        // Récupérer la location créée
                        $location = $this->db->fetchOne(
                            "SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated 
                             FROM locations WHERE user_id = ?",
                            [$userId]
                        );
                    }
                }
            }
        }
        
        // Déchiffrer les coordonnées GPS
        if ($location) {
            // Vérifier si les valeurs sont chiffrées (commencent par base64 valide) ou sont des nombres bruts
            $decryptedLat = SecurityService::decrypt($location['latitude']);
            $decryptedLng = SecurityService::decrypt($location['longitude']);
            
            // Si le déchiffrement échoue, essayer de traiter comme valeur numérique brute (anciennes données)
            if ($decryptedLat === false && is_numeric($location['latitude'])) {
                $location['latitude'] = (float)$location['latitude'];
            } elseif ($decryptedLat !== false) {
                $location['latitude'] = (float)$decryptedLat;
            } else {
                $location['latitude'] = null;
            }
            
            if ($decryptedLng === false && is_numeric($location['longitude'])) {
                $location['longitude'] = (float)$location['longitude'];
            } elseif ($decryptedLng !== false) {
                $location['longitude'] = (float)$decryptedLng;
            } else {
                $location['longitude'] = null;
            }
            
            // 🔥 FIX GÉOCODAGE : Validation automatique - vérifier si les coordonnées correspondent à la ville
            if (!empty($location['city']) && $location['latitude'] !== null && $location['longitude'] !== null) {
                $currentLat = $location['latitude'];
                $currentLon = $location['longitude'];
                $city = trim($location['city']);
                $country = $location['country'] ?? 'FR';
                
                // Vérifier si les coordonnées sont hors de France (pour FR)
                $isOutOfFrance = false;
                if ($country === 'FR' && ($currentLat < 40 || $currentLat > 52 || $currentLon < -6 || $currentLon > 11)) {
                    $isOutOfFrance = true;
                    if (class_exists('Logger')) {
                        Logger::warning('LocationController::getLocation - Coordonnées hors France détectées', [
                            'user_id' => $userId,
                            'city' => $city,
                            'current_lat' => $currentLat,
                            'current_lon' => $currentLon
                        ]);
                    }
                }
                
                // Géocoder la ville pour obtenir les coordonnées attendues
                $expectedCoords = $this->geocodeCity($city, $country);
                
                if ($expectedCoords && isset($expectedCoords['latitude']) && isset($expectedCoords['longitude'])) {
                    $expectedLat = (float)$expectedCoords['latitude'];
                    $expectedLon = (float)$expectedCoords['longitude'];
                    
                    // Calculer la distance entre les coordonnées actuelles et attendues
                    require_once __DIR__ . '/../utils/Geo.php';
                    $distanceKm = haversineDistanceKm($currentLat, $currentLon, $expectedLat, $expectedLon);
                    
                    // Seuil de tolérance : 50km (au-delà, on considère que les coordonnées ne correspondent pas)
                    $maxDistanceKm = 50;
                    
                    // Mettre à jour automatiquement si :
                    // 1. Distance > 50km OU
                    // 2. Coordonnées hors de France (pour FR)
                    if ($isOutOfFrance || $distanceKm > $maxDistanceKm) {
                        if (class_exists('Logger')) {
                            Logger::info('LocationController::getLocation - Correction automatique des coordonnées', [
                                'user_id' => $userId,
                                'city' => $city,
                                'old_lat' => $currentLat,
                                'old_lon' => $currentLon,
                                'new_lat' => $expectedLat,
                                'new_lon' => $expectedLon,
                                'distance_km' => round($distanceKm, 2),
                                'reason' => $isOutOfFrance ? 'hors_france' : 'distance_exceeded'
                            ]);
                        }
                        
                        // Mettre à jour les coordonnées dans la base de données
                        $encryptedLat = SecurityService::encrypt((string)$expectedLat);
                        $encryptedLng = SecurityService::encrypt((string)$expectedLon);
                        
                        if ($encryptedLat && $encryptedLng) {
                            $this->db->query(
                                "UPDATE locations SET latitude = ?, longitude = ?, last_updated = NOW() WHERE user_id = ?",
                                [$encryptedLat, $encryptedLng, $userId]
                            );
                            
                            // Mettre à jour les coordonnées dans l'objet location pour la réponse
                            $location['latitude'] = $expectedLat;
                            $location['longitude'] = $expectedLon;
                            
                            // Invalider le cache de géocodage pour cette ville (si nécessaire)
                            $cacheKey = 'geocode_city:' . md5($city . '|' . $country);
                            CacheService::delete($cacheKey);
                        }
                    }
                }
            }
            
            // Convertir address_validated en booléen pour le frontend
            $location['address_validated'] = (bool)($location['address_validated'] ?? 0);
        } else {
            // 🔥 FIX : Si pas de location, retourner au moins la ville du profil utilisateur
            $user = $this->db->fetchOne("SELECT id, city FROM users WHERE id = ?", [$userId]);
            if ($user && !empty($user['city'])) {
                $location = [
                    'user_id' => $userId,
                    'city' => $user['city'],
                    'latitude' => null,
                    'longitude' => null,
                    'country' => 'FR',
                    'address' => null,
                    'address_validated' => false,
                    'geo_precision' => 'city'
                ];
            }
        }
        
        // Signal de précision (additif) pour l'UI
        if ($location) {
            $location['geo_precision'] = ($location['address_validated'] ?? false) ? 'exact' : 'city';
        }

        Response::success($location);
    }

    /**
     * Géolocalisation inverse : convertir lat/lng en nom de ville
     * Utilise l'API Nominatim d'OpenStreetMap (gratuite, sans clé API)
     */
    private function reverseGeocode($latitude, $longitude) {
        $url = "https://nominatim.openstreetmap.org/reverse?format=json&lat={$latitude}&lon={$longitude}&addressdetails=1";
        
        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_USERAGENT, 'MattingMatch/1.0');
        curl_setopt($ch, CURLOPT_TIMEOUT, 8); // 8s pour éviter timeout client 10s (Nominatim peut être lent)
        curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
        
        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
        
        if ($httpCode === 200 && $response) {
            $data = json_decode($response, true);
            if ($data && isset($data['address'])) {
                // Priorité : city > town > village > municipality
                if (isset($data['address']['city'])) {
                    return $data['address']['city'];
                } elseif (isset($data['address']['town'])) {
                    return $data['address']['town'];
                } elseif (isset($data['address']['village'])) {
                    return $data['address']['village'];
                } elseif (isset($data['address']['municipality'])) {
                    return $data['address']['municipality'];
                }
            }
        }
        
        return null; // Retourne null si la détection échoue
    }

    /**
     * Géocodage (ville -> coords) : précision ville (pas une position exacte)
     * Best-effort via Nominatim, sans clé API.
     * 🔥 FIX : Méthode publique pour permettre l'utilisation depuis UserController
     */
    public function geocodeCity($city, $country = null) {
        $city = trim((string)$city);
        if ($city === '') return null;
        
        // 🔥 FIX GÉOCODAGE : Pays par défaut FR si non spécifié (évite ambiguïtés)
        if (!$country) {
            $country = 'FR'; // FR par défaut
        }
        $country = trim((string)$country);
        $countryCode = strtoupper($country); // FR, BE, CH, etc.

        // 🔥 FIX GÉOCODAGE : Utiliser countrycodes pour restreindre la recherche au pays spécifié
        $q = urlencode($city);
        $url = "https://nominatim.openstreetmap.org/search?format=json&limit=5&q={$q}&countrycodes={$countryCode}&accept-language=fr";

        $ch = curl_init();
        curl_setopt($ch, CURLOPT_URL, $url);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_USERAGENT, 'MattingMatch/1.0');
        curl_setopt($ch, CURLOPT_TIMEOUT, 8); // 8s pour éviter timeout client (Nominatim peut être lent)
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
                }
                
                if ($bestResult && !empty($bestResult['lat']) && !empty($bestResult['lon'])) {
                    $lat = (float)$bestResult['lat'];
                    $lon = (float)$bestResult['lon'];
                    
                    // 🔥 FIX GÉOCODAGE : Validation géographique pour France
                    if ($countryCode === 'FR' && ($lat < 40 || $lat > 52 || $lon < -6 || $lon > 11)) {
                        // Coordonnées hors France, essayer le résultat suivant
                        if (count($data) > 1) {
                            $bestResult = $data[1];
                            $lat = (float)$bestResult['lat'];
                            $lon = (float)$bestResult['lon'];
                        }
                    }
                    
                    return [
                        'latitude' => $lat,
                        'longitude' => $lon,
                    ];
                }
            }
        }

        return null;
    }
}

