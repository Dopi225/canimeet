<?php
/**
 * 🎯 SERVICE D'OBSERVABILITÉ GLOBALE - GOD MODE
 * 
 * Stocke et analyse TOUS les événements observables :
 * - Actions utilisateur
 * - Erreurs front/back
 * - Latences
 * - Anomalies
 * - Tentatives suspectes
 */

class ObservabilityService {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance(); 
        $this->ensureTableExists();
    }
    
    /**
     * Crée la table si elle n'existe pas
     */
    private function ensureTableExists() {
        try {
            $this->db->query("
                CREATE TABLE IF NOT EXISTS observability_events (
                    id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    event_id VARCHAR(255) UNIQUE NOT NULL,
                    event_type VARCHAR(100) NOT NULL,
                    timestamp DATETIME NOT NULL,
                    data JSON NOT NULL,
                    user_id INT UNSIGNED NULL,
                    ip_address VARCHAR(45) NULL,
                    user_agent TEXT NULL,
                    url TEXT NULL,
                    path VARCHAR(500) NULL,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_event_type (event_type),
                    INDEX idx_timestamp (timestamp),
                    INDEX idx_user_id (user_id),
                    INDEX idx_created_at (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
        } catch (Exception $e) {
            // Table existe déjà ou erreur - ignorer silencieusement
            Logger::warning('ObservabilityService::ensureTableExists - ' . $e->getMessage());
        }
    }
    
    /**
     * Enregistre des événements en batch
     */
    public function recordEvents(array $events) {
        if (empty($events)) {
            return;
        }
        
        $userId = $GLOBALS['current_user_id'] ?? null;
        $ipAddress = $_SERVER['REMOTE_ADDR'] ?? null;
        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? null;
        
        try {
            $this->db->beginTransaction();
            
            foreach ($events as $event) {
                $eventId = $event['id'] ?? null;
                $eventType = $event['type'] ?? 'unknown';
                $timestamp = $event['timestamp'] ?? date('Y-m-d H:i:s');
                $data = $event['data'] ?? [];
                
                // Extraire userId depuis les données si présent
                $eventUserId = $data['userId'] ?? $data['user_id'] ?? $userId;
                
                // Extraire URL/path depuis les données
                $url = $data['url'] ?? null;
                $path = $data['path'] ?? null;
                
                // Ignorer userId dans les données JSON pour éviter duplication
                unset($data['userId'], $data['user_id']);
                
                try {
                    $this->db->query(
                        "INSERT INTO observability_events 
                         (event_id, event_type, timestamp, data, user_id, ip_address, user_agent, url, path)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                         ON DUPLICATE KEY UPDATE 
                         event_type = VALUES(event_type),
                         data = VALUES(data)",
                        [
                            $eventId,
                            $eventType,
                            $timestamp,
                            json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                            $eventUserId,
                            $ipAddress,
                            $userAgent,
                            $url,
                            $path
                        ]
                    );
                } catch (Exception $e) {
                    // Ignorer les erreurs individuelles pour ne pas bloquer le batch
                    Logger::warning('ObservabilityService::recordEvents - Failed to insert event', [
                        'event_id' => $eventId,
                        'error' => $e->getMessage()
                    ]);
                }
            }
            
            $this->db->commit();
        } catch (Exception $e) {
            $this->db->rollBack();
            Logger::error('ObservabilityService::recordEvents - Transaction failed', [
                'error' => $e->getMessage(),
                'events_count' => count($events)
            ]);
            throw $e;
        }
    }
    
    /**
     * Récupère les événements avec filtres
     */
    public function getEvents(array $filters = []) {
        $where = ["1=1"];
        $params = [];
        
        if (!empty($filters['event_type'])) {
            $where[] = "event_type = ?";
            $params[] = $filters['event_type'];
        }
        
        if (!empty($filters['user_id'])) {
            $where[] = "user_id = ?";
            $params[] = (int)$filters['user_id'];
        }
        
        if (!empty($filters['date_from'])) {
            $where[] = "timestamp >= ?";
            $params[] = $filters['date_from'];
        }
        
        if (!empty($filters['date_to'])) {
            $where[] = "timestamp <= ?";
            $params[] = $filters['date_to'];
        }
        
        if (!empty($filters['path'])) {
            $where[] = "path LIKE ?";
            $params[] = '%' . $filters['path'] . '%';
        }
        
        $page = isset($filters['page']) ? max(1, (int)$filters['page']) : 1;
        $limit = isset($filters['limit']) ? max(1, min(1000, (int)$filters['limit'])) : 100;
        $offset = ($page - 1) * $limit;
        
        // Compter le total
        $totalResult = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM observability_events WHERE " . implode(' AND ', $where),
            $params
        );
        $total = (int)($totalResult['total'] ?? 0);
        
        // Récupérer les événements
        $events = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE " . implode(' AND ', $where) . "
             ORDER BY timestamp DESC, id DESC
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );
        
        // Décoder les données JSON
        foreach ($events as &$event) {
            $event['data'] = json_decode($event['data'], true) ?? [];
        }
        
        return [
            'events' => $events,
            'total' => $total,
            'page' => $page,
            'limit' => $limit,
            'pages' => (int)ceil($total / $limit)
        ];
    }
    
    /**
     * Récupère les statistiques d'observabilité
     */
    public function getStats(array $filters = []) {
        $where = ["1=1"];
        $params = [];
        
        if (!empty($filters['date_from'])) {
            $where[] = "timestamp >= ?";
            $params[] = $filters['date_from'];
        }
        
        if (!empty($filters['date_to'])) {
            $where[] = "timestamp <= ?";
            $params[] = $filters['date_to'];
        }
        
        $whereClause = implode(' AND ', $where);
        
        // Stats par type d'événement
        $byType = $this->db->fetchAll(
            "SELECT event_type, COUNT(*) as count 
             FROM observability_events 
             WHERE $whereClause
             GROUP BY event_type 
             ORDER BY count DESC",
            $params
        );
        
        // Erreurs récentes
        $recentErrors = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE $whereClause 
             AND event_type IN ('error_frontend', 'error_backend', 'error_boundary', 'error_network')
             ORDER BY timestamp DESC 
             LIMIT 50",
            $params
        );
        
        foreach ($recentErrors as &$error) {
            $error['data'] = json_decode($error['data'], true) ?? [];
        }
        
        // Anomalies récentes
        $recentAnomalies = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE $whereClause 
             AND event_type LIKE 'anomaly_%'
             ORDER BY timestamp DESC 
             LIMIT 50",
            $params
        );
        
        foreach ($recentAnomalies as &$anomaly) {
            $anomaly['data'] = json_decode($anomaly['data'], true) ?? [];
        }
        
        // Tentatives suspectes
        $suspiciousAttempts = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE $whereClause 
             AND event_type IN ('suspicious_attempt', 'brute_force', 'rate_limit_hit', 'unauthorized_access')
             ORDER BY timestamp DESC 
             LIMIT 50",
            $params
        );
        
        foreach ($suspiciousAttempts as &$attempt) {
            $attempt['data'] = json_decode($attempt['data'], true) ?? [];
        }
        
        // Latences moyennes par type
        $latencies = $this->db->fetchAll(
            "SELECT 
                JSON_EXTRACT(data, '$.type') as latency_type,
                AVG(CAST(JSON_EXTRACT(data, '$.duration') AS DECIMAL(10,2))) as avg_duration,
                MAX(CAST(JSON_EXTRACT(data, '$.duration') AS DECIMAL(10,2))) as max_duration,
                COUNT(*) as count
             FROM observability_events 
             WHERE $whereClause 
             AND event_type = 'latency_api'
             GROUP BY latency_type
             ORDER BY avg_duration DESC",
            $params
        );
        
        return [
            'by_type' => $byType,
            'recent_errors' => $recentErrors,
            'recent_anomalies' => $recentAnomalies,
            'suspicious_attempts' => $suspiciousAttempts,
            'latencies' => $latencies,
        ];
    }
    
    /**
     * Récupère les activités suspectes récentes
     */
    public function getRecentSuspiciousActivities(array $filters = []) {
        $minutes = isset($filters['minutes']) ? (int)$filters['minutes'] : 5;
        $limit = isset($filters['limit']) ? (int)$filters['limit'] : 10;
        
        $since = date('Y-m-d H:i:s', strtotime("-{$minutes} minutes"));
        
        $activities = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE event_type IN ('suspicious_activity', 'suspicious_attempt', 'brute_force', 'rate_limit_hit', 'unauthorized_access')
             AND timestamp >= ?
             ORDER BY timestamp DESC 
             LIMIT ?",
            [$since, $limit]
        );
        
        foreach ($activities as &$activity) {
            $activity['metadata'] = json_decode($activity['data'], true) ?? [];
        }
        
        return $activities;
    }
    
    /**
     * Récupère les latences moyennes
     */
    public function getAverageLatencies(array $filters = []) {
        $minutes = isset($filters['minutes']) ? (int)$filters['minutes'] : 5;
        $since = date('Y-m-d H:i:s', strtotime("-{$minutes} minutes"));
        
        $latencies = $this->db->fetchAll(
            "SELECT 
                path,
                AVG(CAST(JSON_EXTRACT(data, '$.duration') AS DECIMAL(10,2))) as avg_latency,
                MAX(CAST(JSON_EXTRACT(data, '$.duration') AS DECIMAL(10,2))) as max_latency,
                MIN(CAST(JSON_EXTRACT(data, '$.duration') AS DECIMAL(10,2))) as min_latency,
                COUNT(*) as count
             FROM observability_events 
             WHERE event_type = 'latency_api'
             AND timestamp >= ?
             AND path IS NOT NULL
             GROUP BY path
             ORDER BY avg_latency DESC",
            [$since]
        );
        
        return $latencies;
    }
    
    /**
     * Récupère les erreurs récentes
     */
    public function getRecentErrors(array $filters = []) {
        $minutes = isset($filters['minutes']) ? (int)$filters['minutes'] : 5;
        $limit = isset($filters['limit']) ? (int)$filters['limit'] : 20;
        
        $since = date('Y-m-d H:i:s', strtotime("-{$minutes} minutes"));
        
        $errors = $this->db->fetchAll(
            "SELECT * FROM observability_events 
             WHERE event_type IN ('error', 'error_frontend', 'error_backend', 'error_boundary', 'error_boundary_local', 'api_error')
             AND timestamp >= ?
             ORDER BY timestamp DESC 
             LIMIT ?",
            [$since, $limit]
        );
        
        foreach ($errors as &$error) {
            $error['metadata'] = json_decode($error['data'], true) ?? [];
        }
        
        return $errors;
    }
}

