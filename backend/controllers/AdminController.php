<?php

class AdminController {
    private $db;
    private $auditService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Obtenir les logs d'audit
     * GET /api/admin/audit-logs
     */
    public function getAuditLogs($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $user = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );
        if (!$user || $user['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        $filters = [
            'user_id' => !empty($_GET['user_id']) ? $_GET['user_id'] : null,
            'action' => !empty($_GET['action']) ? $_GET['action'] : null,
            'date_from' => !empty($_GET['date_from']) ? $_GET['date_from'] : null,
            'date_to' => !empty($_GET['date_to']) ? $_GET['date_to'] : null,
            'page' => isset($_GET['page']) ? (int)$_GET['page'] : 1,
            'limit' => isset($_GET['limit']) ? (int)$_GET['limit'] : 50
        ];

        // Nettoyer les filtres null
        $filters = array_filter($filters, function($value) {
            return $value !== null;
        });

        $result = $this->auditService->getLogs($filters);

        Response::paginated($result['logs'], $result['page'], $result['limit'], $result['total']);
    }

    /**
     * Met à jour le statut d'un utilisateur (admin only)
     * PUT /api/admin/users/{id}/status
     * Body JSON : { "is_active": bool, "is_verified": bool, "is_banned": bool, "ban_reason": string }
     */
    public function updateUserStatus($params = []) {
        $adminId = $GLOBALS['current_user_id'] ?? null;
        if (!$adminId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $admin = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$adminId]
        );
        if (!$admin || $admin['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        $userId = $params['id'] ?? null;
        if (!$userId) {
            Response::error('User ID is required', 400);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $data = Validator::sanitizeInput($data);

        $updateFields = [];
        $updateValues = [];

        if (isset($data['is_active'])) {
            $updateFields[] = "is_active = ?";
            $updateValues[] = $data['is_active'] ? 1 : 0;
        }
        if (isset($data['is_verified'])) {
            $updateFields[] = "is_verified = ?";
            $updateValues[] = $data['is_verified'] ? 1 : 0;
        }
        if (isset($data['is_banned'])) {
            $updateFields[] = "is_banned = ?";
            $updateValues[] = $data['is_banned'] ? 1 : 0;
            
            // Si on bannit, définir la raison (ou la vider si on débannit)
            if ($data['is_banned']) {
                $banReason = !empty($data['ban_reason']) ? $data['ban_reason'] : 'Compte banni par un administrateur.';
                $updateFields[] = "ban_reason = ?";
                $updateValues[] = $banReason;
            } else {
                // Si on débannit, vider la raison
                $updateFields[] = "ban_reason = NULL";
            }
        } elseif (isset($data['ban_reason']) && !isset($data['is_banned'])) {
            // Si seulement la raison est fournie, mettre à jour uniquement si l'utilisateur est déjà banni
            $user = $this->db->fetchOne("SELECT is_banned FROM users WHERE id = ?", [$userId]);
            if ($user && $user['is_banned'] == 1) {
                $updateFields[] = "ban_reason = ?";
                $updateValues[] = $data['ban_reason'];
            }
        }

        if (empty($updateFields)) {
            Response::error('No fields to update', 400);
        }

        $updateValues[] = $userId;
        $sql = "UPDATE users SET " . implode(', ', $updateFields) . " WHERE id = ?";
        $this->db->query($sql, $updateValues);

        $updated = $this->db->fetchOne(
            "SELECT id, email, first_name, last_name, is_active, is_verified, is_banned, ban_reason 
             FROM users WHERE id = ?",
            [$userId]
        );

        $this->auditService->log('admin_update_user_status', [
            'target_user_id' => $userId,
            'changes' => $data,
        ], $adminId);

        Response::success($updated, 'User status updated');
    }

    /**
     * Met à jour le statut d'un animal (admin only)
     * PUT /api/admin/pets/{id}/status
     * Body JSON : { "is_active": bool }
     */
    public function updatePetStatus($params = []) {
        $adminId = $GLOBALS['current_user_id'] ?? null;
        if (!$adminId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $admin = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$adminId]
        );
        if (!$admin || $admin['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        $petId = $params['id'] ?? null;
        if (!$petId) {
            Response::error('Pet ID is required', 400);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $data = Validator::sanitizeInput($data);

        if (!isset($data['is_active'])) {
            Response::error('is_active field is required', 400);
        }

        $this->db->query(
            "UPDATE pets SET is_active = ? WHERE id = ?",
            [$data['is_active'] ? 1 : 0, $petId]
        );

        $updated = $this->db->fetchOne(
            "SELECT id, user_id, name, is_active FROM pets WHERE id = ?",
            [$petId]
        );

        $this->auditService->log('admin_update_pet_status', [
            'pet_id' => $petId,
            'changes' => $data,
        ], $adminId);

        Response::success($updated, 'Pet status updated');
    }

    /**
     * Réinitialise tous les likes de tous les utilisateurs (admin only)
     * DELETE /api/admin/matching/reset-all-likes
     * ATTENTION : Cette action supprime définitivement tous les likes de tous les utilisateurs
     */
    public function resetAllLikes() {
        $adminId = $GLOBALS['current_user_id'] ?? null;
        if (!$adminId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $admin = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$adminId]
        );
        if (!$admin || $admin['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        try {
            // Compter les likes avant suppression
            $totalLikes = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM likes WHERE is_liked = 1"
            )['total'];

            // Supprimer tous les likes (is_liked = 1) de tous les utilisateurs
            $this->db->query("DELETE FROM likes WHERE is_liked = 1");

            // Invalider tous les caches de matching
            require_once __DIR__ . '/../core/Cache.php';
            Cache::clearPattern("potential_matches_*");

            // Logger l'action
            $this->auditService->log('admin_reset_all_likes', [
                'likes_deleted' => (int)$totalLikes,
            ], $adminId);

            Logger::info('Admin reset all likes', [
                'admin_id' => $adminId,
                'likes_deleted' => (int)$totalLikes
            ]);

            Response::success([
                'message' => 'Tous les likes ont été réinitialisés avec succès',
                'likes_deleted' => (int)$totalLikes,
                'timestamp' => date('Y-m-d H:i:s')
            ]);
        } catch (Exception $e) {
            Logger::error('AdminController::resetAllLikes - Exception', [
                'error' => $e->getMessage(),
                'admin_id' => $adminId
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Obtient les statistiques globales de matching (admin only)
     * GET /api/admin/matching/stats
     */
    public function getMatchingStats() {
        $adminId = $GLOBALS['current_user_id'] ?? null;
        if (!$adminId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $admin = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$adminId]
        );
        if (!$admin || $admin['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        try {
            // Statistiques générales
            $totalLikes = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM likes WHERE is_liked = 1"
            )['total'];

            $totalPasses = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM likes WHERE is_liked = 0"
            )['total'];

            $totalMatches = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM matches WHERE is_active = 1"
            )['total'];

            $totalActivePets = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM pets WHERE is_active = 1 AND COALESCE(is_matching_active, 0) = 1"
            )['total'];

            $totalPets = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM pets WHERE is_active = 1"
            )['total'];

            Response::success([
                'likes' => (int)$totalLikes,
                'passes' => (int)$totalPasses,
                'matches' => (int)$totalMatches,
                'active_pets_matching' => (int)$totalActivePets,
                'total_active_pets' => (int)$totalPets,
                'timestamp' => date('Y-m-d H:i:s')
            ]);
        } catch (Exception $e) {
            Logger::error('AdminController::getMatchingStats - Exception', [
                'error' => $e->getMessage(),
                'admin_id' => $adminId
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Obtient les logs de l'application (admin only)
     * GET /api/admin/logs
     * Query params: date (YYYY-MM-DD), level (INFO|WARNING|ERROR|DEBUG), limit (default: 1000)
     */
    public function getLogs($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier que l'utilisateur est admin
        $user = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );
        if (!$user || $user['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }

        $logDir = __DIR__ . '/../logs';
        if (!is_dir($logDir)) {
            Response::success([
                'logs' => [],
                'available_dates' => [],
                'message' => 'No logs directory found'
            ]);
        }

        // Récupérer les paramètres
        $date = $_GET['date'] ?? date('Y-m-d');
        $level = $_GET['level'] ?? null;
        $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 1000;
        $search = $_GET['search'] ?? null;

        // Valider la date
        if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            Response::error('Invalid date format. Use YYYY-MM-DD', 400);
        }

        $logFile = $logDir . '/' . $date . '.log';
        
        $logs = [];
        $availableDates = [];

        // Lister les dates disponibles
        $files = glob($logDir . '/*.log');
        foreach ($files as $file) {
            $filename = basename($file, '.log');
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $filename)) {
                $availableDates[] = $filename;
            }
        }
        rsort($availableDates); // Plus récent en premier

        // Lire le fichier de log
        if (file_exists($logFile) && is_readable($logFile)) {
            $content = file_get_contents($logFile);
            $lines = explode("\n", $content);
            
            // Parser les lignes de log
            foreach ($lines as $line) {
                if (empty(trim($line))) continue;

                // Format: [YYYY-MM-DD HH:MM:SS] [LEVEL] message {context}
                if (preg_match('/^\[([^\]]+)\] \[([^\]]+)\]\s+(.+?)(?:\s+(\{.*\}))?$/', $line, $matches)) {
                    $timestamp = $matches[1];
                    $logLevel = $matches[2];
                    $message = $matches[3];
                    $contextStr = isset($matches[4]) ? $matches[4] : null;

                    // Filtrer par niveau si demandé
                    if ($level && $logLevel !== $level) {
                        continue;
                    }

                    // Filtrer par recherche si demandé
                    if ($search && stripos($line, $search) === false) {
                        continue;
                    }

                    // Parser le contexte JSON si présent
                    $context = null;
                    if ($contextStr) {
                        $context = json_decode($contextStr, true);
                    }

                    $logs[] = [
                        'timestamp' => $timestamp,
                        'level' => $logLevel,
                        'message' => $message,
                        'context' => $context,
                        'raw' => $line
                    ];

                    // Limiter le nombre de logs
                    if (count($logs) >= $limit) {
                        break;
                    }
                } else {
                    // Ligne non parsée, l'ajouter quand même
                    if (!$search || stripos($line, $search) !== false) {
                        $logs[] = [
                            'timestamp' => date('Y-m-d H:i:s'),
                            'level' => 'UNKNOWN',
                            'message' => $line,
                            'context' => null,
                            'raw' => $line
                        ];
                    }
                }
            }

            // Inverser pour avoir les plus récents en premier
            $logs = array_reverse($logs);
        }

        Response::success([
            'logs' => $logs,
            'date' => $date,
            'total' => count($logs),
            'available_dates' => $availableDates,
            'file_exists' => file_exists($logFile)
        ]);
    }
}

