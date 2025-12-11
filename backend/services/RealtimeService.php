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
        $where = "user_id = ?";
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
}

