<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/FeatureFlagsService.php';

/**
 * 🔥 PHASE 3 & 4: ZoneHabitsService
 * 
 * Service pour calculer et gérer les habitudes de balade (zones fréquentées)
 * Calculées à partir de zone_activity après fin de balade
 * 
 * RÈGLES STRICTES :
 * - Calcul automatique après fin de balade
 * - Agrégation par zone uniquement
 * - Aucune position exacte
 */
class ZoneHabitsService {
    private $db;
    private $featureFlags;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->featureFlags = new FeatureFlagsService();
    }
    
    /**
     * 🔥 PHASE 3: Calcule les habitudes de balade pour une balade terminée
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @return bool True si calculé avec succès
     */
    public function calculateHabitsForWalk($userId, $petId, $walkStatusId) {
        try {
            // Récupérer toutes les activités de cette balade
            $activities = $this->db->fetchAll(
                "SELECT 
                    zone_id,
                    entry_time,
                    exit_time,
                    duration_seconds
                 FROM zone_activity
                 WHERE user_id = ? AND pet_id = ? AND walk_status_id = ?
                   AND is_active = 0
                   AND exit_time IS NOT NULL
                 ORDER BY entry_time ASC",
                [$userId, $petId, $walkStatusId]
            );
            
            if (empty($activities)) {
                return true; // Pas d'activités, rien à calculer
            }
            
            // Grouper par zone et calculer les statistiques
            $zoneStats = [];
            foreach ($activities as $activity) {
                $zoneId = $activity['zone_id'];
                
                if (!isset($zoneStats[$zoneId])) {
                    $zoneStats[$zoneId] = [
                        'zone_id' => $zoneId,
                        'visits' => 0,
                        'total_duration' => 0,
                        'first_visit' => null,
                        'last_visit' => null
                    ];
                }
                
                $zoneStats[$zoneId]['visits']++;
                $zoneStats[$zoneId]['total_duration'] += (int)($activity['duration_seconds'] ?? 0);
                
                $entryTime = strtotime($activity['entry_time']);
                if ($zoneStats[$zoneId]['first_visit'] === null || $entryTime < $zoneStats[$zoneId]['first_visit']) {
                    $zoneStats[$zoneId]['first_visit'] = $entryTime;
                }
                if ($zoneStats[$zoneId]['last_visit'] === null || $entryTime > $zoneStats[$zoneId]['last_visit']) {
                    $zoneStats[$zoneId]['last_visit'] = $entryTime;
                }
            }
            
            // Mettre à jour ou créer les habitudes
            foreach ($zoneStats as $stats) {
                $this->updateOrCreateHabit($userId, $stats);
            }
            
            Logger::debug('ZoneHabitsService: Habitudes calculées', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'walk_status_id' => $walkStatusId,
                'zones_count' => count($zoneStats)
            ]);
            
            return true;
        } catch (Exception $e) {
            Logger::error('ZoneHabitsService: Erreur calcul habitudes', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Met à jour ou crée une habitude de zone
     */
    private function updateOrCreateHabit($userId, $stats) {
        // Vérifier si l'habitude existe déjà
        $existing = $this->db->fetchOne(
            "SELECT * FROM zone_habits WHERE user_id = ? AND zone_id = ?",
            [$userId, $stats['zone_id']]
        );
        
        if ($existing) {
            // Mettre à jour
            $newTotalVisits = $existing['total_visits'] + $stats['visits'];
            $newTotalDuration = $existing['total_duration_seconds'] + $stats['total_duration'];
            $newAvgDuration = $newTotalDuration / $newTotalVisits;
            
            // Calculer la fréquence (jours entre visites)
            $daysSinceFirst = ($stats['last_visit'] - $existing['first_visit_at']) / 86400;
            $newFrequency = $daysSinceFirst > 0 ? ($daysSinceFirst / $newTotalVisits) : null;
            
            $this->db->query(
                "UPDATE zone_habits SET
                    total_visits = ?,
                    total_duration_seconds = ?,
                    last_visit_at = FROM_UNIXTIME(?),
                    avg_duration_seconds = ?,
                    visit_frequency_days = ?,
                    updated_at = NOW()
                 WHERE user_id = ? AND zone_id = ?",
                [
                    $newTotalVisits,
                    $newTotalDuration,
                    $stats['last_visit'],
                    (int)$newAvgDuration,
                    $newFrequency,
                    $userId,
                    $stats['zone_id']
                ]
            );
        } else {
            // Créer
            $avgDuration = $stats['visits'] > 0 ? ($stats['total_duration'] / $stats['visits']) : 0;
            
            $this->db->query(
                "INSERT INTO zone_habits (
                    zone_id, user_id, total_visits, total_duration_seconds,
                    first_visit_at, last_visit_at, avg_duration_seconds
                ) VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), FROM_UNIXTIME(?), ?)",
                [
                    $stats['zone_id'],
                    $userId,
                    $stats['visits'],
                    $stats['total_duration'],
                    $stats['first_visit'],
                    $stats['last_visit'],
                    (int)$avgDuration
                ]
            );
        }
    }
    
    /**
     * 🔥 PHASE 4: Récupère les zones d'habitude pour affichage sur carte
     * 
     * @param float|null $north Bounds nord
     * @param float|null $south Bounds sud
     * @param float|null $east Bounds est
     * @param float|null $west Bounds ouest
     * @param int $limit Limite de résultats
     * @return array Zones d'habitude
     */
    public function getHabitZonesForMap($north = null, $south = null, $east = null, $west = null, $limit = 50) {
        try {
            $whereConditions = [];
            $params = [];
            
            // Filtrer par bounds si fournis
            if ($north !== null && $south !== null && $east !== null && $west !== null) {
                $whereConditions[] = "z.center_lat BETWEEN ? AND ?";
                $whereConditions[] = "z.center_lon BETWEEN ? AND ?";
                $params[] = $south;
                $params[] = $north;
                $params[] = $west;
                $params[] = $east;
            }
            
            // Filtrer uniquement les zones fréquentées récemment (30 derniers jours)
            $whereConditions[] = "zh.last_visit_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
            
            // Filtrer uniquement les zones avec au moins 3 visites (zones réellement fréquentées)
            $whereConditions[] = "zh.total_visits >= 3";
            
            $whereClause = implode(' AND ', $whereConditions);
            
            $zones = $this->db->fetchAll(
                "SELECT 
                    z.zone_id,
                    z.center_lat as lat,
                    z.center_lon as lon,
                    z.cell_size_meters,
                    zh.total_visits,
                    zh.total_duration_seconds,
                    zh.avg_duration_seconds,
                    zh.visit_frequency_days,
                    COUNT(DISTINCT zh.user_id) as unique_users
                 FROM zones z
                 JOIN zone_habits zh ON z.zone_id = zh.zone_id
                 WHERE {$whereClause}
                 GROUP BY z.zone_id, z.center_lat, z.center_lon, z.cell_size_meters,
                          zh.total_visits, zh.total_duration_seconds, zh.avg_duration_seconds, zh.visit_frequency_days
                 ORDER BY zh.total_visits DESC, unique_users DESC
                 LIMIT ?",
                array_merge($params, [$limit])
            );
            
            // Formater pour l'API (compatible frontend)
            $result = [];
            foreach ($zones as $zone) {
                $result[] = [
                    'lat' => (float)$zone['lat'],
                    'lon' => (float)$zone['lon'],
                    'count' => (int)$zone['unique_users'], // Nombre d'utilisateurs uniques
                    'unique_users' => (int)$zone['unique_users'], // 🔥 FIX FRONTEND: Pour compatibilité
                    'total_walks' => (int)$zone['total_visits'], // 🔥 FIX FRONTEND: Le frontend attend total_walks
                    'total_visits' => (int)$zone['total_visits'], // Garder pour compatibilité
                    'total_duration_seconds' => (int)$zone['total_duration_seconds'],
                    'avg_duration_seconds' => (int)$zone['avg_duration_seconds'],
                    'visit_frequency_days' => $zone['visit_frequency_days'] ? (float)$zone['visit_frequency_days'] : null,
                    'cell_size' => (float)($zone['cell_size_meters'] / 111000.0), // 🔥 FIX FRONTEND: Convertir en degrés (comme density_zone)
                    'cell_size_meters' => (int)$zone['cell_size_meters'], // Garder pour référence
                    'type' => 'frequent_walking_zone',
                    'privacy_level' => 'fuzzy',
                    'status' => 'frequent'
                ];
            }
            
            return $result;
        } catch (Exception $e) {
            Logger::error('ZoneHabitsService: Erreur récupération zones habitude', [
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
}
