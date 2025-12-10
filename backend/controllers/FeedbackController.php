<?php

class FeedbackController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Crée un nouveau feedback
     * POST /api/feedback
     */
    public function create($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        // Permettre les feedbacks anonymes (userId peut être null)
        
        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !isset($data['type']) || !isset($data['title']) || !isset($data['description'])) {
            Response::error('Type, titre et description requis', 400);
        }

        // Valider le type
        $validTypes = ['bug', 'feature', 'improvement', 'other'];
        if (!in_array($data['type'], $validTypes)) {
            Response::error('Type invalide', 400);
        }

        // Sanitization
        $data = Validator::sanitizeInput($data);

        // Insérer le feedback
        $this->db->query(
            "INSERT INTO feedbacks (user_id, type, title, description, priority) 
             VALUES (?, ?, ?, ?, ?)",
            [
                $userId,
                $data['type'],
                trim($data['title']),
                trim($data['description']),
                $data['priority'] ?? 'medium'
            ]
        );

        $feedbackId = $this->db->lastInsertId();

        Logger::info('Feedback created', [
            'feedback_id' => $feedbackId,
            'user_id' => $userId,
            'type' => $data['type']
        ]);

        Response::success(['id' => $feedbackId], 'Feedback envoyé avec succès', 201);
    }

    /**
     * Récupère les feedbacks de l'utilisateur connecté ou tous les feedbacks (admin)
     * GET /api/feedback
     */
    public function getAll($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Vérifier le type d'utilisateur
        $user = $this->db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );

        $isAdmin = $user && $user['role'] === 'admin';

        $page = isset($_GET['page']) ? (int)$_GET['page'] : 1;
        $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 20;
        $offset = ($page - 1) * $limit;
        $status = !empty($_GET['status']) ? $_GET['status'] : null;
        $type = !empty($_GET['type']) ? $_GET['type'] : null;

        $where = $isAdmin ? "1=1" : "f.user_id = ?";
        $queryParams = $isAdmin ? [] : [$userId];

        if ($status) {
            $where .= " AND f.status = ?";
            $queryParams[] = $status;
        }

        if ($type) {
            $where .= " AND f.type = ?";
            $queryParams[] = $type;
        }

        $feedbacks = $this->db->fetchAll(
            "SELECT f.*, u.email as user_email, u.first_name, u.last_name,
                    admin.email as admin_email, admin.first_name as admin_first_name, admin.last_name as admin_last_name
             FROM feedbacks f
             LEFT JOIN users u ON f.user_id = u.id
             LEFT JOIN users admin ON f.admin_user_id = admin.id
             WHERE $where
             ORDER BY f.created_at DESC
             LIMIT ? OFFSET ?",
            array_merge($queryParams, [(int)$limit, (int)$offset])
        );

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM feedbacks f WHERE $where",
            $queryParams
        )['total'];

        Response::paginated($feedbacks, $page, $limit, $total);
    }

    /**
     * Met à jour le statut d'un feedback (admin uniquement)
     * PUT /api/feedback/{id}
     */
    public function update($params = []) {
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
            Response::error('Forbidden - Admin only', 403);
        }

        $feedbackId = $params['id'] ?? null;
        if (!$feedbackId) {
            Response::error('Feedback ID requis', 400);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data) {
            Response::error('Données requises', 400);
        }

        // Vérifier que le feedback existe
        $feedback = $this->db->fetchOne(
            "SELECT id FROM feedbacks WHERE id = ?",
            [$feedbackId]
        );

        if (!$feedback) {
            Response::error('Feedback non trouvé', 404);
        }

        // Construire la requête de mise à jour
        $updates = [];
        $updateParams = [];

        if (isset($data['status'])) {
            $validStatuses = ['pending', 'in_progress', 'resolved', 'rejected'];
            if (in_array($data['status'], $validStatuses)) {
                $updates[] = "status = ?";
                $updateParams[] = $data['status'];
                
                if ($data['status'] === 'resolved') {
                    $updates[] = "resolved_at = NOW()";
                } else {
                    $updates[] = "resolved_at = NULL";
                }
            }
        }

        if (isset($data['priority'])) {
            $validPriorities = ['low', 'medium', 'high', 'critical'];
            if (in_array($data['priority'], $validPriorities)) {
                $updates[] = "priority = ?";
                $updateParams[] = $data['priority'];
            }
        }

        if (isset($data['admin_response'])) {
            $updates[] = "admin_response = ?";
            $updateParams[] = trim($data['admin_response']);
            $updates[] = "admin_user_id = ?";
            $updateParams[] = $userId;
        }

        if (empty($updates)) {
            Response::error('Aucune modification à effectuer', 400);
        }

        $updateParams[] = $feedbackId;

        $this->db->query(
            "UPDATE feedbacks SET " . implode(', ', $updates) . " WHERE id = ?",
            $updateParams
        );

        Logger::info('Feedback updated', [
            'feedback_id' => $feedbackId,
            'admin_user_id' => $userId
        ]);

        Response::success(null, 'Feedback mis à jour');
    }
}

