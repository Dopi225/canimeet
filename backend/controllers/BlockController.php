<?php

require_once __DIR__ . '/../services/DataRetentionService.php';

class BlockController {
    private $db;
    private $auditService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Bloquer un utilisateur
     * POST /api/blocks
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
            'blocked_user_id' => 'required|integer'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }

        $blockedUserId = (int)$data['blocked_user_id'];

        // Vérifier qu'on ne se bloque pas soi-même
        if ($blockedUserId === $userId) {
            Response::error('You cannot block yourself', 400);
        }

        // Vérifier que l'utilisateur à bloquer existe
        $blockedUser = $this->db->fetchOne(
            "SELECT id FROM users WHERE id = ?",
            [$blockedUserId]
        );
        if (!$blockedUser) {
            Response::error('User to block not found', 404);
        }

        // Vérifier si le blocage existe déjà
        $existing = $this->db->fetchOne(
            "SELECT id FROM blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
            [$userId, $blockedUserId]
        );

        if ($existing) {
            Response::error('User is already blocked', 409);
        }

        try {
            $this->db->getConnection()->beginTransaction();

            // Créer le blocage
            $this->db->query(
                "INSERT INTO blocks (blocker_user_id, blocked_user_id) VALUES (?, ?)",
                [$userId, $blockedUserId]
            );

            $blockId = $this->db->lastInsertId();

            // Désactiver les matches existants entre les deux utilisateurs
            try {
                $this->db->query(
                    "UPDATE matches 
                     SET is_active = 0 
                     WHERE (user1_id = ? AND user2_id = ?) 
                        OR (user1_id = ? AND user2_id = ?)",
                    [$userId, $blockedUserId, $blockedUserId, $userId]
                );
            } catch (Exception $e) {
                // Logger mais continuer
                Logger::warning("Failed to deactivate matches during block", [
                    'error' => $e->getMessage(),
                    'user_id' => $userId,
                    'blocked_user_id' => $blockedUserId
                ]);
            }

            // Supprimer les conversations associées aux matches désactivés
            try {
                // D'abord récupérer les IDs des conversations à supprimer
                $conversationsToDelete = $this->db->fetchAll(
                    "SELECT c.id 
                     FROM conversations c
                     INNER JOIN matches m ON c.match_id = m.id
                     WHERE ((m.user1_id = ? AND m.user2_id = ?) 
                        OR (m.user1_id = ? AND m.user2_id = ?))
                     AND m.is_active = 0",
                    [$userId, $blockedUserId, $blockedUserId, $userId]
                );
                
                // Supprimer les messages d'abord (pour éviter les contraintes de clé étrangère)
                foreach ($conversationsToDelete as $conv) {
                    try {
                        $this->db->query(
                            "DELETE FROM messages WHERE conversation_id = ?",
                            [$conv['id']]
                        );
                    } catch (Exception $e) {
                        Logger::warning("Failed to delete messages for conversation during block", [
                            'error' => $e->getMessage(),
                            'conversation_id' => $conv['id']
                        ]);
                    }
                }
                
                // Puis supprimer les conversations
                if (!empty($conversationsToDelete)) {
                    $conversationIds = array_column($conversationsToDelete, 'id');
                    $placeholders = implode(',', array_fill(0, count($conversationIds), '?'));
                    $this->db->query(
                        "DELETE FROM conversations WHERE id IN ($placeholders)",
                        $conversationIds
                    );
                }
            } catch (Exception $e) {
                // Logger mais continuer
                Logger::warning("Failed to delete conversations during block", [
                    'error' => $e->getMessage(),
                    'user_id' => $userId,
                    'blocked_user_id' => $blockedUserId
                ]);
            }

            // Supprimer les messages après blocage (conformité RGPD)
            try {
                $dataRetentionService = new DataRetentionService();
                $dataRetentionService->deleteMessagesAfterBlock($userId, $blockedUserId);
            } catch (Exception $e) {
                // Logger l'erreur mais ne pas faire échouer le blocage
                Logger::warning("Failed to delete messages after block, but block continues", [
                    'error' => $e->getMessage(),
                    'user_id' => $userId,
                    'blocked_user_id' => $blockedUserId
                ]);
            }

            // Enregistrer dans les logs d'audit
            $this->auditService->log('user_blocked', [
                'block_id' => $blockId,
                'blocked_user_id' => $blockedUserId
            ], $userId);

            $this->db->getConnection()->commit();
            
            // Émettre un événement en temps réel pour les deux utilisateurs
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emitToUsers(
                [$userId, $blockedUserId],
                'user_blocked',
                [
                    'block_id' => $blockId,
                    'blocker_user_id' => $userId,
                    'blocked_user_id' => $blockedUserId
                ]
            );

            Logger::info("User blocked", [
                'block_id' => $blockId,
                'blocker_user_id' => $userId,
                'blocked_user_id' => $blockedUserId
            ]);

            $block = $this->db->fetchOne(
                "SELECT b.*, u.email as blocked_user_email, u.first_name as blocked_user_first_name, u.last_name as blocked_user_last_name
                 FROM blocks b
                 JOIN users u ON b.blocked_user_id = u.id
                 WHERE b.id = ?",
                [$blockId]
            );

            Response::success($block, 'User blocked successfully', 201);
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to block user", [
                'error' => $e->getMessage(),
                'blocker_user_id' => $userId,
                'blocked_user_id' => $blockedUserId
            ]);
            Response::error('Failed to block user', 500);
        }
    }

    /**
     * Débloquer un utilisateur
     * DELETE /api/blocks/{blocked_user_id}
     */
    public function delete($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $blockedUserId = $params['id'] ?? null;
        if (!$blockedUserId) {
            Response::error('Blocked user ID is required', 400);
        }

        // Vérifier que le blocage existe
        $block = $this->db->fetchOne(
            "SELECT id, blocker_user_id, blocked_user_id, created_at 
             FROM blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
            [$userId, $blockedUserId]
        );

        if (!$block) {
            Response::error('Block not found', 404);
        }

        try {
            $this->db->getConnection()->beginTransaction();

            // Supprimer le blocage
            $this->db->query(
                "DELETE FROM blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
                [$userId, $blockedUserId]
            );

            // Enregistrer dans les logs d'audit
            $this->auditService->log('user_unblocked', [
                'blocked_user_id' => $blockedUserId
            ], $userId);

            $this->db->getConnection()->commit();
            
            // Émettre un événement en temps réel pour les deux utilisateurs
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emitToUsers(
                [$userId, $blockedUserId],
                'user_unblocked',
                [
                    'blocker_user_id' => $userId,
                    'blocked_user_id' => $blockedUserId
                ]
            );

            Logger::info("User unblocked", [
                'blocker_user_id' => $userId,
                'blocked_user_id' => $blockedUserId
            ]);

            Response::success(null, 'User unblocked successfully');
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to unblock user", [
                'error' => $e->getMessage(),
                'blocker_user_id' => $userId,
                'blocked_user_id' => $blockedUserId
            ]);
            Response::error('Failed to unblock user', 500);
        }
    }

    /**
     * Lister les utilisateurs bloqués
     * GET /api/blocks
     */
    public function getAll($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $blocks = $this->db->fetchAll(
            "SELECT b.*, u.email as blocked_user_email, u.first_name as blocked_user_first_name, 
                    u.last_name as blocked_user_last_name, u.profile_picture_url as blocked_user_profile_picture
             FROM blocks b
             JOIN users u ON b.blocked_user_id = u.id
             WHERE b.blocker_user_id = ?
             ORDER BY b.created_at DESC",
            [$userId]
        );

        Response::success($blocks);
    }

    /**
     * Vérifier si un utilisateur est bloqué
     * Utilisé par d'autres contrôleurs
     */
    public static function isBlocked($blockerUserId, $blockedUserId) {
        if (!$blockerUserId || !$blockedUserId) {
            return false;
        }

        $db = Database::getInstance();
        $block = $db->fetchOne(
            "SELECT id FROM blocks WHERE blocker_user_id = ? AND blocked_user_id = ?",
            [$blockerUserId, $blockedUserId]
        );

        return !empty($block);
    }

    /**
     * Obtenir la liste des IDs d'utilisateurs bloqués par un utilisateur
     */
    public static function getBlockedUserIds($userId) {
        if (!$userId) {
            return [];
        }

        $db = Database::getInstance();
        $blocks = $db->fetchAll(
            "SELECT blocked_user_id FROM blocks WHERE blocker_user_id = ?",
            [$userId]
        );

        return array_column($blocks, 'blocked_user_id');
    }
}

