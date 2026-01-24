<?php

/**
 * Service pour gérer les mises à jour en temps réel via Server-Sent Events (SSE)
 */
class RealtimeService {
    private $db;
    private static $instance = null;
    
    private function __construct() {
        $this->db = Database::getInstance();
    }
    
    public static function getInstance() {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }
     
    /**
     * Émet un événement pour un utilisateur spécifique
     */
    public function emit($userId, $event, $data) {
        try {
            $userId = (int)$userId;
            if ($userId <= 0) {
                Logger::warning("Realtime event skipped - invalid user_id", [
                    'user_id' => $userId,
                    'event' => $event
                ]);
                return;
            }
            // Insérer l'événement dans la table de queue
            $this->db->query(
                "INSERT INTO realtime_events (user_id, event_type, event_data, created_at) 
                 VALUES (?, ?, ?, NOW())",
                [$userId, $event, json_encode($data)]
            );
            
            Logger::info("Realtime event emitted", [
                'user_id' => $userId,
                'event' => $event,
                'data' => $data
            ]);
        } catch (PDOException $e) {
            // Erreur de base de données (SQL injection, contrainte, etc.)
            Logger::error("Failed to emit realtime event - Database error", [
                'error' => $e->getMessage(),
                'error_code' => $e->getCode(),
                'user_id' => $userId,
                'event' => $event,
                'sql_state' => $e->errorInfo[0] ?? null,
                'driver_code' => $e->errorInfo[1] ?? null
            ]);
            // Ne pas propager l'erreur pour ne pas casser le flux principal
            // L'événement sera simplement perdu, ce qui est acceptable pour la résilience
        } catch (Exception $e) {
            // Autres erreurs
            Logger::error("Failed to emit realtime event - General error", [
                'error' => $e->getMessage(),
                'error_type' => get_class($e),
                'user_id' => $userId,
                'event' => $event,
                'trace' => $e->getTraceAsString()
            ]);
            // Ne pas propager l'erreur pour ne pas casser le flux principal
        }
    }
    
    /**
     * Émet un événement pour plusieurs utilisateurs
     */
    public function emitToUsers(array $userIds, $event, $data) {
        foreach ($userIds as $userId) {
            $this->emit($userId, $event, $data);
        }
    }
    
    /**
     * Récupère les événements en attente pour un utilisateur
     */
    public function getPendingEvents($userId, $lastEventId = null) {
        // IMPORTANT: Support des événements "globaux" (user_id = 0)
        // Cela permet de diffuser certaines mises à jour (ex: activities) à tous les clients
        // sans devoir insérer un événement par utilisateur (scalable).
        $where = "(user_id = ? OR user_id = 0)";
        $params = [$userId];
        
        if ($lastEventId) {
            $where .= " AND id > ?";
            $params[] = $lastEventId;
        }
        
        return $this->db->fetchAll(
            "SELECT id, event_type, event_data, created_at 
             FROM realtime_events 
             WHERE $where 
             ORDER BY id ASC 
             LIMIT 50",
            $params
        );
    }
    
    /**
     * Supprime les événements traités (nettoyage)
     */
    public function deleteProcessedEvents($userId, $maxEventId) {
        $this->db->query(
            "DELETE FROM realtime_events 
             WHERE user_id = ? AND id <= ?",
            [$userId, $maxEventId]
        );
    }
    
    /**
     * Nettoie les événements anciens (plus de 1 heure)
     */
    public function cleanupOldEvents() {
        $this->db->query(
            "DELETE FROM realtime_events 
             WHERE created_at < DATE_SUB(NOW(), INTERVAL 1 HOUR)"
        );
    }
    
    /**
     * Phase 3: Émet un événement pour les utilisateurs à proximité d'un point GPS
     * @param int $sourceUserId ID de l'utilisateur source (exclu des destinataires)
     * @param string $event Type d'événement 
     * @param array $data Données de l'événement
     * @param float $radiusKm Rayon en kilomètres
     */
    public function emitToNearbyUsers($sourceUserId, $event, $data, $radiusKm = 5.0) {
        try {
            require_once __DIR__ . '/../core/SecurityService.php';
            require_once __DIR__ . '/../utils/Geo.php';
            
            // Récupérer la position de l'utilisateur source
            $sourceLocation = $this->db->fetchOne(
                "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                [$sourceUserId]
            );
            
            if (!$sourceLocation) {
                return; // Pas de localisation, on ne peut pas calculer la proximité
            }
            
            // Décrypter les coordonnées
            $sourceLat = null;
            $sourceLon = null;
            try {
                $decLat = SecurityService::decrypt($sourceLocation['latitude'] ?? null);
                $decLng = SecurityService::decrypt($sourceLocation['longitude'] ?? null);
                if ($decLat !== false && is_numeric($decLat)) {
                    $sourceLat = (float)$decLat;
                } elseif (isset($sourceLocation['latitude']) && is_numeric($sourceLocation['latitude'])) {
                    $sourceLat = (float)$sourceLocation['latitude'];
                }
                if ($decLng !== false && is_numeric($decLng)) {
                    $sourceLon = (float)$decLng;
                } elseif (isset($sourceLocation['longitude']) && is_numeric($sourceLocation['longitude'])) {
                    $sourceLon = (float)$sourceLocation['longitude'];
                }
            } catch (Exception $e) {
                return; // Erreur de décryptage
            }
            
            if ($sourceLat === null || $sourceLon === null) {
                return;
            }
            
            // Récupérer tous les utilisateurs avec localisation (approximation rapide)
            // On utilise une approximation rectangulaire pour la performance
            // Puis on filtre précisément avec haversine
            $allUsers = $this->db->fetchAll(
                "SELECT DISTINCT l.user_id, l.latitude, l.longitude
                 FROM locations l
                 JOIN users u ON l.user_id = u.id
                 WHERE l.user_id != ?
                   AND u.is_active = 1
                   AND l.latitude IS NOT NULL
                   AND l.longitude IS NOT NULL",
                [$sourceUserId]
            );
            
            $nearbyUserIds = [];
            foreach ($allUsers as $user) {
                try {
                    $userLat = SecurityService::decrypt($user['latitude'] ?? null);
                    $userLon = SecurityService::decrypt($user['longitude'] ?? null);
                    if ($userLat === false || !is_numeric($userLat)) {
                        $userLat = $user['latitude'];
                    }
                    if ($userLon === false || !is_numeric($userLon)) {
                        $userLon = $user['longitude'];
                    }
                    
                    if (is_numeric($userLat) && is_numeric($userLon)) {
                        $distance = haversineDistanceKm($sourceLat, $sourceLon, (float)$userLat, (float)$userLon);
                        if ($distance <= $radiusKm) {
                            $nearbyUserIds[] = $user['user_id'];
                        }
                    }
                } catch (Exception $e) {
                    continue;
                }
            }
            
            // Émettre l'événement aux utilisateurs à proximité
            if (!empty($nearbyUserIds)) {
                $this->emitToUsers($nearbyUserIds, $event, $data);
            }
        } catch (Exception $e) {
            Logger::warning('Failed to emit to nearby users', [
                'error' => $e->getMessage(),
                'source_user_id' => $sourceUserId,
                'event' => $event
            ]);
        }
    }
}

