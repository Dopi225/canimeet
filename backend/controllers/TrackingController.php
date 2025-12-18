<?php
/**
 * PHASE 1 – Tracking produit (auth requis)
 *
 * RÈGLES:
 * - Accessible UNIQUEMENT si PHASE_1=true
 * - Ne doit jamais casser l'existant (nouvelle route)
 * - Écrit dans behavior_logs via AnalyticsService (pas de changement DB)
 */

require_once __DIR__ . '/../services/AnalyticsService.php';

class TrackingController {
    /**
     * POST /api/tracking
     * Body: { event: "premium_clicks" | ... }
     */
    public function track() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // PHASE 1 only (ne pas modifier le comportement hors Phase 1)
        if (!defined('PHASE_1') || PHASE_1 !== true) {
            Response::error('Not found', 404);
        }

        $payload = json_decode(file_get_contents('php://input'), true);
        if (!$payload || !is_array($payload)) {
            Response::error('Invalid request data', 400);
        }

        $payload = Validator::sanitizeInput($payload);
        $event = isset($payload['event']) ? trim((string)$payload['event']) : '';
        if ($event === '') {
            Response::error('event is required', 400);
        }

        // Whitelist stricte Phase 1
        $allowed = [
            'profiles_shown',
            'local_profiles_shown',
            'likes_sent',
            'matches_created',
            'premium_clicks',
        ];
        if (!in_array($event, $allowed, true)) {
            Response::error('Invalid event', 400);
        }

        try {
            $analytics = new AnalyticsService();
            $analytics->trackAction($userId, $event);
        } catch (Exception $e) {
            // Ne jamais impacter l'UX : on répond OK même si tracking échoue
        }

        Response::success(['tracked' => true]);
    }
}


