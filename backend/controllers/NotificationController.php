<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';

class NotificationController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Récupère toutes les notifications de l'utilisateur
     * GET /api/notifications
     */
    public function getAll() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $page = $_GET['page'] ?? 1;
        $limit = $_GET['limit'] ?? 20;
        $offset = ($page - 1) * $limit;
        $unreadOnly = isset($_GET['unread_only']) && $_GET['unread_only'] === 'true';

        $where = "user_id = ?";
        $params = [$userId];
        
        if ($unreadOnly) {
            $where .= " AND is_read = 0";
        }

        // Cache avec TTL très court (2 secondes) pour quasi temps réel
        $cacheKey = CacheKeyBuilder::notificationList($userId, $page, $limit);
        if ($unreadOnly) {
            $cacheKey .= ':unread_only';
        }
        
        $result = CacheService::remember($cacheKey, function() use ($where, $params, $limit, $offset) {
        $notifications = $this->db->fetchAll(
            "SELECT id, user_id, type, title, message, related_match_id, 
                    related_conversation_id, related_activity_id, is_read, created_at 
             FROM notifications 
             WHERE $where 
             ORDER BY created_at DESC 
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        // Convertir les booléens
        foreach ($notifications as &$notification) {
            $notification['is_read'] = (bool)$notification['is_read'];
        }
        unset($notification);

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM notifications WHERE $where",
            $params
        )['total'];

            return ['notifications' => $notifications, 'total' => $total];
        }, 'notification_list');

        Response::paginated($result['notifications'], $page, $limit, $result['total']);
    }

    /**
     * Marque une notification comme lue
     * PUT /api/notifications/{id}/read
     */
    public function markAsRead($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $notificationId = $params['id'] ?? null;
        if (!$notificationId) {
            Response::error('Notification ID is required', 400);
        }

        // Vérifier que la notification appartient à l'utilisateur
        $notification = $this->db->fetchOne(
            "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
            [$notificationId, $userId]
        );

        if (!$notification) {
            // Idempotent: si déjà supprimée ou non trouvée, répondre OK
            Response::success(null, 'Notification déjà marquée comme lue');
        }

        $this->db->query(
            "UPDATE notifications SET is_read = 1 WHERE id = ?",
            [$notificationId]
        );
        
        // Invalider le cache des notifications
        CacheService::invalidateNotifications($userId);
        
        // Émettre un événement en temps réel
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emit(
            $userId,
            'notification_updated',
            [
                'notification_id' => $notificationId,
                'is_read' => true
            ]
        );

        Response::success(null, 'Notification marquée comme lue');
    }

    /**
     * Marque toutes les notifications comme lues
     * PUT /api/notifications/read-all
     */
    public function markAllAsRead() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $this->db->query(
            "UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0",
            [$userId]
        );
        
        // Invalider le cache des notifications
        CacheService::invalidateNotifications($userId);
        
        // Émettre un événement en temps réel pour synchroniser toutes les notifications
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emit(
            $userId,
            'notification_updated',
            [
                'all_read' => true,
                'user_id' => $userId
            ]
        );

        Response::success(null, 'Toutes les notifications ont été marquées comme lues');
    }

    /**
     * Récupère le nombre de notifications non lues
     * GET /api/notifications/unread-count
     */
    public function getUnreadCount() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Cache désactivé pour garantir l'instantanéité du compteur (données temps réel)

        $count = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM notifications WHERE user_id = ? AND is_read = 0",
            [$userId]
        )['total'];

        Response::success(['unread_count' => (int)$count]);
    }

    /**
     * Supprime une notification
     * DELETE /api/notifications/{id}
     */
    public function delete($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $notificationId = $params['id'] ?? null;
        if (!$notificationId) {
            Response::error('Notification ID is required', 400);
        }

        // Vérifier que la notification appartient à l'utilisateur
        $notification = $this->db->fetchOne(
            "SELECT id FROM notifications WHERE id = ? AND user_id = ?",
            [$notificationId, $userId]
        );

        if (!$notification) {
            Response::error('Notification not found', 404);
        }

        $this->db->query(
            "DELETE FROM notifications WHERE id = ?",
            [$notificationId]
        );

        // Invalider le cache des notifications
        CacheService::invalidateNotifications($userId);

        Response::success(null, 'Notification supprimée');
    }
}

