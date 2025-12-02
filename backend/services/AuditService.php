<?php

class AuditService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Enregistrer une action dans les logs d'audit
     */
    public function log($action, $payload = null, $userId = null) {
        $ip = $_SERVER['REMOTE_ADDR'] ?? null;
        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? null;
        
        // Si userId n'est pas fourni, essayer de le récupérer depuis le contexte global
        if ($userId === null && isset($GLOBALS['current_user_id'])) {
            $userId = $GLOBALS['current_user_id'];
        }

        try {
            $this->db->query(
                "INSERT INTO audit_logs (user_id, action, payload, ip, user_agent) 
                 VALUES (?, ?, ?, ?, ?)",
                [
                    $userId,
                    $action,
                    $payload ? json_encode($payload) : null,
                    $ip,
                    $userAgent
                ]
            );

            Logger::info("Audit log created", [
                'action' => $action,
                'user_id' => $userId,
                'ip' => $ip
            ]);
        } catch (Exception $e) {
            Logger::error("Failed to create audit log", [
                'action' => $action,
                'error' => $e->getMessage()
            ]);
        }
    }

    /**
     * Récupérer les logs d'audit avec filtres
     */
    public function getLogs($filters = []) {
        $where = "1=1";
        $params = [];

        if (isset($filters['user_id'])) {
            $where .= " AND user_id = ?";
            $params[] = $filters['user_id'];
        }

        if (isset($filters['action'])) {
            $where .= " AND action = ?";
            $params[] = $filters['action'];
        }

        if (isset($filters['date_from'])) {
            $where .= " AND created_at >= ?";
            $params[] = $filters['date_from'];
        }

        if (isset($filters['date_to'])) {
            $where .= " AND created_at <= ?";
            $params[] = $filters['date_to'];
        }

        $page = $filters['page'] ?? 1;
        $limit = $filters['limit'] ?? 50;
        $offset = ($page - 1) * $limit;

        $logs = $this->db->fetchAll(
            "SELECT al.*, u.email, u.first_name, u.last_name 
             FROM audit_logs al
             LEFT JOIN users u ON al.user_id = u.id
             WHERE $where 
             ORDER BY al.created_at DESC 
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        // Décoder les payloads JSON
        foreach ($logs as &$log) {
            if ($log['payload']) {
                $log['payload'] = json_decode($log['payload'], true);
            }
        }

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM audit_logs WHERE $where",
            $params
        )['total'];

        return [
            'logs' => $logs,
            'total' => $total,
            'page' => $page,
            'limit' => $limit
        ];
    }
}

