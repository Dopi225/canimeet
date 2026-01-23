<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service pour gérer la fraîcheur des zones
 * 
 * Évite le piège du "faux positif"
 * Dégrade visuellement les zones inactives
 * Moins mais vrai > plus mais faux
 */
class ZoneFreshnessService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Met à jour le score de fraîcheur de toutes les zones
     * 
     * Règle : Si une zone n'a pas eu d'activité réelle depuis X jours → dégradation
     * 
     * @return int Nombre de zones mises à jour
     */
    public function updateAllZonesFreshness() {
        try {
            // Calculer le score de fraîcheur basé sur last_active_at
            // 1.0 = activité dans les 24h
            // 0.8 = activité dans les 3 jours
            // 0.5 = activité dans les 7 jours
            // 0.2 = activité dans les 14 jours
            // 0.0 = activité > 14 jours
            $stmt = $this->db->query(
                "UPDATE city_walk_zones SET
                    days_since_last_activity = DATEDIFF(NOW(), last_active_at),
                    freshness_score = CASE
                        WHEN last_active_at IS NULL THEN 0.0
                        WHEN last_active_at >= DATE_SUB(NOW(), INTERVAL 1 DAY) THEN 1.0
                        WHEN last_active_at >= DATE_SUB(NOW(), INTERVAL 3 DAY) THEN 0.8
                        WHEN last_active_at >= DATE_SUB(NOW(), INTERVAL 7 DAY) THEN 0.5
                        WHEN last_active_at >= DATE_SUB(NOW(), INTERVAL 14 DAY) THEN 0.2
                        ELSE 0.0
                    END,
                    updated_at = NOW()
                 WHERE last_active_at IS NOT NULL"
            );

            $affected = $stmt->rowCount();
            
            Logger::info('ZoneFreshnessService::updateAllZonesFreshness - Zones mises à jour', [
                'count' => $affected
            ]);

            return $affected;
        } catch (Exception $e) {
            Logger::error('ZoneFreshnessService::updateAllZonesFreshness - Erreur', [
                'error' => $e->getMessage()
            ]);
            return 0;
        }
    }

    /**
     * Récupère uniquement les zones fraîches pour la carte
     * 
     * @param float $north
     * @param float $south
     * @param float $east
     * @param float $west
     * @param float $minFreshnessScore Score minimum (défaut: 0.2)
     * @param int $limit
     * @return array
     */
    public function getFreshZonesForMap($north, $south, $east, $west, $minFreshnessScore = 0.2, $limit = 50) {
        return $this->db->fetchAll(
            "SELECT * FROM city_walk_zones 
             WHERE lat BETWEEN ? AND ? 
               AND lon BETWEEN ? AND ?
               AND confidence_score > 0
               AND freshness_score >= ?
             ORDER BY freshness_score DESC, confidence_score DESC, last_active_at DESC
             LIMIT ?",
            [$south, $north, $west, $east, $minFreshnessScore, $limit]
        );
    }

    /**
     * Cache une zone si elle est trop inactive
     * 
     * @param int $zoneId
     * @return bool
     */
    public function hideInactiveZone($zoneId) {
        try {
            // Mettre le confidence_score à 0 pour cacher la zone
            $this->db->query(
                "UPDATE city_walk_zones SET confidence_score = 0 WHERE id = ?",
                [$zoneId]
            );
            return true;
        } catch (Exception $e) {
            Logger::error('ZoneFreshnessService::hideInactiveZone - Erreur', [
                'zone_id' => $zoneId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}
