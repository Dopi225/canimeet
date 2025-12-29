<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * WebPushService
 * Envoie des notifications push natives via Web Push API
 * 
 * Utilise VAPID (Voluntary Application Server Identification) pour l'authentification
 * Nécessite la bibliothèque minishlink/web-push (Composer)
 * 
 * NOTE: Les erreurs de linter concernant Minishlink\WebPush\WebPush et Minishlink\WebPush\Subscription
 * sont normales et attendues tant que la bibliothèque n'est pas installée via Composer.
 * Ces erreurs disparaîtront après l'installation : composer require minishlink/web-push
 */ 
class WebPushService {
    private $db;
    private $vapidPublicKey;
    private $vapidPrivateKey;
    private $webPush;

    public function __construct() {
        $this->db = Database::getInstance();
        
        // Récupérer les clés VAPID depuis les variables d'environnement
        $this->vapidPublicKey = $_ENV['VAPID_PUBLIC_KEY'] ?? null;
        $this->vapidPrivateKey = $_ENV['VAPID_PRIVATE_KEY'] ?? null;
        
        if (!$this->vapidPublicKey || !$this->vapidPrivateKey) {
            Logger::warning('VAPID keys not configured, push notifications disabled');
            return;
        }

        // Initialiser WebPush si la bibliothèque est disponible
        // Note: Nécessite composer require minishlink/web-push
        // Les erreurs de linter sont normales si la bibliothèque n'est pas encore installée
        if (class_exists('Minishlink\WebPush\WebPush')) {
            /** @var mixed $webPushInstance */
            $webPushInstance = new Minishlink\WebPush\WebPush([
                'VAPID' => [
                    'subject' => $_ENV['VAPID_SUBJECT'] ?? 'mailto:contact@canimeet.com',
                    'publicKey' => $this->vapidPublicKey,
                    'privateKey' => $this->vapidPrivateKey,
                ],
            ]);
            $this->webPush = $webPushInstance;
        }
    }

    /**
     * Envoie une notification push à un utilisateur
     * @param int $userId ID de l'utilisateur
     * @param string $title Titre de la notification
     * @param string $body Corps de la notification
     * @param array $data Données supplémentaires (optionnel)
     * @param string $url URL à ouvrir au clic (optionnel)
     * @return bool true si succès
     */
    public function sendToUser($userId, $title, $body, $data = [], $url = null) {
        if (!$this->webPush) {
            Logger::warning('WebPush not initialized, cannot send notification');
            return false;
        }

        // Récupérer tous les abonnements de l'utilisateur
        $subscriptions = $this->db->fetchAll(
            "SELECT endpoint, p256dh_key, auth_key FROM push_subscriptions WHERE user_id = ?",
            [$userId]
        );

        if (empty($subscriptions)) {
            Logger::info("No push subscriptions found for user", ['user_id' => $userId]);
            return false;
        }

        $successCount = 0;
        $payload = json_encode([
            'title' => $title,
            'body' => $body,
            'icon' => '/icon-192.png',
            'badge' => '/icon-192.png',
            'tag' => 'canimeet-notification',
            'data' => array_merge($data, ['url' => $url]),
        ]);

        foreach ($subscriptions as $subscription) {
            try {
                // Vérifier que la classe existe
                if (!class_exists('Minishlink\WebPush\Subscription')) {
                    Logger::warning('WebPush library not installed');
                    continue;
                }
                
                /** @var mixed $pushSubscription */
                $pushSubscription = Minishlink\WebPush\Subscription::create([
                    'endpoint' => $subscription['endpoint'],
                    'keys' => [
                        'p256dh' => $subscription['p256dh_key'],
                        'auth' => $subscription['auth_key'],
                    ], 
                ]);

                $result = $this->webPush->sendOneNotification($pushSubscription, $payload);
                
                if ($result->isSuccess()) {
                    $successCount++;
                } else {
                    // Si l'abonnement est invalide, le supprimer
                    if ($result->isSubscriptionExpired()) {
                        $this->db->query(
                            "DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?",
                            [$userId, $subscription['endpoint']]
                        );
                        Logger::info("Removed expired push subscription", [
                            'user_id' => $userId,
                            'endpoint' => substr($subscription['endpoint'], 0, 50) . '...'
                        ]);
                    }
                }
            } catch (Exception $e) {
                Logger::error('Failed to send push notification', [
                    'user_id' => $userId,
                    'error' => $e->getMessage(),
                ]);
            }
        }

        // Flush les notifications en attente
        foreach ($this->webPush->flush() as $report) {
            if (!$report->isSuccess()) {
                Logger::warning('Push notification flush failed', [
                    'endpoint' => $report->getEndpoint(),
                    'reason' => $report->getReason(),
                ]);
            }
        }

        return $successCount > 0;
    }

    /**
     * Envoie une notification push à plusieurs utilisateurs
     * @param array $userIds IDs des utilisateurs
     * @param string $title Titre de la notification
     * @param string $body Corps de la notification
     * @param array $data Données supplémentaires (optionnel)
     * @return int Nombre de notifications envoyées avec succès
     */
    public function sendToUsers($userIds, $title, $body, $data = []) {
        $successCount = 0;
        foreach ($userIds as $userId) {
            if ($this->sendToUser($userId, $title, $body, $data)) {
                $successCount++;
            }
        }
        return $successCount;
    }
}

