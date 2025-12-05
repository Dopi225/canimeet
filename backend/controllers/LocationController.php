<?php

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';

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
            'latitude' => 'required|numeric',
            'longitude' => 'required|numeric',
            'city' => 'max:100',
            'country' => 'max:100',
            'address' => 'max:500',
            'address_validated' => 'boolean'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }
        
        // Validation des coordonnées GPS
        $latitude = (float)$data['latitude'];
        $longitude = (float)$data['longitude'];
        
        if ($latitude < -90 || $latitude > 90) {
            Response::error('Latitude must be between -90 and 90', 400);
        }
        if ($longitude < -180 || $longitude > 180) {
            Response::error('Longitude must be between -180 and 180', 400);
        }

        // Détection automatique de la ville si non fournie
        $city = !empty($data['city']) ? trim($data['city']) : null;
        $country = !empty($data['country']) ? trim($data['country']) : null;
        $address = !empty($data['address']) ? trim($data['address']) : null;
        $addressValidated = isset($data['address_validated']) ? (int)(bool)$data['address_validated'] : 0;
        
        if (!$city && $latitude && $longitude) {
            // Utiliser l'API de géolocalisation inverse (Nominatim - OpenStreetMap)
            $city = $this->reverseGeocode($latitude, $longitude);
        }

        $location = $this->db->fetchOne("SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated FROM locations WHERE user_id = ?", [$userId]);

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
        
        Response::success($location, 'Localisation mise à jour');
    }

    public function getLocation() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $location = $this->db->fetchOne("SELECT id, user_id, latitude, longitude, city, country, address, address_validated, last_updated FROM locations WHERE user_id = ?", [$userId]);
        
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
            
            // Convertir address_validated en booléen pour le frontend
            $location['address_validated'] = (bool)($location['address_validated'] ?? 0);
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
        curl_setopt($ch, CURLOPT_TIMEOUT, 5);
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
}

