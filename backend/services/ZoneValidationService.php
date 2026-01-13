<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/FeatureFlagsService.php';

/**
 * 🔥 PHASE 3: ZoneValidationService
 * 
 * Service de validation silencieuse pour comparer anciennes vs nouvelles zones
 * Vérifie cohérence, volumes, absence d'anomalies
 * 
 * RÈGLES STRICTES :
 * - Validation silencieuse (pas d'impact utilisateur)
 * - Logs et métriques uniquement
 * - Détection d'anomalies
 * - Comparaison avec système existant
 */
class ZoneValidationService {
    private $db;
    private $featureFlags;
    private $isEnabled;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->featureFlags = new FeatureFlagsService();
        
        // 🔥 PHASE 3: Vérifier si la validation est activée
        $this->isEnabled = $this->featureFlags->isEnabled('zone_tracking_validation');
    }
    
    /**
     * 🔥 PHASE 3: Compare les zones anciennes vs nouvelles
     * 
     * @return array Résultats de la comparaison
     */
    public function compareZones() {
        if (!$this->isEnabled) {
            return ['enabled' => false];
        }
        
        try {
            $results = [
                'timestamp' => date('Y-m-d H:i:s'),
                'old_system' => [],
                'new_system' => [],
                'comparison' => [],
                'anomalies' => []
            ];
            
            // 1. Récupérer les zones de l'ancien système (depuis walk_history)
            $oldZones = $this->getOldSystemZones();
            $results['old_system'] = [
                'total_zones' => count($oldZones),
                'total_activities' => array_sum(array_column($oldZones, 'count')),
                'zones' => $oldZones
            ];
            
            // 2. Récupérer les zones du nouveau système (depuis zone_activity)
            $newZones = $this->getNewSystemZones();
            $results['new_system'] = [
                'total_zones' => count($newZones),
                'total_activities' => array_sum(array_column($newZones, 'count')),
                'zones' => $newZones
            ];
            
            // 3. Comparer les deux systèmes
            $comparison = $this->compareZoneData($oldZones, $newZones);
            $results['comparison'] = $comparison;
            
            // 4. Détecter les anomalies
            $anomalies = $this->detectAnomalies($oldZones, $newZones, $comparison);
            $results['anomalies'] = $anomalies;
            
            // 5. Logger les résultats
            Logger::info('ZoneValidationService: Comparaison zones', [
                'old_system_zones' => count($oldZones),
                'new_system_zones' => count($newZones),
                'anomalies_count' => count($anomalies),
                'comparison' => $comparison
            ]);
            
            return $results;
        } catch (Exception $e) {
            Logger::error('ZoneValidationService: Erreur comparaison', [
                'error' => $e->getMessage()
            ]);
            return ['error' => $e->getMessage()];
        }
    }
    
    /**
     * Récupère les zones de l'ancien système (depuis walk_history)
     */
    private function getOldSystemZones() {
        // Récupérer les positions depuis walk_history (30 derniers jours)
        $historyWalks = $this->db->fetchAll(
            "SELECT 
                location_latitude,
                location_longitude,
                COUNT(*) as count
             FROM walk_history
             WHERE location_latitude IS NOT NULL
               AND location_longitude IS NOT NULL
               AND end_time >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             GROUP BY location_latitude, location_longitude
             LIMIT 1000",
            []
        );
        
        $zones = [];
        foreach ($historyWalks as $walk) {
            try {
                // Décrypter les coordonnées
                $lat = SecurityService::decrypt($walk['location_latitude']);
                $lon = SecurityService::decrypt($walk['location_longitude']);
                
                if ($lat === false || $lon === false) {
                    continue;
                }
                
                // Calculer la zone (grille de 200m)
                $cellSize = 0.0018; // 200m
                $cellLat = floor((float)$lat / $cellSize) * $cellSize;
                $cellLon = floor((float)$lon / $cellSize) * $cellSize;
                $zoneKey = sprintf('%.4f,%.4f', $cellLat, $cellLon);
                
                if (!isset($zones[$zoneKey])) {
                    $zones[$zoneKey] = [
                        'lat' => $cellLat + ($cellSize / 2),
                        'lon' => $cellLon + ($cellSize / 2),
                        'count' => 0
                    ];
                }
                
                $zones[$zoneKey]['count'] += (int)$walk['count'];
            } catch (Exception $e) {
                continue;
            }
        }
        
        return array_values($zones);
    }
    
    /**
     * Récupère les zones du nouveau système (depuis zone_activity)
     */
    private function getNewSystemZones() {
        $zones = $this->db->fetchAll(
            "SELECT 
                z.zone_id,
                z.center_lat as lat,
                z.center_lon as lon,
                COUNT(za.id) as count,
                SUM(za.duration_seconds) as total_duration
             FROM zones z
             JOIN zone_activity za ON z.zone_id = za.zone_id
             WHERE za.entry_time >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             GROUP BY z.zone_id, z.center_lat, z.center_lon
             LIMIT 1000",
            []
        );
        
        return $zones;
    }
    
    /**
     * Compare les données des deux systèmes
     */
    private function compareZoneData($oldZones, $newZones) {
        $comparison = [
            'volume_diff_percent' => 0,
            'zone_overlap_percent' => 0,
            'avg_count_diff' => 0
        ];
        
        if (empty($oldZones) && empty($newZones)) {
            return $comparison;
        }
        
        // Comparer les volumes
        $oldTotal = array_sum(array_column($oldZones, 'count'));
        $newTotal = array_sum(array_column($newZones, 'count'));
        
        if ($oldTotal > 0) {
            $comparison['volume_diff_percent'] = (($newTotal - $oldTotal) / $oldTotal) * 100;
        }
        
        // Comparer le nombre moyen par zone
        $oldAvg = count($oldZones) > 0 ? ($oldTotal / count($oldZones)) : 0;
        $newAvg = count($newZones) > 0 ? ($newTotal / count($newZones)) : 0;
        
        if ($oldAvg > 0) {
            $comparison['avg_count_diff'] = (($newAvg - $oldAvg) / $oldAvg) * 100;
        }
        
        return $comparison;
    }
    
    /**
     * Détecte les anomalies
     */
    private function detectAnomalies($oldZones, $newZones, $comparison) {
        $anomalies = [];
        
        // Anomalie 1: Différence de volume trop importante (> 50%)
        if (abs($comparison['volume_diff_percent']) > 50) {
            $anomalies[] = [
                'type' => 'volume_mismatch',
                'severity' => 'high',
                'message' => 'Différence de volume > 50% entre ancien et nouveau système',
                'value' => $comparison['volume_diff_percent']
            ];
        }
        
        // Anomalie 2: Aucune zone dans le nouveau système alors que l'ancien en a
        if (empty($newZones) && !empty($oldZones)) {
            $anomalies[] = [
                'type' => 'no_new_zones',
                'severity' => 'critical',
                'message' => 'Aucune zone dans le nouveau système alors que l\'ancien en a'
            ];
        }
        
        // Anomalie 3: Trop de zones dans le nouveau système (> 10x l'ancien)
        if (count($newZones) > count($oldZones) * 10 && count($oldZones) > 0) {
            $anomalies[] = [
                'type' => 'too_many_zones',
                'severity' => 'medium',
                'message' => 'Trop de zones dans le nouveau système',
                'old_count' => count($oldZones),
                'new_count' => count($newZones)
            ];
        }
        
        return $anomalies;
    }
    
    /**
     * 🔥 PHASE 3: Génère des métriques pour monitoring
     * 
     * @return array Métriques
     */
    public function getMetrics() {
        if (!$this->isEnabled) {
            return [];
        }
        
        try {
            $metrics = [
                'timestamp' => date('Y-m-d H:i:s'),
                'zones' => [
                    'total' => 0,
                    'active' => 0,
                    'with_activity' => 0
                ],
                'activities' => [
                    'total' => 0,
                    'active' => 0,
                    'completed' => 0
                ],
                'habits' => [
                    'total' => 0,
                    'users_with_habits' => 0
                ],
                'queue' => [
                    'pending' => 0,
                    'processed' => 0,
                    'errors' => 0
                ]
            ];
            
            // Zones
            $zoneStats = $this->db->fetchOne(
                "SELECT 
                    COUNT(*) as total,
                    COUNT(DISTINCT za.zone_id) as with_activity
                 FROM zones z
                 LEFT JOIN zone_activity za ON z.zone_id = za.zone_id
                 WHERE za.entry_time >= DATE_SUB(NOW(), INTERVAL 7 DAY) OR za.entry_time IS NULL"
            );
            $metrics['zones']['total'] = (int)($zoneStats['total'] ?? 0);
            $metrics['zones']['with_activity'] = (int)($zoneStats['with_activity'] ?? 0);
            
            // Activities
            $activityStats = $this->db->fetchOne(
                "SELECT 
                    COUNT(*) as total,
                    SUM(CASE WHEN is_active = 1 THEN 1 ELSE 0 END) as active,
                    SUM(CASE WHEN is_active = 0 THEN 1 ELSE 0 END) as completed
                 FROM zone_activity
                 WHERE entry_time >= DATE_SUB(NOW(), INTERVAL 7 DAY)"
            );
            $metrics['activities']['total'] = (int)($activityStats['total'] ?? 0);
            $metrics['activities']['active'] = (int)($activityStats['active'] ?? 0);
            $metrics['activities']['completed'] = (int)($activityStats['completed'] ?? 0);
            
            // Habits
            $habitStats = $this->db->fetchOne(
                "SELECT 
                    COUNT(*) as total,
                    COUNT(DISTINCT user_id) as users
                 FROM zone_habits
                 WHERE last_visit_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)"
            );
            $metrics['habits']['total'] = (int)($habitStats['total'] ?? 0);
            $metrics['habits']['users_with_habits'] = (int)($habitStats['users'] ?? 0);
            
            // Queue
            $queueStats = $this->db->fetchOne(
                "SELECT 
                    SUM(CASE WHEN processed = 0 THEN 1 ELSE 0 END) as pending,
                    SUM(CASE WHEN processed = 1 THEN 1 ELSE 0 END) as processed
                 FROM zone_tracking_queue
                 WHERE created_at >= DATE_SUB(NOW(), INTERVAL 24 HOUR)"
            );
            $metrics['queue']['pending'] = (int)($queueStats['pending'] ?? 0);
            $metrics['queue']['processed'] = (int)($queueStats['processed'] ?? 0);
            
            return $metrics;
        } catch (Exception $e) {
            Logger::error('ZoneValidationService: Erreur métriques', [
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
}
