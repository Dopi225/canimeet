<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * PushNotificationController
 * Gère les abonnements aux push notifications natives (Web Push API)
 * 
 * Utilise VAPID (Voluntary Application Server Identification) pour l'authentification
 */
class PushNotificationController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Retourne la clé publique VAPID pour l'abonnement
     * GET /api/push/vapid-public-key
     */
    public function getVapidPublicKey() {
        // Récupérer la clé publique VAPID depuis les variables d'environnement
        $vapidPublicKey = $_ENV['VAPID_PUBLIC_KEY'] ?? null;
        
        if (!$vapidPublicKey) {
            Response::error('VAPID public key not configured', 500);
        }

        Response::success(['publicKey' => $vapidPublicKey]);
    }

    /**
     * Enregistre un abonnement push pour un utilisateur
     * POST /api/push/subscribe
     */
    public function subscribe() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !isset($data['subscription'])) {
            Response::error('Invalid request data', 400);
        }

        $subscription = $data['subscription'];
        $endpoint = $subscription['endpoint'] ?? null;
        $p256dh = $subscription['keys']['p256dh'] ?? null;
        $auth = $subscription['keys']['auth'] ?? null;

        if (!$endpoint || !$p256dh || !$auth) {
            Response::error('Invalid subscription data', 400);
        }

        // Vérifier si un abonnement existe déjà pour cet utilisateur et cet endpoint
        $existing = $this->db->fetchOne(
            "SELECT id FROM push_subscriptions 
             WHERE user_id = ? AND endpoint = ?",
            [$userId, $endpoint]
        );

        if ($existing) {
            // Mettre à jour l'abonnement existant
            $this->db->query(
                "UPDATE push_subscriptions SET
                    p256dh_key = ?,
                    auth_key = ?,
                    updated_at = NOW()
                 WHERE id = ?",
                [$p256dh, $auth, $existing['id']]
            );
        } else {
            // Créer un nouvel abonnement
            $this->db->query(
                "INSERT INTO push_subscriptions (user_id, endpoint, p256dh_key, auth_key, created_at, updated_at)
                 VALUES (?, ?, ?, ?, NOW(), NOW())",
                [$userId, $endpoint, $p256dh, $auth]
            );
        }

        Logger::info("Push subscription registered", ['user_id' => $userId, 'endpoint' => substr($endpoint, 0, 50) . '...']);

        Response::success(['message' => 'Subscription registered successfully']);
    }

    /**
     * Supprime un abonnement push pour un utilisateur
     * POST /api/push/unsubscribe
     */
    public function unsubscribe() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        $endpoint = $data['endpoint'] ?? null;

        if ($endpoint) {
            // Supprimer un abonnement spécifique
            $this->db->query(
                "DELETE FROM push_subscriptions 
                 WHERE user_id = ? AND endpoint = ?",
                [$userId, $endpoint]
            );
        } else {
            // Supprimer tous les abonnements de l'utilisateur
            $this->db->query(
                "DELETE FROM push_subscriptions WHERE user_id = ?",
                [$userId]
            );
        }

        Logger::info("Push subscription removed", ['user_id' => $userId]);

        Response::success(['message' => 'Subscription removed successfully']);
    }
}

