<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service pour gérer les événements de balade (walk_events)
 * 
 * Sépare la position instantanée (walk_statuses) de la mémoire spatiale (walk_events)
 * Enregistre chaque balade avec sa précision réelle
 */
class WalkEventsService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Crée un événement de balade
     * 
     * 🔥 NOUVEAU : Supporte city_walk_zone_id pour attacher la balade à une zone candidate
     * 
     * @param int $userId
     * @param int $petId
     * @param int|null $walkStatusId
     * @param string $city
     * @param float $lat
     * @param float $lon
     * @param string $precisionLevel 'gps', 'city', ou 'mixed'
     * @param bool $hasGps
     * @param int|null $cityWalkZoneId ID de la zone candidate (city_walk_zones)
     * @return int ID de l'événement créé
     */
    public function createWalkEvent($userId, $petId, $walkStatusId, $city, $lat, $lon, $precisionLevel = 'city', $hasGps = false, $cityWalkZoneId = null) {
        try {
            // Validation : la ville ne doit pas être vide
            if (empty($city) || trim($city) === '') {
                // Si pas de ville, essayer de récupérer depuis locations
                $userLoc = $this->db->fetchOne(
                    "SELECT city FROM locations WHERE user_id = ?",
                    [$userId]
                );
                $city = $userLoc['city'] ?? 'Unknown';
            }
            
            $this->db->query(
                "INSERT INTO walk_events 
                (user_id, pet_id, walk_status_id, city_walk_zone_id, started_at, city, approx_lat, approx_lon, precision_level, has_gps) 
                VALUES (?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?)",
                [$userId, $petId, $walkStatusId, $cityWalkZoneId, trim($city), $lat, $lon, $precisionLevel, $hasGps ? 1 : 0]
            );
            
            return $this->db->lastInsertId();
        } catch (Exception $e) {
            Logger::error('WalkEventsService::createWalkEvent - Erreur', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }

    /**
     * Finalise un événement de balade (met à jour ended_at et duration)
     * 
     * @param int $eventId
     * @return bool
     */
    public function endWalkEvent($eventId) {
        try {
            // Récupérer l'événement pour calculer la durée
            $event = $this->db->fetchOne(
                "SELECT started_at FROM walk_events WHERE id = ?",
                [$eventId]
            );
            
            if (!$event) {
                return false;
            }
            
            $startedAt = new DateTime($event['started_at']);
            $endedAt = new DateTime();
            $durationSeconds = $endedAt->getTimestamp() - $startedAt->getTimestamp();
            
            $this->db->query(
                "UPDATE walk_events SET ended_at = NOW(), duration_seconds = ? WHERE id = ?",
                [$durationSeconds, $eventId]
            );
            
            return true;
        } catch (Exception $e) {
            Logger::error('WalkEventsService::endWalkEvent - Erreur', [
                'event_id' => $eventId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Récupère l'événement actif pour un utilisateur/chien
     * 
     * @param int $userId
     * @param int $petId
     * @return array|null
     */
    public function getActiveWalkEvent($userId, $petId) {
        return $this->db->fetchOne(
            "SELECT * FROM walk_events 
             WHERE user_id = ? AND pet_id = ? AND ended_at IS NULL 
             ORDER BY started_at DESC LIMIT 1",
            [$userId, $petId]
        );
    }

    /**
     * Met à jour le nombre de points GPS pour un événement
     * 
     * @param int $eventId
     * @param int $count
     * @return bool
     */
    public function updateGpsPointsCount($eventId, $count) {
        try {
            $this->db->query(
                "UPDATE walk_events SET gps_points_count = ?, has_gps = 1 WHERE id = ?",
                [$count, $eventId]
            );
            return true;
        } catch (Exception $e) {
            Logger::error('WalkEventsService::updateGpsPointsCount - Erreur', [
                'event_id' => $eventId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Récupère les événements récents pour une ville (30 derniers jours)
     * 
     * @param string $city
     * @param int $limit
     * @return array
     */
    public function getRecentEventsForCity($city, $limit = 1000) {
        return $this->db->fetchAll(
            "SELECT * FROM walk_events 
             WHERE city = ? AND started_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             ORDER BY started_at DESC 
             LIMIT ?",
            [$city, $limit]
        );
    }
}
