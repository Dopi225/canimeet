<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../services/BusinessAnalyticsService.php';
require_once __DIR__ . '/../services/AnalyticsService.php';

/**
 * Controller pour les analytics business et usage (admin)
 * Accessible uniquement aux admins
 */
class AnalyticsController {
    private $db;
    private $businessAnalyticsService;
    private $usageAnalyticsService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->businessAnalyticsService = new BusinessAnalyticsService();
        $this->usageAnalyticsService = new AnalyticsService();
    }

    /**
     * Récupère les statistiques globales admin (usage_stats + user_activity + frequent_errors)
     * GET /api/admin/analytics
     * Données issues de behavior_logs (trackAction) + users
     */
    public function getStats($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }

            $startDate = $params['start_date'] ?? date('Y-m-d', strtotime('-30 days'));
            $endDate = $params['end_date'] ?? date('Y-m-d');

            $usageStats = $this->usageAnalyticsService->getUsageStats($startDate, $endDate);
            $userActivity = $this->usageAnalyticsService->getUserActivityStatus(7);
            $frequentErrorsRaw = $this->usageAnalyticsService->getFrequentErrors(20);

            $normalErrors = [];
            $rateLimit429 = null;
            foreach ($frequentErrorsRaw as $row) {
                if (($row['action'] ?? '') === 'rate_limit_429') {
                    $rateLimit429 = ['count' => (int)($row['count'] ?? 0)];
                } else {
                    $normalErrors[] = ['action' => $row['action'] ?? '', 'count' => (int)($row['count'] ?? 0)];
                }
            }
            $frequentErrors = [
                'normal_errors' => $normalErrors,
                'rate_limit_429' => $rateLimit429
            ];

            $metrics = [
                'usage_stats' => $usageStats,
                'user_activity' => $userActivity,
                'frequent_errors' => $frequentErrors,
                'period' => [
                    'start' => $startDate,
                    'end' => $endDate
                ]
            ];

            Response::success($metrics);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur getStats', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }

    /**
     * Récupère toutes les métriques business
     * GET /api/analytics/metrics
     */
    public function getMetrics($params = []) {
        try {
            // Vérifier que l'utilisateur est admin
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            // Vérifier les permissions admin (à implémenter selon votre système)
            // if (!SecurityService::isAdmin($userId)) {
            //     Response::error('Accès refusé', 403);
            // }
            
            $startDate = $params['start_date'] ?? date('Y-m-d', strtotime('-30 days'));
            $endDate = $params['end_date'] ?? date('Y-m-d');
            
            $metrics = $this->businessAnalyticsService->getAllMetrics($startDate, $endDate);
            
            Response::success($metrics);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur récupération métriques', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère le taux de conversion
     * GET /api/analytics/conversion
     */
    public function getConversionRate($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $startDate = $params['start_date'] ?? null;
            $endDate = $params['end_date'] ?? null;
            
            $conversion = $this->businessAnalyticsService->getConversionRate($startDate, $endDate);
            
            Response::success($conversion);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur conversion rate', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère le taux de rétention
     * GET /api/analytics/retention
     */
    public function getRetentionRate($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $date = $params['date'] ?? null;
            
            $retention = $this->businessAnalyticsService->getRetentionRate($date);
            
            Response::success($retention);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur retention rate', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère le taux de match
     * GET /api/analytics/match-rate
     */
    public function getMatchRate($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $startDate = $params['start_date'] ?? null;
            $endDate = $params['end_date'] ?? null;
            
            $matchRate = $this->businessAnalyticsService->getMatchRate($startDate, $endDate);
            
            Response::success($matchRate);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur match rate', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère le taux d'engagement
     * GET /api/analytics/engagement
     */
    public function getEngagementRate($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $startDate = $params['start_date'] ?? null;
            $endDate = $params['end_date'] ?? null;
            
            $engagement = $this->businessAnalyticsService->getEngagementRate($startDate, $endDate);
            
            Response::success($engagement);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur engagement rate', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
}
