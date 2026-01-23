<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service pour gérer les zones candidates par ville (city_walk_zones)
 * 
 * Principe fondamental : Les gens se baladent toujours aux mêmes endroits
 * Chaque balade sans GPS est attachée à une zone existante, jamais créée librement
 * 
 * Stratégie :
 * 1. Base de zones candidates par ville (OBLIGATOIRE)
 * 2. Première balade sans GPS = ATTACHEMENT À UNE ZONE EXISTANTE
 * 3. Si aucune zone → créer UNE zone racine
 * 4. Renforcement progressif (confidence_score)
 * 5. Création de nouvelles zones contrôlée (plusieurs balades convergentes)
 */
class CityWalkZonesService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Récupère une zone candidate pour une ville
     * 
     * Stratégie :
     * - Si zones existantes : choisir la plus cohérente (confidence, récence)
     * - Si aucune zone : créer une zone racine
     * 
     * @param string $city
     * @param float $centerLat Latitude du centre de la ville (pour zone racine si nécessaire)
     * @param float $centerLon Longitude du centre de la ville (pour zone racine si nécessaire)
     * @return array ['id' => int, 'lat' => float, 'lon' => float, 'radius' => int] Zone candidate
     */
    public function getOrCreateZoneForCity($city, $centerLat = null, $centerLon = null) {
        try {
            // 1. Chercher les zones existantes pour cette ville
            $existingZones = $this->db->fetchAll(
                "SELECT * FROM city_walk_zones 
                 WHERE city = ? 
                 ORDER BY confidence_score DESC, last_active_at DESC, total_walks DESC
                 LIMIT 10",
                [$city]
            );

            // 2. Si zones existantes : choisir la plus cohérente
            if (!empty($existingZones)) {
                // Prendre la zone avec le meilleur score de confiance
                // En cas d'égalité, prendre la plus récente
                $selectedZone = $existingZones[0];
                
                return [
                    'id' => (int)$selectedZone['id'],
                    'lat' => (float)$selectedZone['lat'],
                    'lon' => (float)$selectedZone['lon'],
                    'radius' => (int)$selectedZone['radius'],
                    'confidence_score' => (int)$selectedZone['confidence_score'],
                    'is_existing' => true
                ];
            }

            // 3. Si aucune zone : créer une zone racine
            if ($centerLat === null || $centerLon === null) {
                throw new Exception("Impossible de créer une zone racine sans coordonnées du centre de la ville");
            }

            return $this->createRootZone($city, $centerLat, $centerLon);
        } catch (Exception $e) {
            Logger::error('CityWalkZonesService::getOrCreateZoneForCity - Erreur', [
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }

    /**
     * Crée une zone racine pour une ville neuve
     * 
     * Zone racine :
     * - Rayon large (800-1200m)
     * - Position semi-centrale (mais pas centre exact)
     * - Confidence faible (1)
     * - is_root_zone = 1
     * 
     * 🔥 OPTIMISATION LOGIQUE VILLE SEULE : Méthode publique pour permettre création depuis HabitZonesService
     * 
     * @param string $city
     * @param float $centerLat
     * @param float $centerLon
     * @return array ['id' => int, 'lat' => float, 'lon' => float, 'radius' => int]
     */
    public function createRootZone($city, $centerLat, $centerLon) {
        // Position semi-centrale : décaler de 500-800m du centre exact
        $offsetKm = (rand(500, 800) / 1000.0); // 0.5-0.8 km
        $angle = deg2rad(rand(0, 360));
        
        $latOffset = ($offsetKm * cos($angle)) / 111.0;
        $lonOffset = ($offsetKm * sin($angle)) / (111.0 * cos(deg2rad($centerLat)));
        
        $rootLat = $centerLat + $latOffset;
        $rootLon = $centerLon + $lonOffset;
        
        // Rayon large : 800-1200m
        $radius = rand(800, 1200);
        
        // Créer la zone racine
        $this->db->query(
            "INSERT INTO city_walk_zones 
            (city, lat, lon, radius, confidence_score, total_walks, unique_users, is_root_zone, first_seen_at, last_active_at)
            VALUES (?, ?, ?, ?, 1, 0, 0, 1, NOW(), NOW())",
            [$city, $rootLat, $rootLon, $radius]
        );
        
        $zoneId = $this->db->lastInsertId();
        
        Logger::info('CityWalkZonesService::createRootZone - Zone racine créée', [
            'city' => $city,
            'zone_id' => $zoneId,
            'lat' => $rootLat,
            'lon' => $rootLon,
            'radius' => $radius
        ]);
        
        return [
            'id' => (int)$zoneId,
            'lat' => (float)$rootLat,
            'lon' => (float)$rootLon,
            'radius' => (int)$radius,
            'confidence_score' => 1,
            'is_existing' => false,
            'is_root_zone' => true
        ];
    }

    /**
     * Génère un point à l'intérieur d'une zone
     * 
     * Utilisé pour générer la position d'une balade attachée à une zone
     * Le point est généré aléatoirement dans le rayon de la zone
     * 
     * @param float $zoneLat Latitude du centre de la zone
     * @param float $zoneLon Longitude du centre de la zone
     * @param int $radius Rayon de la zone en mètres
     * @return array ['lat' => float, 'lon' => float]
     */
    public function generatePointInZone($zoneLat, $zoneLon, $radius) {
        // Générer un point aléatoire dans le rayon
        // Distance aléatoire entre 0 et radius
        $distanceKm = (rand(0, $radius) / 1000.0);
        $angle = deg2rad(rand(0, 360));
        
        $latOffset = ($distanceKm * cos($angle)) / 111.0;
        $lonOffset = ($distanceKm * sin($angle)) / (111.0 * cos(deg2rad($zoneLat)));
        
        return [
            'lat' => $zoneLat + $latOffset,
            'lon' => $zoneLon + $lonOffset
        ];
    }

    /**
     * Attache une balade à une zone et renforce la zone
     * 
     * Renforcement progressif :
     * - confidence_score += 1
     * - total_walks += 1
     * - unique_users mis à jour si nouveau user
     * - last_active_at = NOW()
     * 
     * @param int $zoneId ID de la zone
     * @param int $userId ID de l'utilisateur
     * @return bool Succès
     */
    public function attachWalkToZone($zoneId, $userId) {
        try {
            // Validation des paramètres
            if (!$zoneId || !$userId) {
                Logger::warning('CityWalkZonesService::attachWalkToZone - Paramètres invalides', [
                    'zone_id' => $zoneId,
                    'user_id' => $userId
                ]);
                return false;
            }
            
            // Récupérer la zone
            $zone = $this->db->fetchOne(
                "SELECT * FROM city_walk_zones WHERE id = ?",
                [$zoneId]
            );
            
            if (!$zone) {
                Logger::warning('CityWalkZonesService::attachWalkToZone - Zone introuvable', [
                    'zone_id' => $zoneId
                ]);
                return false;
            }
            
            // Vérifier si l'utilisateur a déjà utilisé cette zone
            $userUsedZone = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM walk_events 
                 WHERE city_walk_zone_id = ? AND user_id = ?",
                [$zoneId, $userId]
            );
            
            $isNewUser = ($userUsedZone['count'] ?? 0) == 0;
            
            // Renforcer la zone
            $this->db->query(
                "UPDATE city_walk_zones SET
                    confidence_score = confidence_score + 1,
                    total_walks = total_walks + 1,
                    unique_users = unique_users + ?,
                    last_active_at = NOW(),
                    updated_at = NOW()
                 WHERE id = ?",
                [$isNewUser ? 1 : 0, $zoneId]
            );
            
            Logger::debug('CityWalkZonesService::attachWalkToZone - Zone renforcée', [
                'zone_id' => $zoneId,
                'user_id' => $userId,
                'is_new_user' => $isNewUser,
                'new_confidence' => ($zone['confidence_score'] ?? 0) + 1
            ]);
            
            return true;
        } catch (Exception $e) {
            Logger::error('CityWalkZonesService::attachWalkToZone - Erreur', [
                'zone_id' => $zoneId,
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Trouve la zone la plus proche d'un point donné (pour GPS)
     * 
     * Utilisé quand on a un GPS : on peut quand même attacher à une zone existante
     * si elle est proche (dans un rayon de 500m)
     * 
     * @param string $city
     * @param float $lat
     * @param float $lon
     * @param int $maxDistanceMeters Distance maximale en mètres (défaut: 500)
     * @return array|null Zone trouvée ou null
     */
    public function findNearestZone($city, $lat, $lon, $maxDistanceMeters = 500) {
        try {
            $zones = $this->db->fetchAll(
                "SELECT *, 
                 (6371000 * acos(
                   cos(radians(?)) * cos(radians(lat)) * 
                   cos(radians(lon) - radians(?)) + 
                   sin(radians(?)) * sin(radians(lat))
                 )) as distance_meters
                 FROM city_walk_zones 
                 WHERE city = ? 
                 HAVING distance_meters < ?
                 ORDER BY distance_meters ASC
                 LIMIT 1",
                [$lat, $lon, $lat, $city, $maxDistanceMeters]
            );
            
            if (!empty($zones)) {
                return [
                    'id' => (int)$zones[0]['id'],
                    'lat' => (float)$zones[0]['lat'],
                    'lon' => (float)$zones[0]['lon'],
                    'radius' => (int)$zones[0]['radius'],
                    'distance_meters' => (float)$zones[0]['distance_meters']
                ];
            }
            
            return null;
        } catch (Exception $e) {
            Logger::error('CityWalkZonesService::findNearestZone - Erreur', [
                'city' => $city,
                'lat' => $lat,
                'lon' => $lon,
                'error' => $e->getMessage()
            ]);
            return null;
        }
    }

    /**
     * Crée une nouvelle zone si plusieurs balades convergent dans une direction
     * 
     * Conditions pour créer une nouvelle zone :
     * - Plusieurs balades "dérivent" dans une même direction
     * - OU activité GPS réelle récurrente
     * - OU activité manuelle récurrente
     * 
     * ❌ JAMAIS par un seul utilisateur
     * 
     * @param string $city
     * @param float $lat
     * @param float $lon
     * @param int $minUsers Minimum d'utilisateurs différents (défaut: 3)
     * @return array|null Zone créée ou null si conditions non remplies
     */
    public function createNewZoneIfConvergent($city, $lat, $lon, $minUsers = 3) {
        try {
            // Vérifier s'il y a déjà une zone proche (dans un rayon de 500m)
            $nearbyZone = $this->findNearestZone($city, $lat, $lon, 500);
            
            if ($nearbyZone) {
                // Zone proche existe déjà, ne pas créer
                return null;
            }
            
            // Vérifier le nombre d'utilisateurs différents dans cette zone
            // (basé sur walk_events récents dans un rayon de 300m)
            $recentEvents = $this->db->fetchAll(
                "SELECT DISTINCT user_id FROM walk_events 
                 WHERE city = ? 
                   AND started_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
                   AND (
                     (6371000 * acos(
                       cos(radians(?)) * cos(radians(approx_lat)) * 
                       cos(radians(approx_lon) - radians(?)) + 
                       sin(radians(?)) * sin(radians(approx_lat))
                     )) < 300
                   )",
                [$city, $lat, $lon, $lat]
            );
            
            $uniqueUsers = count($recentEvents);
            
            if ($uniqueUsers < $minUsers) {
                // Pas assez d'utilisateurs différents, ne pas créer
                return null;
            }
            
            // Créer la nouvelle zone
            $radius = 300; // Rayon par défaut
            $this->db->query(
                "INSERT INTO city_walk_zones 
                (city, lat, lon, radius, confidence_score, total_walks, unique_users, is_root_zone, first_seen_at, last_active_at)
                VALUES (?, ?, ?, ?, 1, 0, ?, 0, NOW(), NOW())",
                [$city, $lat, $lon, $radius, $uniqueUsers]
            );
            
            $zoneId = $this->db->lastInsertId();
            
            Logger::info('CityWalkZonesService::createNewZoneIfConvergent - Nouvelle zone créée', [
                'city' => $city,
                'zone_id' => $zoneId,
                'lat' => $lat,
                'lon' => $lon,
                'unique_users' => $uniqueUsers
            ]);
            
            return [
                'id' => (int)$zoneId,
                'lat' => (float)$lat,
                'lon' => (float)$lon,
                'radius' => (int)$radius,
                'confidence_score' => 1,
                'unique_users' => $uniqueUsers
            ];
        } catch (Exception $e) {
            Logger::error('CityWalkZonesService::createNewZoneIfConvergent - Erreur', [
                'city' => $city,
                'lat' => $lat,
                'lon' => $lon,
                'error' => $e->getMessage()
            ]);
            return null;
        }
    }

    /**
     * Récupère toutes les zones candidates pour une ville (pour affichage carte)
     * 
     * @param string $city
     * @param int $limit
     * @return array
     */
    public function getZonesForCity($city, $limit = 50) {
        return $this->db->fetchAll(
            "SELECT * FROM city_walk_zones 
             WHERE city = ? 
             ORDER BY confidence_score DESC, last_active_at DESC
             LIMIT ?",
            [$city, $limit]
        );
    }

    /**
     * Récupère les zones candidates pour la carte (bounds)
     * 
     * Utilisé pour afficher les zones sur la carte selon les bounds visibles
     * 
     * @param float $north
     * @param float $south
     * @param float $east
     * @param float $west
     * @param int $limit
     * @return array
     */
    public function getZonesForMap($north, $south, $east, $west, $limit = 50) {
        return $this->db->fetchAll(
            "SELECT * FROM city_walk_zones 
             WHERE lat BETWEEN ? AND ? 
               AND lon BETWEEN ? AND ?
               AND confidence_score > 0
             ORDER BY confidence_score DESC, last_active_at DESC
             LIMIT ?",
            [$south, $north, $west, $east, $limit]
        );
    }

    /**
     * Initialise des zones candidates par défaut pour une ville
     * 
     * Crée 5-10 zones "neutres" pour démarrer
     * Parcs, berges, quartiers calmes, grands trottoirs, places
     * 
     * @param string $city
     * @param float $centerLat
     * @param float $centerLon
     * @param int $count Nombre de zones à créer (défaut: 7)
     * @return array Zones créées
     */
    public function initializeDefaultZones($city, $centerLat, $centerLon, $count = 7) {
        try {
            // Vérifier si des zones existent déjà
            $existing = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM city_walk_zones WHERE city = ?",
                [$city]
            );
            
            if (($existing['count'] ?? 0) > 0) {
                // Zones existent déjà, ne pas réinitialiser
                return [];
            }
            
            $zones = [];
            
            // Créer des zones réparties autour du centre
            for ($i = 0; $i < $count; $i++) {
                // Distance du centre : 0.5-2.5 km
                $distanceKm = 0.5 + ($i * 0.3); // Échelonner les distances
                $angle = deg2rad(($i * 360 / $count)); // Répartir en cercle
                
                $latOffset = ($distanceKm * cos($angle)) / 111.0;
                $lonOffset = ($distanceKm * sin($angle)) / (111.0 * cos(deg2rad($centerLat)));
                
                $zoneLat = $centerLat + $latOffset;
                $zoneLon = $centerLon + $lonOffset;
                
                // Rayon variable : 300-500m
                $radius = 300 + ($i % 3) * 100;
                
                $this->db->query(
                    "INSERT INTO city_walk_zones 
                    (city, lat, lon, radius, confidence_score, total_walks, unique_users, is_root_zone, first_seen_at, last_active_at)
                    VALUES (?, ?, ?, ?, 1, 0, 0, 0, NOW(), NOW())",
                    [$city, $zoneLat, $zoneLon, $radius]
                );
                
                $zones[] = [
                    'id' => $this->db->lastInsertId(),
                    'lat' => $zoneLat,
                    'lon' => $zoneLon,
                    'radius' => $radius
                ];
            }
            
            Logger::info('CityWalkZonesService::initializeDefaultZones - Zones initialisées', [
                'city' => $city,
                'count' => count($zones)
            ]);
            
            return $zones;
        } catch (Exception $e) {
            Logger::error('CityWalkZonesService::initializeDefaultZones - Erreur', [
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
}
