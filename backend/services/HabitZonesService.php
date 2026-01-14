<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/WalkEventsService.php';
require_once __DIR__ . '/CityWalkZonesService.php';

/**
 * Service pour gérer les zones d'habitude intelligentes (habit_zones)
 * 
 * Calcule où les gens se baladent vraiment dans une ville
 * Agrège les walk_events pour créer des zones d'habitude réalistes
 * 
 * 🔥 PRINCIPE FONDAMENTAL : Utilise city_walk_zones (zones candidates)
 * Chaque balade est attachée à une zone existante, jamais créée librement
 */
class HabitZonesService {
    private $db;
    private $walkEventsService;
    private $cityWalkZonesService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->walkEventsService = new WalkEventsService();
        $this->cityWalkZonesService = new CityWalkZonesService();
    }

    /**
     * Génère un point plausible dans une ville en utilisant une zone candidate existante
     * 
     * 🔥 PRINCIPE FONDAMENTAL : On ne génère jamais un point libre
     * On attache toujours à une zone existante (city_walk_zones)
     * 
     * Stratégie :
     * 1. Récupérer ou créer une zone candidate pour la ville
     * 2. Générer un point à l'intérieur du rayon de cette zone
     * 3. Retourner le point + l'ID de la zone pour attachement
     * 
     * @param string $city
     * @param float $centerLat Latitude du centre de la ville
     * @param float $centerLon Longitude du centre de la ville
     * @param int|null $userId Pour attacher la balade à la zone
     * @return array ['lat' => float, 'lon' => float, 'zone_id' => int, 'zone' => array]
     */
    public function generatePlausiblePoint($city, $centerLat, $centerLon, $userId = null) {
        try {
            // 1. Récupérer ou créer une zone candidate pour cette ville
            $zone = $this->cityWalkZonesService->getOrCreateZoneForCity($city, $centerLat, $centerLon);
            
            // 2. Générer un point à l'intérieur du rayon de la zone
            $point = $this->cityWalkZonesService->generatePointInZone(
                $zone['lat'],
                $zone['lon'],
                $zone['radius']
            );
            
            // 3. Retourner le point + l'ID de la zone pour attachement ultérieur
            return [
                'lat' => $point['lat'],
                'lon' => $point['lon'],
                'zone_id' => $zone['id'],
                'zone' => $zone
            ];
        } catch (Exception $e) {
            Logger::error('HabitZonesService::generatePlausiblePoint - Erreur, tentative création zone racine', [
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            
            // 🔥 OPTIMISATION LOGIQUE VILLE SEULE : Fallback robuste - créer zone racine au lieu de point libre
            // PRINCIPE : JAMAIS de point libre, toujours une zone collective
            try {
                // Réessayer avec création forcée de zone racine
                if ($centerLat !== null && $centerLon !== null) {
                    $rootZone = $this->cityWalkZonesService->createRootZone($city, $centerLat, $centerLon);
                    
                    // Générer un point dans cette zone racine
                    $point = $this->cityWalkZonesService->generatePointInZone(
                        $rootZone['lat'],
                        $rootZone['lon'],
                        $rootZone['radius']
                    );
                    
                    Logger::info('HabitZonesService::generatePlausiblePoint - Zone racine créée en fallback', [
                        'city' => $city,
                        'zone_id' => $rootZone['id']
                    ]);
                    
                    return [
                        'lat' => $point['lat'],
                        'lon' => $point['lon'],
                        'zone_id' => $rootZone['id'],
                        'zone' => $rootZone
                    ];
                }
            } catch (Exception $fallbackError) {
                Logger::error('HabitZonesService::generatePlausiblePoint - Échec création zone racine en fallback', [
                    'city' => $city,
                    'error' => $fallbackError->getMessage()
                ]);
            }
            
            // 🔥 DERNIER RECOURS : Si même la création de zone racine échoue, utiliser centre ville
            // Mais avec un décalage minimal pour éviter le centre exact
            $minOffsetKm = 0.3; // 300m minimum du centre
            $angle = deg2rad(rand(0, 360));
            $latOffset = ($minOffsetKm * cos($angle)) / 111.0;
            $lonOffset = ($minOffsetKm * sin($angle)) / (111.0 * cos(deg2rad($centerLat)));
            
            Logger::warning('HabitZonesService::generatePlausiblePoint - Dernier recours utilisé (centre ville décalé)', [
                'city' => $city,
                'center_lat' => $centerLat,
                'center_lon' => $centerLon
            ]);
            
            // Retourner un point décalé mais SANS zone_id (sera géré par le backend)
            return [
                'lat' => $centerLat + $latOffset,
                'lon' => $centerLon + $lonOffset,
                'zone_id' => null, // Pas de zone, mais point décalé du centre
                'zone' => null
            ];
        }
    }

    /**
     * Récupère les zones d'habitude d'un utilisateur pour une ville
     * 
     * @param int $userId
     * @param string $city
     * @param int $limit
     * @return array
     */
    public function getUserHabitZones($userId, $city, $limit = 5) {
        $results = $this->db->fetchAll(
            "SELECT DISTINCT 
                AVG(approx_lat) as lat,
                AVG(approx_lon) as lon,
                COUNT(*) as walk_count
             FROM walk_events
             WHERE user_id = ? AND city = ? AND ended_at IS NOT NULL
             GROUP BY 
                 FLOOR(approx_lat * 100) / 100,
                 FLOOR(approx_lon * 100) / 100
             ORDER BY walk_count DESC, MAX(started_at) DESC
             LIMIT ?",
            [$userId, $city, $limit]
        );
        
        // S'assurer que les valeurs sont des floats
        foreach ($results as &$result) {
            $result['lat'] = (float)$result['lat'];
            $result['lon'] = (float)$result['lon'];
            $result['walk_count'] = (int)$result['walk_count'];
        }
        
        return $results;
    }

    /**
     * Calcule et met à jour les zones d'habitude pour une ville
     * 
     * Agrège les walk_events pour créer des zones d'habitude réalistes
     * 
     * @param string $city
     * @return array Zones d'habitude créées/mises à jour
     */
    public function calculateHabitZonesForCity($city) {
        try {
            // Récupérer tous les événements récents pour cette ville
            $events = $this->walkEventsService->getRecentEventsForCity($city, 2000);
            
            if (empty($events)) {
                return [];
            }
            
            // Grouper par zones de 500m (plus large que zones de densité pour habitudes)
            $zoneGroups = [];
            $cellSize = 0.0045; // 500m en degrés
            
            foreach ($events as $event) {
                $lat = (float)$event['approx_lat'];
                $lon = (float)$event['approx_lon'];
                
                // Calculer la cellule
                $cellLat = floor($lat / $cellSize) * $cellSize;
                $cellLon = floor($lon / $cellSize) * $cellSize;
                $cellKey = sprintf('%.6f,%.6f', $cellLat, $cellLon);
                
                if (!isset($zoneGroups[$cellKey])) {
                    $zoneGroups[$cellKey] = [
                        'lat' => $cellLat + ($cellSize / 2),
                        'lon' => $cellLon + ($cellSize / 2),
                        'total_walks' => 0,
                        'unique_users' => [],
                        'last_active_at' => null
                    ];
                }
                
                $zoneGroups[$cellKey]['total_walks']++;
                if (!in_array($event['user_id'], $zoneGroups[$cellKey]['unique_users'])) {
                    $zoneGroups[$cellKey]['unique_users'][] = $event['user_id'];
                }
                
                $eventTime = new DateTime($event['started_at']);
                if (!$zoneGroups[$cellKey]['last_active_at'] || 
                    $eventTime > new DateTime($zoneGroups[$cellKey]['last_active_at'])) {
                    $zoneGroups[$cellKey]['last_active_at'] = $event['started_at'];
                }
            }
            
            // Filtrer les zones avec au moins 3 utilisateurs différents (comme frequent_walking_zones)
            $habitZones = [];
            foreach ($zoneGroups as $zone) {
                $uniqueUsersCount = count($zone['unique_users']);
                if ($uniqueUsersCount >= 3) {
                    // Calculer le score d'activité (basé sur nombre de balades et utilisateurs)
                    $activityScore = ($zone['total_walks'] * 0.6) + ($uniqueUsersCount * 0.4);
                    
                    // Vérifier si la zone existe déjà
                    $existing = $this->db->fetchOne(
                        "SELECT id FROM habit_zones 
                         WHERE city = ? 
                           AND ABS(lat - ?) < 0.001 
                           AND ABS(lon - ?) < 0.001",
                        [$city, $zone['lat'], $zone['lon']]
                    );
                    
                    if ($existing) {
                        // Mettre à jour la zone existante
                        $this->db->query(
                            "UPDATE habit_zones SET
                                total_walks = ?,
                                unique_users = ?,
                                activity_score = ?,
                                last_active_at = ?,
                                updated_at = NOW()
                             WHERE id = ?",
                            [
                                $zone['total_walks'],
                                $uniqueUsersCount,
                                $activityScore,
                                $zone['last_active_at'],
                                $existing['id']
                            ]
                        );
                    } else {
                        // Créer une nouvelle zone
                        $this->db->query(
                            "INSERT INTO habit_zones 
                            (city, lat, lon, radius, activity_score, total_walks, unique_users, last_active_at, first_seen_at)
                            VALUES (?, ?, ?, 500, ?, ?, ?, ?, NOW())",
                            [
                                $city,
                                $zone['lat'],
                                $zone['lon'],
                                $activityScore,
                                $zone['total_walks'],
                                $uniqueUsersCount,
                                $zone['last_active_at']
                            ]
                        );
                    }
                    
                    $habitZones[] = [
                        'city' => $city,
                        'lat' => $zone['lat'],
                        'lon' => $zone['lon'],
                        'total_walks' => $zone['total_walks'],
                        'unique_users' => $uniqueUsersCount,
                        'activity_score' => $activityScore
                    ];
                }
            }
            
            // Trier par score d'activité
            usort($habitZones, function($a, $b) {
                return $b['activity_score'] <=> $a['activity_score'];
            });
            
            return $habitZones;
        } catch (Exception $e) {
            Logger::error('HabitZonesService::calculateHabitZonesForCity - Erreur', [
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }

    /**
     * Récupère les zones d'habitude pour une ville (pour la carte)
     * 
     * @param string $city
     * @param int $limit
     * @return array
     */
    public function getHabitZonesForCity($city, $limit = 50) {
        return $this->db->fetchAll(
            "SELECT * FROM habit_zones 
             WHERE city = ? AND activity_score > 0
             ORDER BY activity_score DESC, last_active_at DESC
             LIMIT ?",
            [$city, $limit]
        );
    }

    /**
     * Récupère les zones d'habitude pour la carte (bounds)
     * 
     * @param float $north
     * @param float $south
     * @param float $east
     * @param float $west
     * @param int $limit
     * @return array
     */
    public function getHabitZonesForMap($north, $south, $east, $west, $limit = 50) {
        return $this->db->fetchAll(
            "SELECT * FROM habit_zones 
             WHERE lat BETWEEN ? AND ? 
               AND lon BETWEEN ? AND ?
               AND activity_score > 0
             ORDER BY activity_score DESC, last_active_at DESC
             LIMIT ?",
            [$south, $north, $west, $east, $limit]
        );
    }
}
