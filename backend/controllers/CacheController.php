<?php
/**
 * Contrôleur pour les statistiques et la gestion du cache
 * 
 * @package Controllers
 */

require_once __DIR__ . '/../core/CacheService.php';

class CacheController {
    /**
     * Récupère les statistiques du cache
     * GET /api/cache/stats
     * 
     * Nécessite les droits admin
     */
    public function getStats() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        // Vérifier les droits admin (aligné sur Middleware::admin et reste du backend)
        $user = Database::getInstance()->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );
        
        if (!$user || $user['role'] !== 'admin') {
            Response::error('Forbidden - Admin access required', 403);
        }
        
        $stats = CacheService::getStats();
        
        Response::success($stats);
    }
}

