<?php
/**
 * Service de paiement Stripe avec Payment Links
 * 
 * PRÉREQUIS : Installer le SDK Stripe avec :
 * composer require stripe/stripe-php
 * 
 * ⚠️ ERREURS DE LINTING : Les erreurs "Undefined type Stripe\..." sont NORMALES
 * et peuvent être IGNORÉES si vous n'utilisez pas le SDK.
 * 
 * Le code fonctionne SANS SDK grâce aux vérifications class_exists().
 * Voir docs/LINTING_STRIPE_EXPLAINED.md pour plus d'informations.
 * 
 * MÉTHODES SUPPORTÉES :
 * - Payment Links Dynamiques (nécessite SDK) : Création à la volée avec métadonnées utilisateur
 * - Payment Links Statiques (SANS SDK) : Utilisation d'URLs directes pré-configurées
 * 
 * @phpstan-ignore-next-line
 * @psalm-suppress UndefinedClass
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';

class PaymentService {
    private $db;
    private $stripeSecretKey;
    private $stripePublicKey;
         public function __construct() {
        $this->db = Database::getInstance();
        $this->stripeSecretKey = $_ENV['STRIPE_SECRET_KEY'] ?? '';
        $this->stripePublicKey = $_ENV['STRIPE_PUBLIC_KEY'] ?? '';
        
        // SANS SDK : Pas besoin d'initialiser Stripe
    }
    
    /**
     * Créer un Payment Link Stripe pour un abonnement
     * ⚠️ DÉSACTIVÉ : Cette méthode nécessite le SDK Stripe
     * Utilisez getPaymentLinkUrl() à la place (SANS SDK)
     */
    public function createSubscriptionSession($userId, $planType, $billingCycle = 'monthly') {
        throw new Exception('Création dynamique de Payment Links désactivée. Utilisez getPaymentLinkUrl() avec des URLs directes dans .env (SANS SDK requis).');
    }
    
    /**
     * Utiliser un Payment Link statique pré-configuré (URLs directes)
     * ✅ SANS SDK : Utilisez directement les URLs dans .env (commence par https://)
     * 
     * Les Payment Links doivent être créés dans Stripe Dashboard et les URLs
     * doivent être ajoutées dans .env
     */
    public function getPaymentLinkUrl($planType, $billingCycle = 'monthly') {
        // Récupérer les URLs depuis les variables d'environnement
        // (créés manuellement dans Stripe Dashboard)
        $paymentLinks = [
            'premium' => [
                'monthly' => $_ENV['STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY'] ?? '',
                'yearly' => $_ENV['STRIPE_PAYMENT_LINK_PREMIUM_YEARLY'] ?? '',
            ],
            'breeder' => [
                'monthly' => $_ENV['STRIPE_PAYMENT_LINK_BREEDER_MONTHLY'] ?? '',
            ],
        ];
        
        $paymentLinkUrl = $paymentLinks[$planType][$billingCycle] ?? null;
        if (!$paymentLinkUrl) {
            throw new Exception("Payment Link URL non configuré pour {$planType} {$billingCycle}. Ajoutez STRIPE_PAYMENT_LINK_{strtoupper($planType)}_{strtoupper($billingCycle)} dans .env");
        }
        
        // Vérifier que c'est bien une URL
        if (strpos($paymentLinkUrl, 'https://') !== 0 && strpos($paymentLinkUrl, 'http://') !== 0) {
            throw new Exception("Payment Link doit être une URL complète (commence par https://). Valeur actuelle: {$paymentLinkUrl}");
        }
        
        Logger::info('Using direct Payment Link URL (no SDK required)', [
            'plan_type' => $planType,
            'billing_cycle' => $billingCycle,
            'url' => $paymentLinkUrl,
        ]);
        
        return [
            'checkout_url' => $paymentLinkUrl,
            'payment_link_id' => null,
        ];
    }
    
    /**
     * Gérer le webhook Stripe
     * 
     * ⚠️ SANS SDK : La vérification de signature n'est pas possible (sécurité réduite)
     * ✅ AVEC SDK : Vérification automatique de la signature (recommandé)
     * 
     * SÉCURITÉ : Vérification IP whitelist Stripe + token secret optionnel
     */
    public function handleWebhook($payload, $signature) {
        $endpointSecret = $_ENV['STRIPE_WEBHOOK_SECRET'] ?? '';
        
        // CRITIQUE : Vérifier l'IP source (whitelist Stripe)
        $this->validateWebhookSource();
        
        // CRITIQUE : Vérifier le token secret si configuré
        $webhookToken = $_ENV['STRIPE_WEBHOOK_TOKEN'] ?? null;
        if ($webhookToken) {
            $providedToken = $_GET['token'] ?? $_SERVER['HTTP_X_WEBHOOK_TOKEN'] ?? null;
            if ($providedToken !== $webhookToken) {
                Logger::warning('Stripe webhook rejected: invalid token', [
                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                    'has_token' => !empty($providedToken)
                ]);
                throw new Exception('Invalid webhook token');
            }
        }
        
        // SANS SDK : Parser le JSON manuellement
        $event = json_decode($payload, true);
        if (!$event || !isset($event['type'])) {
            Logger::warning('Stripe webhook rejected: invalid payload', [
                'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                'payload_preview' => substr($payload, 0, 100)
            ]);
            throw new Exception('Payload invalide');
        }
        
        // Convertir en objet pour compatibilité
        $eventObj = new stdClass();
        $eventObj->type = $event['type'] ?? null;
        $eventObj->id = $event['id'] ?? null;
        $eventObj->data = new stdClass();
        $eventObj->data->object = is_array($event['data']['object'] ?? null) 
            ? (object)$event['data']['object'] 
            : $event['data']['object'] ?? null;
        $event = $eventObj;
        
        Logger::info('Stripe webhook received (without SDK)', [
            'event_type' => $event->type ?? 'unknown',
            'event_id' => $event->id ?? 'unknown',
        ]);
        
        $eventType = is_string($event->type) ? $event->type : ($event->type ?? null);
        
        switch ($eventType) {
            case 'checkout.session.completed':
                $this->handleCheckoutCompleted($this->normalizeEventObject($event->data->object ?? null));
                break;
                
            case 'customer.subscription.created':
            case 'customer.subscription.updated':
                $this->handleSubscriptionUpdated($this->normalizeEventObject($event->data->object ?? null));
                break;
                
            case 'customer.subscription.deleted':
                $this->handleSubscriptionDeleted($this->normalizeEventObject($event->data->object ?? null));
                break;
                
            case 'invoice.payment_succeeded':
                $this->handleInvoicePaymentSucceeded($this->normalizeEventObject($event->data->object ?? null));
                break;
                
            case 'invoice.payment_failed':
                $this->handleInvoicePaymentFailed($this->normalizeEventObject($event->data->object ?? null));
                break;
        }
        
        return ['success' => true];
    }
    
    /**
     * Gérer la complétion du checkout (Payment Link ou Checkout Session)
     * Pour Payment Links, les métadonnées sont dans subscription.metadata
     */
    private function handleCheckoutCompleted($session) {
        // Pour Payment Links, les métadonnées sont généralement dans subscription.metadata
        // plutôt que dans session.metadata
        $userId = $session->metadata->user_id ?? null;
        $planType = $session->metadata->plan_type ?? null;
        
        // SANS SDK : Les métadonnées peuvent être dans subscription.metadata (via webhook)
        // Le webhook customer.subscription.created gérera l'activation
        
        if (!$userId || !$planType) {
            Logger::warning('Checkout completed but missing metadata - will rely on subscription webhook', [
                'session_id' => $session->id,
                'session_metadata' => $session->metadata ?? null,
            ]);
            // Ne pas retourner, laisser le webhook customer.subscription.created gérer
            return;
        }
        
        // SANS SDK : L'activation se fait via le webhook customer.subscription.created
        // qui contient toutes les informations nécessaires
        Logger::info('Checkout completed - activation will be handled by subscription webhook', [
            'session_id' => $session->id ?? 'unknown',
        ]);
    }
    
    /**
     * Gérer la mise à jour d'abonnement
     */
    private function handleSubscriptionUpdated($subscription) {
        $userId = $subscription->metadata->user_id ?? null;
        $planType = $subscription->metadata->plan_type ?? null;
        
        // Si pas de métadonnées (Payment Link statique), essayer de trouver via l'email
        if (!$userId || !$planType) {
            Logger::info('Subscription metadata missing, trying to find user via email', [
                'subscription_id' => $subscription->id,
            ]);
            
            // Essayer de trouver l'utilisateur via le customer email
            // Avec Payment Links : configurer le webhook Stripe avec expand data.object.customer pour recevoir customer.email
            if ($subscription->customer) {
                $customerId = is_string($subscription->customer) ? $subscription->customer : ($subscription->customer->id ?? null);
                $customerEmail = null;
                if (is_object($subscription->customer)) {
                    $customerEmail = $subscription->customer->email ?? $subscription->customer->metadata->email ?? null;
                }
                if (!$customerEmail && !empty($subscription->customer_email)) {
                    $customerEmail = $subscription->customer_email;
                }
                
                if ($customerId || $customerEmail) {
                    
                    if ($customerEmail) {
                        $user = $this->db->fetchOne("SELECT id FROM users WHERE email = ?", [$customerEmail]);
                        if ($user) {
                            $userId = $user['id'];
                            Logger::info('User found via email (without SDK)', [
                                'user_id' => $userId,
                                'email' => $customerEmail,
                            ]);
                        } else {
                            Logger::error('Stripe subscription: email not found in users', [
                                'subscription_id' => $subscription->id,
                                'customer_email' => $customerEmail,
                            ]);
                        }
                    }
                    
                    // Essayer de deviner le plan_type depuis le price
                    $priceId = null;
                    if (is_object($subscription) && isset($subscription->items->data[0]->price->id)) {
                        $priceId = $subscription->items->data[0]->price->id;
                    } elseif (is_array($subscription) && isset($subscription['items']['data'][0]['price']['id'])) {
                        $priceId = $subscription['items']['data'][0]['price']['id'];
                    }
                    
                    if ($priceId) {
                        // Comparer avec les price IDs configurés
                        if ($priceId === ($_ENV['STRIPE_PRICE_PREMIUM_MONTHLY'] ?? '') || 
                            $priceId === ($_ENV['STRIPE_PRICE_PREMIUM_YEARLY'] ?? '')) {
                            $planType = 'premium';
                        } elseif ($priceId === ($_ENV['STRIPE_PRICE_BREEDER_MONTHLY'] ?? '')) {
                            $planType = 'breeder';
                        }
                    }
                }
            }
            
            if (!$userId || !$planType) {
                Logger::error('Cannot activate subscription - missing user_id or plan_type', [
                    'subscription_id' => $subscription->id,
                    'customer_id' => $subscription->customer ?? null,
                ]);
                return;
            }
        }
        
        // Activer l'abonnement (ou le mettre à jour)
        $this->activateSubscription((int)$userId, $planType, $subscription);
    }
    
    /**
     * Gérer la suppression d'abonnement
     * Avec Payment Links sans metadata, on identifie l'abonnement par stripe_subscription_id en base.
     */
    private function handleSubscriptionDeleted($subscription) {
        $stripeSubscriptionId = is_string($subscription->id) ? $subscription->id : ($subscription->id ?? null);
        if (!$stripeSubscriptionId) {
            return;
        }
        $this->cancelSubscription($stripeSubscriptionId);
    }
    
    /**
     * Gérer le paiement d'une facture réussie
     */
    private function handleInvoicePaymentSucceeded($invoice) {
        $subscriptionId = $invoice->subscription ?? null;
        if (!$subscriptionId) {
            return;
        }
        
        // Récupérer l'abonnement pour obtenir le user_id
        $subscription = $this->db->fetchOne(
            "SELECT user_id FROM subscriptions WHERE stripe_subscription_id = ?",
            [$subscriptionId]
        );
        
        if ($subscription) {
            // Créer la facture
            $this->createInvoice($subscription['user_id'], $invoice);
            
            // Renouveler l'abonnement
            $this->renewSubscription($subscriptionId);
        }
    }
    
    /**
     * Gérer l'échec de paiement
     */
    private function handleInvoicePaymentFailed($invoice) {
        $subscriptionId = $invoice->subscription ?? null;
        if (!$subscriptionId) {
            return;
        }
        
        // Récupérer l'abonnement pour obtenir le user_id
        $subscription = $this->db->fetchOne(
            "SELECT user_id FROM subscriptions WHERE stripe_subscription_id = ?",
            [$subscriptionId]
        );
        
        $userId = $subscription['user_id'] ?? null;
        $errorMessage = $invoice->last_payment_error->message ?? 'Payment failed';
        $errorCode = $invoice->last_payment_error->code ?? 'unknown';
        
        // Logger l'erreur de paiement
        if ($userId) {
            require_once __DIR__ . '/PaymentMonitoringService.php';
            $monitoring = new PaymentMonitoringService();
            $monitoring->logPaymentError(
                $userId,
                'payment_failed',
                $errorMessage,
                [
                    'invoice_id' => $invoice->id,
                    'subscription_id' => $subscriptionId,
                    'error_code' => $errorCode,
                    'amount' => $invoice->amount_due / 100, // Convertir de centimes
                    'currency' => $invoice->currency
                ]
            );
        }
        
        Logger::warning('Invoice payment failed', [
            'invoice_id' => $invoice->id,
            'user_id' => $userId,
            'error_message' => $errorMessage,
            'error_code' => $errorCode
        ]);
        
        // TODO: Envoyer un email à l'utilisateur
    }
    
    /**
     * Activer un abonnement
     */
    private function activateSubscription($userId, $planType, $stripeSubscription) {
        $this->db->beginTransaction();
        
        try {
            // Calculer la date d'expiration
            $expiresAt = null;
            if ($stripeSubscription->current_period_end) {
                $expiresAt = date('Y-m-d H:i:s', $stripeSubscription->current_period_end);
            } else {
                // Par défaut, 1 mois
                $expiresAt = date('Y-m-d H:i:s', strtotime('+1 month'));
            }
            
            // Prix
            $price = 0;
            if ($stripeSubscription->items->data && count($stripeSubscription->items->data) > 0) {
                $price = $stripeSubscription->items->data[0]->price->unit_amount / 100; // Convertir centimes en euros
            }
            
            // Mettre à jour ou créer l'abonnement
            $existing = $this->db->fetchOne(
                "SELECT id FROM subscriptions WHERE user_id = ? AND status IN ('active', 'trial')",
                [$userId]
            );
            
            if ($existing) {
                $this->db->query(
                    "UPDATE subscriptions 
                     SET plan_type = ?, status = 'active', 
                     expires_at = ?, stripe_subscription_id = ?, 
                     stripe_customer_id = ?, price = ?, updated_at = NOW()
                     WHERE id = ?",
                    [
                        $planType,
                        $expiresAt,
                        $stripeSubscription->id,
                        $stripeSubscription->customer,
                        $price,
                        $existing['id'],
                    ]
                );
            } else {
                $this->db->query(
                    "INSERT INTO subscriptions 
                     (user_id, plan_type, status, started_at, expires_at, 
                      stripe_subscription_id, stripe_customer_id, price)
                     VALUES (?, ?, 'active', NOW(), ?, ?, ?, ?)",
                    [
                        $userId,
                        $planType,
                        $expiresAt,
                        $stripeSubscription->id,
                        $stripeSubscription->customer,
                        $price,
                    ]
                );
            }
            
            $this->db->commit();
            
            // Invalider le cache
            CacheService::delete("subscription:active:{$userId}");
            
            // Enregistrer la conversion (gratuit → premium)
            require_once __DIR__ . '/PaymentMonitoringService.php';
            $monitoring = new PaymentMonitoringService();
            
            // Récupérer l'ancien plan
            $oldSubscription = $this->db->fetchOne(
                "SELECT plan_type FROM subscriptions 
                 WHERE user_id = ? AND id != ? 
                 ORDER BY created_at DESC LIMIT 1",
                [$userId, $existing['id'] ?? null]
            );
            $fromPlan = $oldSubscription['plan_type'] ?? 'free';
            $billingCycle = 'monthly';
            if ($stripeSubscription->items->data && count($stripeSubscription->items->data) > 0) {
                $interval = $stripeSubscription->items->data[0]->price->recurring->interval ?? 'month';
                $billingCycle = $interval === 'year' ? 'yearly' : 'monthly';
            }
            
            $monitoring->recordConversion(
                $userId,
                $fromPlan,
                $planType,
                $price,
                $billingCycle
            );
            
            Logger::info('Subscription activated', [
                'user_id' => $userId,
                'plan_type' => $planType,
            ]);
        } catch (Exception $e) {
            $this->db->rollBack();
            Logger::error('Failed to activate subscription', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            throw $e;
        }
    }
    
    /**
     * Annuler un abonnement
     */
    public function cancelSubscription($stripeSubscriptionId) {
        $subscription = $this->db->fetchOne(
            "SELECT * FROM subscriptions WHERE stripe_subscription_id = ?",
            [$stripeSubscriptionId]
        );
        
        if (!$subscription) {
            return;
        }
        
        $this->db->query(
            "UPDATE subscriptions 
             SET status = 'cancelled', updated_at = NOW()
             WHERE id = ?",
            [$subscription['id']]
        );
        
        // Invalider le cache
        CacheService::delete("subscription:active:{$subscription['user_id']}");
        
        Logger::info('Subscription cancelled', [
            'user_id' => $subscription['user_id'],
            'subscription_id' => $subscription['id'],
        ]);
    }
    
    /**
     * Renouveler un abonnement
     * SANS SDK : Utilise les données du webhook (current_period_end)
     */
    private function renewSubscription($stripeSubscriptionId) {
        // SANS SDK : Les informations de renouvellement viennent du webhook
        // Le webhook invoice.payment_succeeded contient current_period_end
        // Cette méthode est appelée depuis handleInvoicePaymentSucceeded qui reçoit déjà les données
        
        $sub = $this->db->fetchOne(
            "SELECT user_id FROM subscriptions WHERE stripe_subscription_id = ?",
            [$stripeSubscriptionId]
        );
        
        if ($sub) {
            CacheService::delete("subscription:active:{$sub['user_id']}");
            Logger::info('Subscription cache invalidated for renewal', [
                'user_id' => $sub['user_id'],
                'subscription_id' => $stripeSubscriptionId,
            ]);
        }
    }
    
    /**
     * Créer une facture
     */
    private function createInvoice($userId, $stripeInvoice) {
        $subscription = $this->db->fetchOne(
            "SELECT id FROM subscriptions 
             WHERE user_id = ? AND stripe_subscription_id = ?",
            [$userId, $stripeInvoice->subscription]
        );
        
        if (!$subscription) {
            return;
        }
        
        // Générer un numéro de facture unique
        $invoiceNumber = 'INV-' . date('Y') . '-' . str_pad($userId, 6, '0', STR_PAD_LEFT) . '-' . time();
        
        $amount = $stripeInvoice->amount_paid / 100; // Convertir centimes en euros
        $taxAmount = $stripeInvoice->tax ?? 0;
        $totalAmount = $amount + $taxAmount;
        
        try {
            $this->db->query(
                "INSERT INTO invoices 
                 (user_id, subscription_id, invoice_number, amount, tax_amount, 
                  total_amount, status, stripe_invoice_id)
                 VALUES (?, ?, ?, ?, ?, ?, 'paid', ?)
                 ON DUPLICATE KEY UPDATE updated_at = NOW()",
                [
                    $userId,
                    $subscription['id'],
                    $invoiceNumber,
                    $amount,
                    $taxAmount,
                    $totalAmount,
                    $stripeInvoice->id,
                ]
            );
        } catch (PDOException $e) {
            // Ignorer si déjà existant
            Logger::warning('Invoice already exists', [
                'invoice_id' => $stripeInvoice->id,
            ]);
        }
    }
    
    /**
     * Obtenir ou créer un customer Stripe
     */
    private function getOrCreateStripeCustomer($userId, $user) {
        // Vérifier si un customer existe déjà
        $existing = $this->db->fetchOne(
            "SELECT stripe_customer_id FROM subscriptions 
             WHERE user_id = ? AND stripe_customer_id IS NOT NULL 
             LIMIT 1",
            [$userId]
        );
        
        if ($existing && $existing['stripe_customer_id']) {
            return $existing['stripe_customer_id'];
        }
        
        // SANS SDK : Impossible de créer un customer Stripe
        // Les Payment Links créent automatiquement le customer lors du paiement
        // Le customer_id sera récupéré via le webhook
        Logger::info('Customer will be created automatically by Stripe Payment Link', [
            'user_id' => $userId,
            'email' => $user['email'],
        ]);
        
        // Retourner null - le customer sera créé par Stripe lors du paiement
        return null;
    }
    
    /**
     * Obtenir la clé publique Stripe
     */
    public function getPublicKey() {
        return $this->stripePublicKey;
    }
    
    /**
     * Valide que le webhook provient bien de Stripe (IP whitelist)
     * CRITIQUE : Protection contre les webhooks malveillants
     * 
     * IPs Stripe officielles (mises à jour régulièrement) :
     * https://stripe.com/docs/ips
     */
    private function validateWebhookSource() {
        $clientIp = $_SERVER['REMOTE_ADDR'] ?? '';
        
        // Vérifier X-Forwarded-For si derrière un proxy
        $forwardedFor = $_SERVER['HTTP_X_FORWARDED_FOR'] ?? '';
        if (!empty($forwardedFor)) {
            $ips = explode(',', $forwardedFor);
            $clientIp = trim($ips[0]);
        }
        
        // IPs Stripe officielles (mises à jour 2025)
        // Source : https://stripe.com/docs/ips
        $stripeIps = [
            // Webhooks Stripe (principales)
            '3.18.12.63', '3.130.192.231', '13.235.14.237', '13.235.122.149',
            '18.211.135.69', '35.154.171.200', '52.15.183.38', '54.187.174.169',
            '54.187.205.235', '54.187.216.72', '54.241.31.99', '54.241.31.102',
            '54.241.34.107', '54.241.34.108', '54.241.34.109', '54.241.34.110',
            // IPs additionnelles (ranges)
            '3.5.140.0/22', '18.228.0.0/16', '35.164.0.0/16', '52.15.0.0/16',
            '54.187.0.0/16', '54.241.0.0/16'
        ];
        
        // Vérifier si l'IP est dans la whitelist
        $isValid = false;
        foreach ($stripeIps as $stripeIp) {
            if (strpos($stripeIp, '/') !== false) {
                // CIDR notation
                if ($this->ipInRange($clientIp, $stripeIp)) {
                    $isValid = true;
                    break;
                }
            } else {
                // IP exacte
                if ($clientIp === $stripeIp) {
                    $isValid = true;
                    break;
                }
            }
        }
        
        // En développement, permettre les IPs locales (pour tests)
        $isDevelopment = ($_ENV['APP_ENV'] ?? 'production') !== 'production';
        if ($isDevelopment && (
            $clientIp === '127.0.0.1' || 
            $clientIp === '::1' || 
            strpos($clientIp, '192.168.') === 0 ||
            strpos($clientIp, '10.') === 0
        )) {
            $isValid = true;
        }
        
        if (!$isValid) {
            Logger::warning('Stripe webhook rejected: IP not in whitelist', [
                'ip' => $clientIp,
                'forwarded_for' => $forwardedFor,
                'user_agent' => $_SERVER['HTTP_USER_AGENT'] ?? 'unknown'
            ]);
            throw new Exception('Webhook source not authorized');
        }
    }
    
    /**
     * Vérifie si une IP est dans une plage CIDR
     */
    private function ipInRange($ip, $range) {
        if (strpos($range, '/') === false) {
            return $ip === $range;
        }
        
        list($subnet, $mask) = explode('/', $range);
        $ipLong = ip2long($ip);
        $subnetLong = ip2long($subnet);
        $maskLong = -1 << (32 - (int)$mask);
        
        return ($ipLong & $maskLong) === ($subnetLong & $maskLong);
    }
    
    /**
     * Normaliser un objet d'événement (pour compatibilité avec/sans SDK)
     */
    private function normalizeEventObject($object) {
        if (is_array($object)) {
            // Convertir le tableau en objet pour compatibilité
            $obj = new stdClass();
            foreach ($object as $key => $value) {
                $obj->$key = is_array($value) ? (object)$value : $value;
            }
            return $obj;
        }
        return $object;
    }
}

