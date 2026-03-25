<?php

require_once __DIR__ . '/../services/PaymentMonitoringService.php';
require_once __DIR__ . '/../services/AuditService.php';
require_once __DIR__ . '/../services/MatchingService.php';
require_once __DIR__ . '/../services/SubscriptionService.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../core/CacheService.php';

/**
 * Controller pour les métriques admin (monitoring)
 * Accès réservé aux administrateurs
 */
class AdminController {
    /**
     * Logs d'audit (actions importantes dans l'app)
     * Utilisé par l'onglet "Logs d'audit" de l'admin.
     */
    public function getAuditLogs() {
        $this->checkAdmin();

        $data = $_GET;
        $filters = [];

        if (!empty($data['user_id'])) {
            $filters['user_id'] = (int)$data['user_id'];
        }
        if (!empty($data['action'])) {
            // Le frontend envoie actuellement un filtre "action" textuel
            $filters['action'] = $data['action'];
        }
        if (!empty($data['date_from'])) {
            $filters['date_from'] = $data['date_from'];
        }
        if (!empty($data['date_to'])) {
            $filters['date_to'] = $data['date_to'];
        }

        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, (int)$data['limit']) : 50;
        $filters['page'] = $page;
        $filters['limit'] = $limit;

        $auditService = new AuditService();
        $result = $auditService->getLogs($filters);

        // Utiliser la même convention que ReportController::getAll :
        // data = liste, pagination = { total, page, limit, pages }
        $logs = $result['logs'] ?? [];
        $total = $result['total'] ?? 0;
        $effectivePage = $result['page'] ?? $page;
        $effectiveLimit = $result['limit'] ?? $limit;

        Response::paginated($logs, $effectivePage, $effectiveLimit, $total);
    }

    /**
     * Liste des likes (qui a liké qui, quand) — admin
     */
    public function getLikes() {
        $this->checkAdmin();

        $data = $_GET;
        $user_id = !empty($data['user_id']) ? (int)$data['user_id'] : null;
        $date_from = !empty($data['date_from']) ? $data['date_from'] : null;
        $date_to = !empty($data['date_to']) ? $data['date_to'] : null;
        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, min(100, (int)$data['limit'])) : 50;
        $offset = ($page - 1) * $limit;

        $db = Database::getInstance();
        $where = '1=1';
        $params = [];

        if ($user_id) {
            $where .= ' AND (l.from_user_id = ? OR l.to_user_id = ?)';
            $params[] = $user_id;
            $params[] = $user_id;
        }
        if ($date_from) {
            $where .= ' AND l.created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND l.created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }

        $total = $db->fetchOne(
            "SELECT COUNT(*) as total FROM likes l WHERE $where",
            $params
        )['total'];

        $rows = $db->fetchAll(
            "SELECT l.id, l.from_pet_id, l.to_pet_id, l.from_user_id, l.to_user_id, l.is_liked, l.created_at,
                    fu.email AS from_email, fu.first_name AS from_first_name,
                    tu.email AS to_email, tu.first_name AS to_first_name,
                    fp.name AS from_pet_name, tp.name AS to_pet_name
             FROM likes l
             LEFT JOIN users fu ON l.from_user_id = fu.id
             LEFT JOIN users tu ON l.to_user_id = tu.id
             LEFT JOIN pets fp ON l.from_pet_id = fp.id
             LEFT JOIN pets tp ON l.to_pet_id = tp.id
             WHERE $where
             ORDER BY l.created_at DESC
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        Response::paginated($rows, $page, $limit, $total);
    }

    /**
     * Timeline d'activité d'un utilisateur (audit_logs pour ce user_id) — admin
     */
    public function getUserActivity($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $data = $_GET;
        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, (int)$data['limit']) : 50;
        $offset = ($page - 1) * $limit;

        $auditService = new AuditService();
        $result = $auditService->getLogs([
            'user_id' => $userId,
            'page' => $page,
            'limit' => $limit,
        ]);

        $logs = $result['logs'] ?? [];
        $total = $result['total'] ?? 0;
        Response::paginated($logs, $page, $limit, $total);
    }

    /**
     * Liste des utilisateurs (admin) avec agrégats
     */
    public function getUsers() {
        $this->checkAdmin();

        $data = $_GET;
        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, min(100, (int)$data['limit'])) : 20;
        $search = isset($data['search']) ? trim($data['search']) : '';
        $is_active = isset($data['is_active']) ? $data['is_active'] : null;
        $date_from = !empty($data['date_from']) ? $data['date_from'] : null;
        $date_to = !empty($data['date_to']) ? $data['date_to'] : null;
        $sort = isset($data['sort']) ? $data['sort'] : 'created_at';
        $order = (isset($data['order']) && strtoupper($data['order']) === 'ASC') ? 'ASC' : 'DESC';

        $db = Database::getInstance();
        $where = '1=1';
        $params = [];

        if ($search !== '') {
            $where .= ' AND (u.email LIKE ? OR u.first_name LIKE ? OR u.last_name LIKE ?)';
            $term = '%' . $search . '%';
            $params[] = $term;
            $params[] = $term;
            $params[] = $term;
        }
        if ($is_active !== null && $is_active !== '') {
            $where .= ' AND u.is_active = ?';
            $params[] = $is_active ? 1 : 0;
        }
        if ($date_from) {
            $where .= ' AND u.created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND u.created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }

        $allowedSort = ['created_at', 'email', 'last_activity_at'];
        $sortCol = in_array($sort, $allowedSort) ? $sort : 'created_at';

        $total = $db->fetchOne(
            "SELECT COUNT(*) as total FROM users u WHERE $where",
            $params
        )['total'];

        $offset = ($page - 1) * $limit;
        $rows = $db->fetchAll(
            "SELECT u.id, u.email, u.first_name, u.last_name, u.role, u.is_active, u.is_verified, u.created_at, u.last_activity_at,
                    (SELECT COUNT(*) FROM pets p WHERE p.user_id = u.id AND p.is_active = 1) AS nb_pets,
                    (SELECT COUNT(*) FROM likes l WHERE l.from_user_id = u.id AND l.is_liked = 1) AS nb_likes_sent,
                    (SELECT COUNT(*) FROM matches m WHERE (m.user1_id = u.id OR m.user2_id = u.id) AND COALESCE(m.is_active, 1) = 1) AS nb_matches
             FROM users u
             WHERE $where
             ORDER BY u.{$sortCol} {$order}
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        Response::paginated($rows, $page, $limit, $total);
    }

    /**
     * Liste des animaux (pets) avec propriétaire — admin
     */
    public function getPets() {
        $this->checkAdmin();

        $data = $_GET;
        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, min(100, (int)$data['limit'])) : 20;
        $user_id = !empty($data['user_id']) ? (int)$data['user_id'] : null;
        $type = !empty($data['type']) ? $data['type'] : null;
        $is_active = isset($data['is_active']) ? $data['is_active'] : null;
        $is_matching_active = isset($data['is_matching_active']) ? $data['is_matching_active'] : null;
        $search = isset($data['search']) ? trim($data['search']) : '';
        $date_from = !empty($data['date_from']) ? $data['date_from'] : null;
        $date_to = !empty($data['date_to']) ? $data['date_to'] : null;
        $sort = isset($data['sort']) ? $data['sort'] : 'created_at';
        $order = (isset($data['order']) && strtoupper($data['order']) === 'ASC') ? 'ASC' : 'DESC';

        $db = Database::getInstance();
        $where = '1=1';
        $params = [];

        if ($user_id) {
            $where .= ' AND p.user_id = ?';
            $params[] = $user_id;
        }
        if ($type) {
            $where .= ' AND p.type = ?';
            $params[] = $type;
        }
        if ($is_active !== null && $is_active !== '') {
            $where .= ' AND p.is_active = ?';
            $params[] = $is_active ? 1 : 0;
        }
        if ($is_matching_active !== null && $is_matching_active !== '') {
            $where .= ' AND COALESCE(p.is_matching_active, 0) = ?';
            $params[] = $is_matching_active ? 1 : 0;
        }
        if ($search !== '') {
            $where .= ' AND p.name LIKE ?';
            $params[] = '%' . $search . '%';
        }
        if ($date_from) {
            $where .= ' AND p.created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND p.created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }

        $allowedSort = ['created_at', 'name', 'user_id'];
        $sortCol = in_array($sort, $allowedSort) ? $sort : 'created_at';

        $total = $db->fetchOne(
            "SELECT COUNT(*) as total FROM pets p WHERE $where",
            $params
        )['total'];

        $offset = ($page - 1) * $limit;
        $rows = $db->fetchAll(
            "SELECT p.id, p.name, p.type, p.gender, p.breed, p.age, p.user_id, p.is_active, p.is_matching_active, p.created_at,
                    u.email AS owner_email, u.first_name AS owner_first_name, u.last_name AS owner_last_name
             FROM pets p
             LEFT JOIN users u ON p.user_id = u.id
             WHERE $where
             ORDER BY p.{$sortCol} {$order}
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        Response::paginated($rows, $page, $limit, $total);
    }

    /**
     * Fiche utilisateur détaillée — admin
     */
    public function getUserDetail($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $db = Database::getInstance();

        $user = $db->fetchOne(
            "SELECT id, email, first_name, last_name, role, is_active, is_verified, created_at, last_activity_at
             FROM users WHERE id = ?",
            [$userId]
        );
        if (!$user) {
            Response::error('User not found', 404);
        }

        $pets = $db->fetchAll("SELECT id, name, type, gender, breed, age, is_active, is_matching_active, created_at FROM pets WHERE user_id = ? ORDER BY created_at ASC", [$userId]);
        $location = $db->fetchOne("SELECT city, country FROM locations WHERE user_id = ?", [$userId]);
        $subscription = $db->fetchOne("SELECT plan_type, status, started_at, expires_at FROM subscriptions WHERE user_id = ? ORDER BY started_at DESC LIMIT 1", [$userId]);

        $likesSent = $db->fetchAll(
            "SELECT l.id, l.from_pet_id, l.to_pet_id, l.to_user_id, l.is_liked, l.created_at
             FROM likes l WHERE l.from_user_id = ? ORDER BY l.created_at DESC LIMIT 50",
            [$userId]
        );
        $likesReceived = $db->fetchAll(
            "SELECT l.id, l.from_pet_id, l.from_user_id, l.to_pet_id, l.is_liked, l.created_at
             FROM likes l WHERE l.to_user_id = ? AND l.is_liked = 1 ORDER BY l.created_at DESC LIMIT 50",
            [$userId]
        );

        $matches = $db->fetchAll(
            "SELECT m.id, m.user1_id, m.user2_id, m.pet1_id, m.pet2_id, m.match_date, m.is_active
             FROM matches m WHERE m.user1_id = ? OR m.user2_id = ?
             ORDER BY m.match_date DESC LIMIT 50",
            [$userId, $userId]
        );

        $activities = $db->fetchAll(
            "(SELECT a.id, a.title, a.activity_type, a.activity_date, a.user_id as creator_id, a.created_at
              FROM activities a WHERE a.user_id = ?)
             UNION ALL
             (SELECT a.id, a.title, a.activity_type, a.activity_date, a.user_id as creator_id, ap.joined_at as created_at
              FROM activity_participants ap JOIN activities a ON ap.activity_id = a.id
              WHERE ap.user_id = ? AND ap.status = 'accepted')
             ORDER BY created_at DESC LIMIT 30",
            [$userId, $userId]
        );

        $auditService = new AuditService();
        $auditResult = $auditService->getLogs(['user_id' => $userId, 'page' => 1, 'limit' => 50]);
        $timeline = $auditResult['logs'] ?? [];

        Response::success([
            'user' => $user,
            'pets' => $pets,
            'location' => $location,
            'subscription' => $subscription,
            'likes_sent' => $likesSent,
            'likes_received' => $likesReceived,
            'matches' => $matches,
            'activities' => $activities,
            'timeline' => $timeline,
        ]);
    }

    /**
     * Mise à jour du statut d'un utilisateur (actif / vérifié)
     * Utilisé par la page admin sur les signalements.
     */
    public function updateUserStatus($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');

        $db = Database::getInstance();
        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $fields = [];
        $values = [];

        if (array_key_exists('is_active', $data)) {
            $fields[] = 'is_active = ?';
            $values[] = $data['is_active'] ? 1 : 0;
        }
        if (array_key_exists('is_verified', $data)) {
            $fields[] = 'is_verified = ?';
            $values[] = $data['is_verified'] ? 1 : 0;
        }

        if (empty($fields)) {
            Response::error('No fields to update', 400);
        }

        $values[] = $userId;

        try {
            $db->query(
                "UPDATE users SET " . implode(', ', $fields) . " WHERE id = ?",
                $values
            );

            Response::success(['id' => $userId], 'User status updated');
        } catch (Exception $e) {
            Logger::error('AdminController::updateUserStatus - Error', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour de l\'utilisateur', 500);
        }
    }

    /**
     * Mise à jour du statut d'un animal (actif / inactif)
     * Utilisé par la page admin sur les signalements.
     */
    public function updatePetStatus($params) {
        $this->checkAdmin();

        $petId = ControllerHelper::validateId($params['id'] ?? null, 'pet_id');

        $db = Database::getInstance();
        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        if (!array_key_exists('is_active', $data)) {
            Response::error('is_active is required', 400);
        }

        try {
            $db->query(
                "UPDATE pets SET is_active = ? WHERE id = ?",
                [$data['is_active'] ? 1 : 0, $petId]
            );

            Response::success(['id' => $petId], 'Pet status updated');
        } catch (Exception $e) {
            Logger::error('AdminController::updatePetStatus - Error', [
                'pet_id' => $petId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour de l\'animal', 500);
        }
    }

    /**
     * Statistiques de matching (utilisées en monitoring admin ou debug)
     * Implémentation simple : délègue à MatchingService.
     */
    public function getMatchingStats() {
        $this->checkAdmin();

        $service = new MatchingService();
        $stats = $service->getAdminStats();
        Response::success($stats);
    }

    /**
     * Reset global des likes (outil de debug/admin)
     * Dans le doute, on le rend très explicite mais conservateur.
     */
    public function resetAllLikes() {
        $this->checkAdmin();

        $db = Database::getInstance();

        try {
            $db->beginTransaction();

            // Désactiver tous les matches (au lieu de supprimer)
            $db->query("UPDATE matches SET is_active = 0");
            // Optionnel : vider les likes (fonctionnement précédent)
            $db->query("DELETE FROM likes");

            $db->commit();

            Response::success(['reset' => true], 'Tous les likes et matchs ont été réinitialisés');
        } catch (Exception $e) {
            $db->rollBack();
            Logger::error('AdminController::resetAllLikes - Error', [
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la réinitialisation des likes', 500);
        }
    }

    /**
     * Lecture des fichiers de logs applicatifs (/backend/logs)
     * Utilisé par l’onglet "Logs" du dashboard admin.
     */
    public function getLogs() {
        $this->checkAdmin();

        $data = $_GET;
        $date = $data['date'] ?? date('Y-m-d');
        $levelFilter = $data['level'] ?? '';
        $search = $data['search'] ?? '';
        $limit = isset($data['limit']) ? (int)$data['limit'] : 1000;

        $logDir = __DIR__ . '/../logs';
        if (!is_dir($logDir)) {
            $responseData = [
                'logs' => [],
                'available_dates' => [],
                'file_exists' => false,
            ];
            Response::success($responseData);
        }

        // Lister toutes les dates disponibles à partir des fichiers *.log
        $files = glob($logDir . '/*.log');
        $availableDates = [];
        foreach ($files as $file) {
            $basename = basename($file, '.log');
            // Vérifier que c'est bien une date
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $basename)) {
                $availableDates[] = $basename;
            }
        }
        sort($availableDates);

        $logFile = $logDir . '/' . $date . '.log';
        $fileExists = file_exists($logFile);
        $logs = [];

        if ($fileExists && is_readable($logFile)) {
            $handle = fopen($logFile, 'r');
            if ($handle) {
                while (!feof($handle) && count($logs) < $limit) {
                    $line = fgets($handle);
                    if ($line === false || trim($line) === '') {
                        continue;
                    }

                    // Format attendu : [YYYY-MM-DD HH:MM:SS] [LEVEL] message {json}
                    if (!preg_match('/^\[(.*?)\]\s+\[(.*?)\]\s+(.*)$/', $line, $matches)) {
                        continue;
                    }

                    $timestamp = $matches[1];
                    $level = strtoupper(trim($matches[2]));
                    $rest = trim($matches[3]);

                    // Optionnel : extraire un éventuel JSON de contexte à la fin
                    $context = null;
                    $message = $rest;
                    if (substr($rest, -1) === '}' && ($pos = strpos($rest, '{')) !== false) {
                        $messagePart = substr($rest, 0, $pos);
                        $jsonPart = substr($rest, $pos);
                        $decoded = json_decode($jsonPart, true);
                        if (json_last_error() === JSON_ERROR_NONE) {
                            $message = trim($messagePart);
                            $context = $decoded;
                        }
                    }

                    if ($levelFilter && $level !== strtoupper($levelFilter)) {
                        continue;
                    }
                    if ($search && stripos($message, $search) === false) {
                        continue;
                    }

                    $logs[] = [
                        'timestamp' => $timestamp,
                        'level' => $level,
                        'message' => $message,
                        'context' => $context,
                    ];
                }
                fclose($handle);
            }
        }

        $responseData = [
            'logs' => $logs,
            'available_dates' => $availableDates,
            'file_exists' => $fileExists,
        ];

        Response::success($responseData);
    }

    /**
     * Obtenir les métriques de conversion
     */
    public function getConversionMetrics() {
        $this->checkAdmin();
        
        $data = $_GET;
        $startDate = $data['start_date'] ?? null;
        $endDate = $data['end_date'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $metrics = $monitoring->getConversionMetrics($startDate, $endDate);
        
        Response::success($metrics);
    }
    
    /**
     * Obtenir les statistiques d'annulations
     */
    public function getCancellationStats() {
        $this->checkAdmin();
        
        $data = $_GET;
        $startDate = $data['start_date'] ?? null;
        $endDate = $data['end_date'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $stats = $monitoring->getCancellationStats($startDate, $endDate);
        
        Response::success($stats);
    }
    
    /**
     * Obtenir les erreurs de paiement
     */
    public function getPaymentErrors() {
        $this->checkAdmin();
        
        $data = $_GET;
        $limit = isset($data['limit']) ? (int)$data['limit'] : 50;
        $errorType = $data['error_type'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $errors = $monitoring->getPaymentErrors($limit, $errorType);
        
        Response::success($errors);
    }
    
    /**
     * Obtenir les statistiques d'erreurs de paiement
     */
    public function getPaymentErrorStats() {
        $this->checkAdmin();
        
        $data = $_GET;
        $days = isset($data['days']) ? (int)$data['days'] : 7;
        
        $monitoring = new PaymentMonitoringService();
        $stats = $monitoring->getPaymentErrorStats($days);
        
        Response::success($stats);
    }
    
    /**
     * Mise à jour du plan d'abonnement d'un utilisateur (Premium / Free / Breeder)
     */
    public function updateUserSubscription($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;

        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data) || empty($data['plan_type'])) {
            Response::error('plan_type is required (free, premium, breeder)', 400);
        }

        $planType = $data['plan_type'];
        if (!in_array($planType, ['free', 'premium', 'breeder'], true)) {
            Response::error('plan_type must be free, premium or breeder', 400);
        }

        $status = isset($data['status']) ? $data['status'] : 'active';
        $expiresAt = isset($data['expires_at']) ? $data['expires_at'] : null;

        $db = Database::getInstance();

        $existing = $db->fetchOne(
            "SELECT id FROM subscriptions 
             WHERE user_id = ? AND status IN ('active', 'trial') 
             AND (expires_at IS NULL OR expires_at > NOW())
             ORDER BY started_at DESC LIMIT 1",
            [$userId]
        );

        try {
            if ($existing) {
                $db->query(
                    "UPDATE subscriptions SET plan_type = ?, status = ?, expires_at = ? WHERE id = ?",
                    [$planType, $status, $expiresAt ?: null, $existing['id']]
                );
            } else {
                $db->query(
                    "INSERT INTO subscriptions (user_id, plan_type, status, started_at, expires_at)
                     VALUES (?, ?, ?, NOW(), ?)",
                    [$userId, $planType, $status, $expiresAt ?: null]
                );
            }

            CacheService::delete("subscription:active:{$userId}");
            CacheService::delete("subscription:limits:{$userId}");

            $auditService = new AuditService();
            $auditService->log('admin_subscription_updated', [
                'user_id' => $userId,
                'plan_type' => $planType,
                'admin_user_id' => $adminId,
            ], $adminId);

            Response::success(['user_id' => $userId, 'plan_type' => $planType], 'Subscription updated');
        } catch (Exception $e) {
            Logger::error('AdminController::updateUserSubscription - Error', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour de l\'abonnement', 500);
        }
    }

    /**
     * Récupérer l'abonnement actuel d'un utilisateur (pour l'admin)
     */
    public function getUserSubscription($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $db = Database::getInstance();

        $subscription = $db->fetchOne(
            "SELECT user_id, plan_type, status, started_at, expires_at 
             FROM subscriptions 
             WHERE user_id = ? 
             ORDER BY started_at DESC LIMIT 1",
            [$userId]
        );

        if (!$subscription) {
            Response::success(['user_id' => $userId, 'plan_type' => 'free', 'status' => null, 'started_at' => null, 'expires_at' => null]);
            return;
        }

        Response::success($subscription);
    }

    /**
     * Récupérer les overrides de limites pour un utilisateur (admin)
     */
    public function getUserLimitOverrides($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $db = Database::getInstance();

        try {
            $rows = $db->fetchAll(
                "SELECT limit_key, limit_value FROM admin_limit_overrides WHERE user_id = ?",
                [$userId]
            );
        } catch (Exception $e) {
            $rows = [];
        }

        $overrides = [];
        foreach ($rows as $row) {
            $overrides[] = ['limit_key' => $row['limit_key'], 'limit_value' => $row['limit_value']];
        }

        Response::success(['user_id' => $userId, 'overrides' => $overrides]);
    }

    /**
     * Mise à jour des overrides de limites pour un utilisateur (admin)
     * Body: { swipes: 20, likes: 15, photos_per_pet: null, ... } — null ou absent = supprimer l'override
     */
    public function updateUserLimitOverrides($params) {
        $this->checkAdmin();

        $userId = ControllerHelper::validateId($params['id'] ?? null, 'user_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;

        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $allowedKeys = [
            'swipes', 'likes', 'photos_per_pet', 'pets_per_account',
            'activities_created_per_month', 'activities_created_per_week', 'rewinds_per_day',
            'search_radius_km', 'can_see_who_liked', 'can_use_advanced_filters', 'can_see_statistics',
        ];

        $db = Database::getInstance();

        try {
            foreach ($allowedKeys as $key) {
                if (!array_key_exists($key, $data)) {
                    continue;
                }
                $value = $data[$key];
                if ($value === null || $value === '') {
                    $db->query("DELETE FROM admin_limit_overrides WHERE user_id = ? AND limit_key = ?", [$userId, $key]);
                } else {
                    $stored = in_array($key, SubscriptionService::BOOLEAN_LIMIT_KEYS, true)
                        ? ($value ? '1' : '0')
                        : (string) (int) $value;
                    $db->query(
                        "INSERT INTO admin_limit_overrides (user_id, limit_key, limit_value) 
                         VALUES (?, ?, ?) 
                         ON DUPLICATE KEY UPDATE limit_value = VALUES(limit_value)",
                        [$userId, $key, $stored]
                    );
                }
            }

            CacheService::delete("subscription:active:{$userId}");
            CacheService::delete("subscription:limits:{$userId}");

            $auditService = new AuditService();
            $auditService->log('admin_limits_updated', [
                'user_id' => $userId,
                'admin_user_id' => $adminId,
            ], $adminId);

            $rows = $db->fetchAll(
                "SELECT limit_key, limit_value FROM admin_limit_overrides WHERE user_id = ?",
                [$userId]
            );
            $overrides = [];
            foreach ($rows as $row) {
                $overrides[] = ['limit_key' => $row['limit_key'], 'limit_value' => $row['limit_value']];
            }

            Response::success(['user_id' => $userId, 'overrides' => $overrides]);
        } catch (Exception $e) {
            Logger::error('AdminController::updateUserLimitOverrides - Error', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour des limites', 500);
        }
    }

    /**
     * Supprimer un like (modération) — admin
     */
    public function deleteLike($params) {
        $this->checkAdmin();

        $likeId = ControllerHelper::validateId($params['id'] ?? null, 'like_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;
        $db = Database::getInstance();

        $like = $db->fetchOne("SELECT id, from_user_id, to_user_id FROM likes WHERE id = ?", [$likeId]);
        if (!$like) {
            Response::error('Like not found', 404);
        }

        $db->query("DELETE FROM likes WHERE id = ?", [$likeId]);

        $auditService = new AuditService();
        $auditService->log('admin_like_deleted', [
            'like_id' => $likeId,
            'target_from_user_id' => $like['from_user_id'],
            'target_to_user_id' => $like['to_user_id'],
            'admin_user_id' => $adminId,
        ], $adminId);

        Response::success(['id' => $likeId], 'Like deleted');
    }

    /**
     * Désactiver un match — admin (PUT body: { is_active: 0 })
     */
    public function updateMatchStatus($params) {
        $this->checkAdmin();

        $matchId = ControllerHelper::validateId($params['id'] ?? null, 'match_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;

        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data) || !array_key_exists('is_active', $data)) {
            Response::error('is_active is required', 400);
        }

        $db = Database::getInstance();
        $match = $db->fetchOne("SELECT id, user1_id, user2_id FROM matches WHERE id = ?", [$matchId]);
        if (!$match) {
            Response::error('Match not found', 404);
        }

        $db->query("UPDATE matches SET is_active = ? WHERE id = ?", [$data['is_active'] ? 1 : 0, $matchId]);

        $auditService = new AuditService();
        $auditService->log('admin_match_deactivated', [
            'match_id' => $matchId,
            'admin_user_id' => $adminId,
        ], $adminId);

        Response::success(['id' => $matchId, 'is_active' => (bool)$data['is_active']], 'Match updated');
    }

    /**
     * Annuler / supprimer une activité — admin
     */
    public function cancelActivity($params) {
        $this->checkAdmin();

        $activityId = ControllerHelper::validateId($params['id'] ?? null, 'activity_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;
        $db = Database::getInstance();

        $activity = $db->fetchOne("SELECT id, user_id, title FROM activities WHERE id = ?", [$activityId]);
        if (!$activity) {
            Response::error('Activity not found', 404);
        }

        $db->query("DELETE FROM activity_participants WHERE activity_id = ?", [$activityId]);
        $db->query("DELETE FROM activities WHERE id = ?", [$activityId]);

        $auditService = new AuditService();
        $auditService->log('admin_activity_cancelled', [
            'activity_id' => $activityId,
            'creator_user_id' => $activity['user_id'],
            'admin_user_id' => $adminId,
        ], $adminId);

        Response::success(['id' => $activityId], 'Activity cancelled');
    }

    /**
     * Liste des conversations (modération) — admin, paginée
     */
    public function getConversations() {
        $this->checkAdmin();

        $page = isset($_GET['page']) ? max(1, (int)$_GET['page']) : 1;
        $limit = isset($_GET['limit']) ? max(1, min(100, (int)$_GET['limit'])) : 20;
        $offset = ($page - 1) * $limit;
        $db = Database::getInstance();

        $total = $db->fetchOne("SELECT COUNT(*) as total FROM conversations c")['total'];
        $rows = $db->fetchAll(
            "SELECT c.id, c.match_id, c.last_message_at,
                    m.user1_id, m.user2_id, m.pet1_id, m.pet2_id
             FROM conversations c
             JOIN matches m ON c.match_id = m.id
             ORDER BY c.last_message_at DESC
             LIMIT ? OFFSET ?",
            [$limit, $offset]
        );

        Response::paginated($rows, $page, $limit, $total);
    }

    /**
     * Messages d'une conversation (lecture seule modération) — admin
     */
    public function getConversationMessages($params) {
        $this->checkAdmin();

        $conversationId = ControllerHelper::validateId($params['id'] ?? null, 'conversation_id');
        $adminId = $GLOBALS['current_user_id'] ?? null;
        $db = Database::getInstance();

        $auditService = new AuditService();
        $auditService->log('admin_conversation_viewed', [
            'conversation_id' => $conversationId,
            'admin_user_id' => $adminId,
        ], $adminId);

        $messages = $db->fetchAll(
            "SELECT m.id, m.conversation_id, m.sender_user_id, m.message_text, m.message_type, m.media_url, m.created_at
             FROM messages m
             WHERE m.conversation_id = ?
             ORDER BY m.created_at ASC",
            [$conversationId]
        );

        Response::success(['conversation_id' => $conversationId, 'messages' => $messages]);
    }

    /**
     * Export CSV utilisateurs — admin
     */
    public function exportUsers() {
        $this->checkAdmin();

        $date_from = $_GET['date_from'] ?? null;
        $date_to = $_GET['date_to'] ?? null;
        $limit = min(50000, max(1, (int)($_GET['limit'] ?? 50000)));
        $db = Database::getInstance();

        $where = '1=1';
        $params = [];
        if ($date_from) {
            $where .= ' AND created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }
        $params[] = $limit;

        $rows = $db->fetchAll(
            "SELECT id, email, first_name, last_name, created_at, last_activity_at, is_active, role
             FROM users WHERE $where ORDER BY created_at DESC LIMIT ?",
            $params
        );

        $this->sendCsv('users_export.csv', ['id', 'email', 'first_name', 'last_name', 'created_at', 'last_activity_at', 'is_active', 'role'], $rows);
    }

    /**
     * Export CSV likes — admin
     */
    public function exportLikes() {
        $this->checkAdmin();

        $date_from = $_GET['date_from'] ?? null;
        $date_to = $_GET['date_to'] ?? null;
        $limit = min(50000, max(1, (int)($_GET['limit'] ?? 50000)));
        $db = Database::getInstance();

        $where = '1=1';
        $params = [];
        if ($date_from) {
            $where .= ' AND l.created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND l.created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }
        $params[] = $limit;

        $rows = $db->fetchAll(
            "SELECT l.from_user_id, l.to_user_id, l.from_pet_id, l.to_pet_id, l.created_at, l.is_liked
             FROM likes l WHERE $where ORDER BY l.created_at DESC LIMIT ?",
            $params
        );

        $this->sendCsv('likes_export.csv', ['from_user_id', 'to_user_id', 'from_pet_id', 'to_pet_id', 'created_at', 'is_liked'], $rows);
    }

    /**
     * Export CSV audit — admin
     */
    public function exportAudit() {
        $this->checkAdmin();

        $user_id = $_GET['user_id'] ?? null;
        $date_from = $_GET['date_from'] ?? null;
        $date_to = $_GET['date_to'] ?? null;
        $limit = min(50000, max(1, (int)($_GET['limit'] ?? 50000)));
        $db = Database::getInstance();

        $where = '1=1';
        $params = [];
        if ($user_id) {
            $where .= ' AND user_id = ?';
            $params[] = $user_id;
        }
        if ($date_from) {
            $where .= ' AND created_at >= ?';
            $params[] = $date_from . ' 00:00:00';
        }
        if ($date_to) {
            $where .= ' AND created_at <= ?';
            $params[] = $date_to . ' 23:59:59';
        }
        $params[] = $limit;

        $rows = $db->fetchAll(
            "SELECT user_id, action, payload, created_at, ip FROM audit_logs WHERE $where ORDER BY created_at DESC LIMIT ?",
            $params
        );

        $this->sendCsv('audit_export.csv', ['user_id', 'action', 'payload', 'created_at', 'ip'], $rows);
    }

    /**
     * Envoyer une réponse CSV (helper)
     */
    private function sendCsv($filename, $headers, $rows) {
        header('Content-Type: text/csv; charset=utf-8');
        header('Content-Disposition: attachment; filename="' . $filename . '"');
        $out = fopen('php://output', 'w');
        fputcsv($out, $headers, ';');
        foreach ($rows as $row) {
            $line = [];
            foreach ($headers as $h) {
                $line[] = $row[$h] ?? '';
            }
            fputcsv($out, $line, ';');
        }
        fclose($out);
        exit;
    }

    /**
     * Vérifier que l'utilisateur est admin
     */
    private function checkAdmin() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $user = Database::getInstance()->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );
        
        if (!$user || $user['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }
    }
}
