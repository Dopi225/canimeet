<?php

require_once __DIR__ . '/../services/SubscriptionService.php';
require_once __DIR__ . '/../services/PaymentService.php';

class SubscriptionController {
    private $db;
    private $subscriptionService;
    private $paymentService;
     
    public function __construct() {
        $this->db = Database::getInstance();
        $this->subscriptionService = new SubscriptionService();
        $this->paymentService = new PaymentService();
    }
    
    /**
     * Obtenir l'abonnement actuel de l'utilisateur
     */
    public function getCurrent() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $subscription = $this->subscriptionService->getActiveSubscription($userId);
        $limits = $this->subscriptionService->getLimits($userId);
        
        Response::success([
            'subscription' => $subscription,
            'limits' => $limits,
        ]);
    }
    
    /**
     * Redirection après paiement Stripe réussi (Payment Link).
     * Si l'URL de succès du Payment Link pointe vers l'API (ex. /api/subscription/success),
     * on redirige vers la page frontend /subscription/success en conservant les paramètres.
     */
    public function successRedirect() {
        $config = require __DIR__ . '/../config/config.php';
        $frontendUrl = rtrim($config['frontend_url'] ?? 'https://inwoof.app', '/');
        $queryString = $_SERVER['QUERY_STRING'] ?? '';
        $redirectUrl = $frontendUrl . '/subscription/success' . ($queryString ? '?' . $queryString : '');
        header('Location: ' . $redirectUrl, true, 302);
        exit;
    }

    /**
     * Obtenir les limites actuelles
     */
    public function getLimits() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $limits = $this->subscriptionService->getLimits($userId);
        
        Response::success($limits);
    }
    
    /**
     * Créer une session de checkout Stripe
     */
    public function createCheckoutSession() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!isset($data['plan_type']) || !in_array($data['plan_type'], ['premium', 'breeder'])) {
            Response::error('plan_type invalide. Doit être "premium" ou "breeder"', 400);
        }
        
        $planType = $data['plan_type'];
        $billingCycle = $data['billing_cycle'] ?? 'monthly';
        
        if (!in_array($billingCycle, ['monthly', 'yearly'])) {
            Response::error('billing_cycle invalide. Doit être "monthly" ou "yearly"', 400);
        }
        
        // Vérifier si l'utilisateur a déjà un abonnement actif
        $currentSubscription = $this->subscriptionService->getActiveSubscription($userId);
        if ($currentSubscription && 
            in_array($currentSubscription['plan_type'], ['premium', 'breeder']) &&
            $currentSubscription['status'] === 'active' &&
            ($currentSubscription['expires_at'] === null || strtotime($currentSubscription['expires_at']) > time())) {
            Response::error('Vous avez déjà un abonnement actif', 400);
        }
        
        try {
            // PRODUCTION SANS SDK : Utiliser un Payment Link statique (URLs directes)
            // Les Payment Links doivent être créés dans Stripe Dashboard
            // Configuration : Ajoutez les URLs dans .env (commence par https://buy.stripe.com/...)
            $session = $this->paymentService->getPaymentLinkUrl($planType, $billingCycle);
            
            // Option alternative : Créer un Payment Link dynamiquement (nécessite SDK)
            // Décommentez cette ligne si vous installez le SDK Stripe
            // $session = $this->paymentService->createSubscriptionSession($userId, $planType, $billingCycle);
            
            Response::success($session);
        } catch (Exception $e) {
            Logger::error('Failed to create payment link', [
                'user_id' => $userId,
                'plan_type' => $planType,
                'error' => $e->getMessage(),
            ]);
            Response::error($e->getMessage(), 500);
        }
    }
    
    /**
     * Webhook Stripe
     */
    public function webhook() {
        $payload = @file_get_contents('php://input');
        $signature = $_SERVER['HTTP_STRIPE_SIGNATURE'] ?? '';
        
        if (!$payload || !$signature) {
            Response::error('Payload ou signature manquante', 400);
        }
        
        try {
            $result = $this->paymentService->handleWebhook($payload, $signature);
            Response::success($result);
        } catch (Exception $e) {
            Logger::error('Stripe webhook error', [
                'error' => $e->getMessage(),
            ]);
            Response::error($e->getMessage(), 500);
        }
    }
    
    /**
     * Consommer un rewind (limite 3/jour pour premium, 0 pour free).
     * Le frontend appelle cet endpoint avant d'afficher le profil "rewind".
     */
    public function useRewind() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $check = $this->subscriptionService->checkAction($userId, 'rewind');
        if (!$check['allowed']) {
            $error = $check['error'] ?? [];
            $message = is_array($error) ? ($error['message'] ?? 'Rewind non disponible') : (string) $error;
            $upgradeMessage = is_array($error) ? ($error['upgrade_message'] ?? null) : null;
            Response::error($message, 429, [
                'upgrade_message' => $upgradeMessage,
                'upgrade_action' => $check['upgrade_action'] ?? 'upgrade_to_premium',
            ]);
        }
        
        $this->subscriptionService->incrementDailyCount($userId, 'rewinds');
        Response::success(['used' => true]);
    }

    /**
     * Annuler un abonnement
     */
    public function cancel() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $subscription = $this->subscriptionService->getActiveSubscription($userId);
        
        if (!$subscription || !in_array($subscription['plan_type'], ['premium', 'breeder'])) {
            Response::error('Aucun abonnement actif à annuler', 400);
        }
        
        if (!$subscription['stripe_subscription_id']) {
            Response::error('Abonnement non lié à Stripe', 400);
        }
        
        try {
            // SANS SDK : Impossible d'annuler directement via Stripe
            // L'annulation se fait via le webhook customer.subscription.deleted
            // ou manuellement dans Stripe Dashboard
            
            // Mettre à jour en base
            $this->db->query(
                "UPDATE subscriptions 
                 SET status = 'cancelled', updated_at = NOW()
                 WHERE id = ?",
                [$subscription['id']]
            );
            
            // Enregistrer l'annulation
            require_once __DIR__ . '/../services/PaymentMonitoringService.php';
            $monitoring = new PaymentMonitoringService();
            $data = json_decode(file_get_contents('php://input'), true);
            $monitoring->recordCancellation(
                $userId,
                $subscription['plan_type'],
                $data['reason'] ?? null,
                $data['feedback'] ?? null
            );
            
            // Invalider le cache
            CacheService::delete("subscription:active:{$userId}");
            
            Response::success([
                'message' => 'Abonnement annulé avec succès. Il restera actif jusqu\'à la fin de la période payée.',
            ]);
        } catch (Exception $e) {
            Logger::error('Failed to cancel subscription', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de l\'annulation: ' . $e->getMessage(), 500);
        }
    }
    
    /**
     * Obtenir les factures de l'utilisateur
     */
    public function getInvoices() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $invoices = $this->db->fetchAll(
            "SELECT * FROM invoices 
             WHERE user_id = ? 
             ORDER BY created_at DESC 
             LIMIT 50",
            [$userId]
        );
        
        Response::success($invoices);
    }
    
    /**
     * Vérifier si une action est autorisée (endpoint utilitaire)
     */
    public function checkAction() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!isset($data['action'])) {
            Response::error('action requise', 400);
        }
        
        $action = $data['action'];
        $context = $data['context'] ?? [];
        
        $result = $this->subscriptionService->checkAction($userId, $action, $context);
        
        Response::success($result);
    }
}

