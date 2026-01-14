<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service pour gérer l'expérience de balade
 * 
 * Évite les pièges :
 * - Sortie de balade (boucle de consolidation)
 * - Carte vide (transformation en normalité)
 * - Premier bon souvenir (moment de valeur rapide)
 */
class WalkExperienceService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Enregistre le feedback après une balade
     * Question simple : "As-tu croisé quelqu'un aujourd'hui ?"
     * 
     * @param int $userId
     * @param int $petId
     * @param int|null $walkEventId
     * @param int|null $walkStatusId
     * @param bool|null $metSomeone 1 si oui, 0 si non, null si pas répondu
     * @param string|null $feedbackNote Note optionnelle (max 200 caractères)
     * @return bool
     */
    public function saveWalkFeedback($userId, $petId, $walkEventId = null, $walkStatusId = null, $metSomeone = null, $feedbackNote = null) {
        try {
            if ($feedbackNote) {
                $feedbackNote = substr(trim($feedbackNote), 0, 200);
            }

            $this->db->query(
                "INSERT INTO walk_experience_feedback 
                (user_id, pet_id, walk_event_id, walk_status_id, met_someone, feedback_note)
                VALUES (?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                    met_someone = VALUES(met_someone),
                    feedback_note = VALUES(feedback_note),
                    created_at = NOW()",
                [$userId, $petId, $walkEventId, $walkStatusId, $metSomeone, $feedbackNote]
            );

            return true;
        } catch (Exception $e) {
            Logger::error('WalkExperienceService::saveWalkFeedback - Erreur', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Récupère les statistiques pour transformer la carte vide en normalité
     * 
     * @param string $city
     * @return array ['active_hours' => string, 'zone_count' => int, 'recent_activity' => string]
     */
    public function getCityActivityStats($city) {
        try {
            // Heures les plus actives (17h-19h généralement)
            $activeHours = $this->db->fetchAll(
                "SELECT HOUR(started_at) as hour, COUNT(*) as count
                 FROM walk_events
                 WHERE city = ? AND started_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
                 GROUP BY HOUR(started_at)
                 ORDER BY count DESC
                 LIMIT 3",
                [$city]
            );

            $hoursText = "17h–19h"; // Par défaut
            if (!empty($activeHours)) {
                $topHours = array_slice($activeHours, 0, 2);
                $hours = array_map(function($h) { return $h['hour'] . 'h'; }, $topHours);
                $hoursText = implode('–', $hours);
            }

            // Nombre de zones actives
            $zoneCount = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM city_walk_zones 
                 WHERE city = ? AND confidence_score > 0",
                [$city]
            );

            // Activité récente
            $recentActivity = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT user_id) as count
                 FROM walk_events
                 WHERE city = ? AND started_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
                [$city]
            );

            return [
                'active_hours' => $hoursText,
                'zone_count' => (int)($zoneCount['count'] ?? 0),
                'recent_activity' => (int)($recentActivity['count'] ?? 0),
                'message' => $this->generateEmptyMapMessage($city, (int)($recentActivity['count'] ?? 0))
            ];
        } catch (Exception $e) {
            Logger::error('WalkExperienceService::getCityActivityStats - Erreur', [
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            return [
                'active_hours' => '17h–19h',
                'zone_count' => 0,
                'recent_activity' => 0,
                'message' => "Les balades sont plus actives entre 17h–19h"
            ];
        }
    }

    /**
     * Génère un message contextuel pour transformer le vide en normalité
     * 
     * @param string $city
     * @param int $recentActivity
     * @return string
     */
    private function generateEmptyMapMessage($city, $recentActivity) {
        if ($recentActivity >= 5) {
            return "Plusieurs personnes se baladent souvent ici";
        } elseif ($recentActivity >= 2) {
            return "Quelques personnes se baladent régulièrement ici";
        } else {
            return "Tu crées la balade, d'autres te rejoindront";
        }
    }

    /**
     * Récupère le "premier bon souvenir" - moment de valeur rapide
     * 
     * @param int $userId
     * @param string $city
     * @return array ['has_zones' => bool, 'nearby_activity' => bool, 'message' => string]
     */
    public function getFirstGoodMoment($userId, $city) {
        try {
            // Vérifier s'il y a des zones dans la ville
            $zones = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM city_walk_zones 
                 WHERE city = ? AND confidence_score > 0",
                [$city]
            );
            $hasZones = ($zones['count'] ?? 0) > 0;

            // Vérifier activité récente
            $recent = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT user_id) as count
                 FROM walk_events
                 WHERE city = ? AND started_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
                   AND user_id != ?",
                [$city, $userId]
            );
            $nearbyActivity = ($recent['count'] ?? 0) > 0;

            $message = "Bienvenue ! ";
            if ($hasZones && $nearbyActivity) {
                $message .= "D'autres personnes se baladent déjà ici";
            } elseif ($hasZones) {
                $message .= "Des zones de balade sont disponibles";
            } else {
                $message .= "Tu crées les premières zones de balade";
            }

            return [
                'has_zones' => $hasZones,
                'nearby_activity' => $nearbyActivity,
                'message' => $message
            ];
        } catch (Exception $e) {
            Logger::error('WalkExperienceService::getFirstGoodMoment - Erreur', [
                'user_id' => $userId,
                'city' => $city,
                'error' => $e->getMessage()
            ]);
            return [
                'has_zones' => false,
                'nearby_activity' => false,
                'message' => "Bienvenue ! Tu crées les premières zones de balade"
            ];
        }
    }
}
