<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service de monitoring des paiements et conversions
 * Logs des erreurs, métriques de conversion, suivi des annulations, alertes
 */
class PaymentMonitoringService {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Logger une erreur de paiement
     */
    public function logPaymentError($userId, $errorType, $errorMessage, $context = []) {
        try {
            $this->db->query(
                "INSERT INTO payment_errors (
                    user_id, error_type, error_message, context, created_at
                ) VALUES (?, ?, ?, ?, NOW())",
                [
                    $userId,
                    $errorType,
                    $errorMessage,
                    json_encode($context)
                ]
            );
            
            // Logger aussi dans les logs système
            Logger::error('Payment error logged', [
                'user_id' => $userId,
                'error_type' => $errorType,
                'error_message' => $errorMessage,
                'context' => $context
            ]);
            
            // Vérifier si on doit alerter
            $this->checkAndAlert($errorType, $errorMessage, $context);
            
        } catch (\Exception $e) {
            Logger::error('Failed to log payment error', [
                'error' => $e->getMessage(),
                'original_error' => $errorMessage
            ]);
        }
    }
    
    /**
     * Enregistrer une conversion (gratuit → premium)
     */
    public function recordConversion($userId, $fromPlan, $toPlan, $amount, $billingCycle = 'monthly') {
        try {
            $this->db->query(
                "INSERT INTO conversion_metrics (
                    user_id, from_plan, to_plan, amount, billing_cycle, converted_at
                ) VALUES (?, ?, ?, ?, ?, NOW())",
                [
                    $userId,
                    $fromPlan,
                    $toPlan,
                    $amount,
                    $billingCycle
                ]
            );
            
            Logger::info('Conversion recorded', [
                'user_id' => $userId,
                'from_plan' => $fromPlan,
                'to_plan' => $toPlan,
                'amount' => $amount
            ]);
            
        } catch (\Exception $e) {
            Logger::error('Failed to record conversion', [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }
    }
    
    /**
     * Enregistrer une annulation d'abonnement
     */
    public function recordCancellation($userId, $planType, $reason = null, $feedback = null) {
        try {
            $this->db->query(
                "INSERT INTO subscription_cancellations (
                    user_id, plan_type, reason, feedback, cancelled_at
                ) VALUES (?, ?, ?, ?, NOW())",
                [
                    $userId,
                    $planType,
                    $reason,
                    $feedback
                ]
            );
            
            Logger::info('Subscription cancellation recorded', [
                'user_id' => $userId,
                'plan_type' => $planType,
                'reason' => $reason
            ]);
            
        } catch (\Exception $e) {
            Logger::error('Failed to record cancellation', [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }
    }
    
    /**
     * Obtenir les métriques de conversion
     */
    public function getConversionMetrics($startDate = null, $endDate = null) {
        $whereClause = "1=1";
        $params = [];
        
        if ($startDate) {
            $whereClause .= " AND converted_at >= ?";
            $params[] = $startDate;
        }
        
        if ($endDate) {
            $whereClause .= " AND converted_at <= ?";
            $params[] = $endDate;
        }
        
        // Total conversions
        $totalConversions = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM conversion_metrics WHERE $whereClause",
            $params
        )['total'];
        
        // Conversions par plan
        $conversionsByPlan = $this->db->fetchAll(
            "SELECT to_plan, COUNT(*) as count, SUM(amount) as revenue
             FROM conversion_metrics 
             WHERE $whereClause
             GROUP BY to_plan",
            $params
        );
        
        // Taux de conversion (gratuit → premium)
        $freeToPremium = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM conversion_metrics 
             WHERE from_plan = 'free' AND to_plan = 'premium' AND $whereClause",
            $params
        )['count'];
        
        // Revenus totaux
        $totalRevenue = $this->db->fetchOne(
            "SELECT SUM(amount) as total FROM conversion_metrics WHERE $whereClause",
            $params
        )['total'] ?? 0;
        
        // Conversions par jour (derniers 30 jours)
        $dailyConversions = $this->db->fetchAll(
            "SELECT DATE(converted_at) as date, COUNT(*) as count, SUM(amount) as revenue
             FROM conversion_metrics 
             WHERE converted_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             GROUP BY DATE(converted_at)
             ORDER BY date DESC"
        );
        
        return [
            'total_conversions' => (int)$totalConversions,
            'conversions_by_plan' => $conversionsByPlan,
            'free_to_premium' => (int)$freeToPremium,
            'total_revenue' => (float)$totalRevenue,
            'daily_conversions' => $dailyConversions
        ];
    }
    
    /**
     * Obtenir les statistiques d'annulations
     */
    public function getCancellationStats($startDate = null, $endDate = null) {
        $whereClause = "1=1";
        $params = [];
        
        if ($startDate) {
            $whereClause .= " AND cancelled_at >= ?";
            $params[] = $startDate;
        }
        
        if ($endDate) {
            $whereClause .= " AND cancelled_at <= ?";
            $params[] = $endDate;
        }
        
        // Total annulations
        $totalCancellations = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM subscription_cancellations WHERE $whereClause",
            $params
        )['total'];
        
        // Annulations par plan
        $cancellationsByPlan = $this->db->fetchAll(
            "SELECT plan_type, COUNT(*) as count 
             FROM subscription_cancellations 
             WHERE $whereClause
             GROUP BY plan_type",
            $params
        );
        
        // Raisons d'annulation
        $cancellationReasons = $this->db->fetchAll(
            "SELECT reason, COUNT(*) as count 
             FROM subscription_cancellations 
             WHERE reason IS NOT NULL AND $whereClause
             GROUP BY reason
             ORDER BY count DESC",
            $params
        );
        
        // Taux d'annulation (derniers 30 jours)
        $recentCancellations = $this->db->fetchAll(
            "SELECT DATE(cancelled_at) as date, COUNT(*) as count
             FROM subscription_cancellations 
             WHERE cancelled_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
             GROUP BY DATE(cancelled_at)
             ORDER BY date DESC"
        );
        
        return [
            'total_cancellations' => (int)$totalCancellations,
            'cancellations_by_plan' => $cancellationsByPlan,
            'cancellation_reasons' => $cancellationReasons,
            'recent_cancellations' => $recentCancellations
        ];
    }
    
    /**
     * Obtenir les erreurs de paiement récentes
     */
    public function getPaymentErrors($limit = 50, $errorType = null) {
        $whereClause = "1=1";
        $params = [];
        
        if ($errorType) {
            $whereClause .= " AND error_type = ?";
            $params[] = $errorType;
        }
        
        $params[] = $limit;
        
        return $this->db->fetchAll(
            "SELECT * FROM payment_errors 
             WHERE $whereClause
             ORDER BY created_at DESC 
             LIMIT ?",
            $params
        );
    }
    
    /**
     * Obtenir les statistiques d'erreurs de paiement
     */
    public function getPaymentErrorStats($days = 7) {
        // Erreurs par type
        $errorsByType = $this->db->fetchAll(
            "SELECT error_type, COUNT(*) as count 
             FROM payment_errors 
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
             GROUP BY error_type
             ORDER BY count DESC",
            [$days]
        );
        
        // Erreurs par jour
        $dailyErrors = $this->db->fetchAll(
            "SELECT DATE(created_at) as date, COUNT(*) as count
             FROM payment_errors 
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
             GROUP BY DATE(created_at)
             ORDER BY date DESC",
            [$days]
        );
        
        // Taux d'erreur (erreurs / tentatives totales)
        // Note: Les tentatives totales devraient être trackées séparément
        $totalErrors = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM payment_errors 
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL ? DAY)",
            [$days]
        )['total'];
        
        return [
            'errors_by_type' => $errorsByType,
            'daily_errors' => $dailyErrors,
            'total_errors' => (int)$totalErrors
        ];
    }
    
    /**
     * Vérifier et envoyer une alerte si nécessaire
     */
    private function checkAndAlert($errorType, $errorMessage, $context) {
        // Vérifier le taux d'erreur récent
        $recentErrors = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM payment_errors 
             WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 HOUR)
             AND error_type = ?",
            [$errorType]
        )['count'];
        
        // Seuil d'alerte : 5 erreurs du même type en 1 heure
        if ($recentErrors >= 5) {
            $this->sendAlert([
                'type' => 'payment_error_threshold',
                'error_type' => $errorType,
                'error_count' => $recentErrors,
                'error_message' => $errorMessage,
                'context' => $context,
                'timestamp' => date('Y-m-d H:i:s')
            ]);
        }
    }
    
    /**
     * Envoyer une alerte
     */
    private function sendAlert($alert) {
        // Logger l'alerte
        Logger::error('Payment monitoring alert', $alert);
        
        // TODO: Intégrer avec système d'alertes (email, webhook, Slack, etc.)
        // Exemple:
        // - Envoyer un email à l'équipe
        // - Envoyer un webhook
        // - Envoyer à Slack/Discord
        // - Intégrer avec Sentry
    }
}

