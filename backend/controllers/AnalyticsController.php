<?php

require_once __DIR__ . '/../services/AnalyticsService.php';

class AnalyticsController {
    private $db;
    private $analyticsService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->analyticsService = new AnalyticsService();
    }

    /**
     * Récupère les statistiques d'usage (ADMIN ONLY)
     * GET /api/admin/analytics
     */
    public function getStats($params = []) {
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
            Response::error('Forbidden: Admin access required', 403);
        }

        $dateFrom = $_GET['date_from'] ?? null;
        $dateTo = $_GET['date_to'] ?? null;

        $stats = $this->analyticsService->getUsageStats($dateFrom, $dateTo);
        $userActivity = $this->analyticsService->getUserActivityStatus();
        $frequentErrors = $this->analyticsService->getFrequentErrors();

        Response::success([
            'usage_stats' => $stats,
            'user_activity' => $userActivity,
            'frequent_errors' => $frequentErrors
        ]);
    }
}

