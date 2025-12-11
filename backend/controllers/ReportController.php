<?php

require_once __DIR__ . '/../services/DataRetentionService.php';

class ReportController {
    private $db;
    private $auditService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Signaler un utilisateur par ID (depuis URL)
     * POST /api/users/:id/report
     * HOTFIX 2025-12-11: Route alternative avec ID dans l'URL
     */
    public function reportUserById($params = []) {
        $reportedUserId = isset($params['id']) ? (int)$params['id'] : null;
        if (!$reportedUserId) {
            Response::error('User ID is required', 400);
        }
        
        $data = json_decode(file_get_contents('php://input'), true) ?: [];
        // Ajouter l'ID utilisateur depuis l'URL
        $data['reported_user_id'] = $reportedUserId;
        // Type par défaut si non fourni
        if (empty($data['type'])) {
            $data['type'] = 'other';
        }
        // Description par défaut si non fournie
        if (empty($data['description'])) {
            $data['description'] = 'Signalement depuis le chat';
        }
        
        // Utiliser la même logique que create()
        $_POST = $data; // Simuler les données POST pour compatibilité
        return $this->create($params);
    }

    /**
     * Créer un signalement
     * POST /api/reports
     * HOTFIX 2025-12-11: Endpoint idempotent
     */
    public function create($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $data = Validator::sanitizeInput($data);
        $validator = new Validator();

        if (!$validator->validate($data, [
            'type' => 'required|in:spam,abuse,fraud,harassment,dangerous_behavior,fake_profile,dangerous_animal,other',
            'description' => 'required|max:2000',
            'reported_user_id' => 'integer',
            'reported_pet_id' => 'integer',
            'reported_message_id' => 'integer',
            'reported_activity_id' => 'integer',
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }

        // Vérifier qu'au moins une cible est fournie
        if (
            empty($data['reported_user_id']) &&
            empty($data['reported_pet_id']) &&
            empty($data['reported_message_id']) &&
            empty($data['reported_activity_id']) &&
            empty($data['reported_media_url'])
        ) {
            Response::error('At least one target (user, pet, message, activity or media) must be provided', 400);
        }

        // Vérifier que l'utilisateur ne se signale pas lui-même
        if (!empty($data['reported_user_id']) && (int)$data['reported_user_id'] === $userId) {
            Response::error('You cannot report yourself', 400);
        }

        // Vérifier que le pet existe et n'appartient pas au reporter
        if (!empty($data['reported_pet_id'])) {
            $pet = $this->db->fetchOne(
                "SELECT user_id FROM pets WHERE id = ?",
                [(int)$data['reported_pet_id']]
            );
            if (!$pet) {
                Response::error('Pet not found', 404);
            }
            if ((int)$pet['user_id'] === $userId) {
                Response::error('You cannot report your own pet', 400);
            }
        }

        // Vérifier que l'utilisateur signalé existe
        if (!empty($data['reported_user_id'])) {
            $reportedUser = $this->db->fetchOne(
                "SELECT id FROM users WHERE id = ?",
                [(int)$data['reported_user_id']]
            );
            if (!$reportedUser) {
                Response::error('Reported user not found', 404);
            }
        }

        // Vérifier que le message signalé existe si fourni
        if (!empty($data['reported_message_id'])) {
            $message = $this->db->fetchOne(
                "SELECT id FROM messages WHERE id = ?",
                [(int)$data['reported_message_id']]
            );
            if (!$message) {
                Response::error('Message not found', 404);
            }
        }

        // Vérifier que l'activité signalée existe si fournie
        if (!empty($data['reported_activity_id'])) {
            $activity = $this->db->fetchOne(
                "SELECT id FROM activities WHERE id = ?",
                [(int)$data['reported_activity_id']]
            );
            if (!$activity) {
                Response::error('Activity not found', 404);
            }
        }

        // HOTFIX 2025-12-11: Vérifier si le signalement existe déjà (idempotent)
        $existingReport = $this->db->fetchOne(
            "SELECT id FROM reports 
             WHERE reporter_user_id = ? 
             AND reported_user_id " . (!empty($data['reported_user_id']) ? "= ?" : "IS NULL") . "
             AND reported_pet_id " . (!empty($data['reported_pet_id']) ? "= ?" : "IS NULL") . "
             AND reported_message_id " . (!empty($data['reported_message_id']) ? "= ?" : "IS NULL") . "
             AND reported_activity_id " . (!empty($data['reported_activity_id']) ? "= ?" : "IS NULL") . "
             AND type = ?",
            array_filter([
                $userId,
                !empty($data['reported_user_id']) ? (int)$data['reported_user_id'] : null,
                !empty($data['reported_pet_id']) ? (int)$data['reported_pet_id'] : null,
                !empty($data['reported_message_id']) ? (int)$data['reported_message_id'] : null,
                !empty($data['reported_activity_id']) ? (int)$data['reported_activity_id'] : null,
                $data['type']
            ], function($v) { return $v !== null; })
        );

        if ($existingReport) {
            // Idempotent: retourner succès si déjà signalé
            Logger::info('Report already exists (idempotent)', [
                'report_id' => $existingReport['id'],
                'reporter_user_id' => $userId
            ]);
            Response::success(['report_id' => $existingReport['id'], 'already_reported' => true], 'Signalement déjà effectué');
        }

        try {
            $this->db->getConnection()->beginTransaction();

            // Créer le signalement
            $this->db->query(
                "INSERT INTO reports (
                    reporter_user_id,
                    reported_user_id,
                    reported_pet_id,
                    reported_message_id,
                    reported_activity_id,
                    reported_media_url,
                    type,
                    description
                 ) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                [
                    $userId,
                    !empty($data['reported_user_id']) ? (int)$data['reported_user_id'] : null,
                    !empty($data['reported_pet_id']) ? (int)$data['reported_pet_id'] : null,
                    !empty($data['reported_message_id']) ? (int)$data['reported_message_id'] : null,
                    !empty($data['reported_activity_id']) ? (int)$data['reported_activity_id'] : null,
                    !empty($data['reported_media_url']) ? $data['reported_media_url'] : null,
                    $data['type'],
                    $data['description']
                ]
            );

            $reportId = $this->db->lastInsertId();

            // Si un utilisateur est signalé, bloquer automatiquement et supprimer matchs/conversations
            if (!empty($data['reported_user_id'])) {
                $reportedUserId = (int)$data['reported_user_id'];
                
                // Créer un blocage automatique
                $existingBlock = $this->db->fetchOne(
                    "SELECT id FROM blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
                    [$userId, $reportedUserId]
                );
                
                if (!$existingBlock) {
                    $this->db->query(
                        "INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (?, ?)",
                        [$userId, $reportedUserId]
                    );
                }
                
                // Désactiver les matches
                $this->db->query(
                    "UPDATE matches 
                     SET is_active = 0 
                     WHERE (user1_id = ? AND user2_id = ?) 
                        OR (user1_id = ? AND user2_id = ?)",
                    [$userId, $reportedUserId, $reportedUserId, $userId]
                );
                
                // Supprimer les messages après signalement (conformité RGPD)
                try {
                    $dataRetentionService = new DataRetentionService();
                    $dataRetentionService->deleteMessagesAfterBlock($userId, $reportedUserId);
                } catch (Exception $e) {
                    // Logger l'erreur mais ne pas faire échouer le signalement
                    Logger::warning("Failed to delete messages after report, but report continues", [
                        'error' => $e->getMessage(),
                        'user_id' => $userId,
                        'reported_user_id' => $reportedUserId
                    ]);
                }
                
                // Supprimer les conversations
                $this->db->query(
                    "DELETE c FROM conversations c
                     INNER JOIN matches m ON c.match_id = m.id
                     WHERE (m.user1_id = ? AND m.user2_id = ?) 
                        OR (m.user1_id = ? AND m.user2_id = ?)",
                    [$userId, $reportedUserId, $reportedUserId, $userId]
                );
                
                // Émettre un événement en temps réel pour les deux utilisateurs
                $realtimeService = RealtimeService::getInstance();
                $realtimeService->emitToUsers(
                    [$userId, $reportedUserId],
                    'report_created',
                    [
                        'report_id' => $reportId,
                        'reporter_user_id' => $userId,
                        'reported_user_id' => $reportedUserId
                    ]
                );
            }

            // Enregistrer dans les logs d'audit
            $this->auditService->log('report_created', [
                'report_id' => $reportId,
                'type' => $data['type'],
                'reported_user_id' => $data['reported_user_id'] ?? null,
                'reported_pet_id' => $data['reported_pet_id'] ?? null,
                'reported_message_id' => $data['reported_message_id'] ?? null,
                'reported_activity_id' => $data['reported_activity_id'] ?? null,
                'reported_media_url' => $data['reported_media_url'] ?? null,
            ], $userId);

            $this->db->getConnection()->commit();

            Logger::info("Report created", [
                'report_id' => $reportId,
                'reporter_user_id' => $userId,
                'type' => $data['type']
            ]);

            $report = $this->db->fetchOne(
                "SELECT id, reporter_user_id, reported_user_id, reported_pet_id, 
                        reported_message_id, reported_activity_id, reported_media_url,
                        type, description, status, assigned_admin_id, 
                        created_at, resolved_at 
                 FROM reports WHERE id = ?",
                [$reportId]
            );

            Response::success($report, 'Report created successfully', 201);
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to create report", [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
            Response::error('Failed to create report', 500);
        }
    }

    /**
     * Lister les signalements (admin only)
     * GET /api/admin/reports
     */
    public function getAll($params = []) {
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

        $page = isset($_GET['page']) ? (int)$_GET['page'] : 1;
        $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 20;
        $offset = ($page - 1) * $limit;

        $where = "1=1";
        $queryParams = [];

        if (!empty($_GET['status'])) {
            $where .= " AND status = ?";
            $queryParams[] = $_GET['status'];
        }

        if (!empty($_GET['type'])) {
            $where .= " AND type = ?";
            $queryParams[] = $_GET['type'];
        }

        $reports = $this->db->fetchAll(
            "SELECT r.*, 
                    ru.email as reporter_email, ru.first_name as reporter_first_name, ru.last_name as reporter_last_name,
                    reported_u.email as reported_user_email, reported_u.first_name as reported_user_first_name, reported_u.last_name as reported_user_last_name,
                    p.name as reported_pet_name, p.type as reported_pet_type,
                    a.email as assigned_admin_email, a.first_name as assigned_admin_first_name, a.last_name as assigned_admin_last_name
             FROM reports r
             LEFT JOIN users ru ON r.reporter_user_id = ru.id
             LEFT JOIN users reported_u ON r.reported_user_id = reported_u.id
             LEFT JOIN pets p ON r.reported_pet_id = p.id
             LEFT JOIN users a ON r.assigned_admin_id = a.id
             WHERE $where 
             ORDER BY r.created_at DESC 
             LIMIT ? OFFSET ?",
            array_merge($queryParams, [(int)$limit, (int)$offset])
        );

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM reports WHERE $where",
            $queryParams
        )['total'];

        Response::paginated($reports, $page, $limit, $total);
    }

    /**
     * Obtenir un signalement (admin only)
     * GET /api/admin/reports/{id}
     */
    public function getOne($params = []) {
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

        $reportId = $params['id'] ?? null;
        if (!$reportId) {
            Response::error('Report ID is required', 400);
        }

        $report = $this->db->fetchOne(
            "SELECT r.*, 
                    ru.email as reporter_email, ru.first_name as reporter_first_name, ru.last_name as reporter_last_name,
                    reported_u.email as reported_user_email, reported_u.first_name as reported_user_first_name, reported_u.last_name as reported_user_last_name,
                    p.name as reported_pet_name, p.type as reported_pet_type, p.user_id as reported_pet_owner_id,
                    a.email as assigned_admin_email, a.first_name as assigned_admin_first_name, a.last_name as assigned_admin_last_name
             FROM reports r
             LEFT JOIN users ru ON r.reporter_user_id = ru.id
             LEFT JOIN users reported_u ON r.reported_user_id = reported_u.id
             LEFT JOIN pets p ON r.reported_pet_id = p.id
             LEFT JOIN users a ON r.assigned_admin_id = a.id
             WHERE r.id = ?",
            [$reportId]
        );

        if (!$report) {
            Response::error('Report not found', 404);
        }

        Response::success($report);
    }

    /**
     * Actionner un signalement (admin only)
     * POST /api/admin/reports/{id}/action
     */
    public function action($params = []) {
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

        $reportId = $params['id'] ?? null;
        if (!$reportId) {
            Response::error('Report ID is required', 400);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $data = Validator::sanitizeInput($data);
        $validator = new Validator();

        if (!$validator->validate($data, [
            'action' => 'required|in:assign,resolve,reject'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }

        $report = $this->db->fetchOne(
            "SELECT id, user_id, reported_user_id, report_type, reason, status, created_at, updated_at, admin_notes FROM reports WHERE id = ?",
            [$reportId]
        );

        if (!$report) {
            Response::error('Report not found', 404);
        }

        try {
            $this->db->getConnection()->beginTransaction();

            $action = $data['action'];
            $updateData = [];

            if ($action === 'assign') {
                $updateData['assigned_admin_id'] = $userId;
                $updateData['status'] = 'in_review';
            } elseif ($action === 'resolve') {
                $updateData['status'] = 'resolved';
                $updateData['resolved_at'] = date('Y-m-d H:i:s');
            } elseif ($action === 'reject') {
                $updateData['status'] = 'rejected';
            }

            if (!empty($updateData)) {
                $setParts = [];
                $params = [];
                foreach ($updateData as $key => $value) {
                    $setParts[] = "$key = ?";
                    $params[] = $value;
                }
                $params[] = $reportId;

                $this->db->query(
                    "UPDATE reports SET " . implode(', ', $setParts) . " WHERE id = ?",
                    $params
                );
            }

            // Enregistrer dans les logs d'audit
            $this->auditService->log('report_action', [
                'report_id' => $reportId,
                'action' => $action,
                'admin_id' => $userId
            ], $userId);

            $this->db->getConnection()->commit();

            Logger::info("Report action performed", [
                'report_id' => $reportId,
                'action' => $action,
                'admin_id' => $userId
            ]);

            $updatedReport = $this->db->fetchOne(
                "SELECT id, reporter_user_id, reported_user_id, reported_pet_id, 
                        reported_message_id, reported_activity_id, reported_media_url,
                        type, description, status, assigned_admin_id, 
                        created_at, resolved_at 
                 FROM reports WHERE id = ?",
                [$reportId]
            );

            Response::success($updatedReport, 'Report action performed successfully');
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to perform report action", [
                'error' => $e->getMessage(),
                'report_id' => $reportId,
                'admin_id' => $userId
            ]);
            Response::error('Failed to perform report action', 500);
        }
    }
}

