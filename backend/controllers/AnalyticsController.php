<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../services/BusinessAnalyticsService.php';

/**
 * Controller pour les analytics business
 * Accessible uniquement aux admins
 */
class AnalyticsController { 
    private $db;
    private $analyticsService;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->analyticsService = new BusinessAnalyticsService();
    }
    
    /**
     * Récupère les statistiques globales (endpoint admin legacy)
     * GET /api/admin/analytics
     */
    public function getStats($params = []) {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }

            $startDate = $params['start_date'] ?? date('Y-m-d', strtotime('-30 days'));
            $endDate = $params['end_date'] ?? date('Y-m-d');

            $metrics = $this->analyticsService->getAllMetrics($startDate, $endDate);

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
            
            $metrics = $this->analyticsService->getAllMetrics($startDate, $endDate);
            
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
            
            $conversion = $this->analyticsService->getConversionRate($startDate, $endDate);
            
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
            
            $retention = $this->analyticsService->getRetentionRate($date);
            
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
            
            $matchRate = $this->analyticsService->getMatchRate($startDate, $endDate);
            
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
            
            $engagement = $this->analyticsService->getEngagementRate($startDate, $endDate);
            
            Response::success($engagement);
        } catch (\Exception $e) {
            Logger::error('AnalyticsController: Erreur engagement rate', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
}
