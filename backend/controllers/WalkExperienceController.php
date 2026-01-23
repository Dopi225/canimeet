<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../services/WalkExperienceService.php';
require_once __DIR__ . '/../services/WalkSocialSignalsService.php';

/**
 * WalkExperienceController
 * Gère l'expérience utilisateur pour éviter les pièges UX
 */
class WalkExperienceController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Enregistre le feedback après une balade
     * POST /walk-experience/feedback
     * 
     * 🔥 PIÈGE 2 : Boucle de consolidation
     */
    public function saveFeedback($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            $data = $_POST;
        }

        $petId = $data['pet_id'] ?? null;
        $walkEventId = $data['walk_event_id'] ?? null;
        $walkStatusId = $data['walk_status_id'] ?? null;
        $metSomeone = isset($data['met_someone']) ? (bool)$data['met_someone'] : null;
        $feedbackNote = $data['feedback_note'] ?? null;

        if (!$petId) {
            Response::error('Pet ID required', 400);
        }

        try {
            $walkExperienceService = new WalkExperienceService();
            $success = $walkExperienceService->saveWalkFeedback(
                $userId,
                $petId,
                $walkEventId,
                $walkStatusId,
                $metSomeone,
                $feedbackNote
            );

            if ($success) {
                Response::success([
                    'message' => 'Feedback enregistré',
                    'met_someone' => $metSomeone
                ]);
            } else {
                Response::error('Erreur lors de l\'enregistrement du feedback', 500);
            }
        } catch (Exception $e) {
            Response::error('Erreur: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Récupère les statistiques d'activité pour une ville
     * GET /walk-experience/city-stats?city=Poitiers
     * 
     * 🔥 PIÈGE 3 : Transformer carte vide en normalité
     */
    public function getCityStats($params) {
        $city = $_GET['city'] ?? null;
        if (!$city) {
            Response::error('City parameter required', 400);
        }

        try {
            $walkExperienceService = new WalkExperienceService();
            $stats = $walkExperienceService->getCityActivityStats($city);
            Response::success($stats);
        } catch (Exception $e) {
            Response::error('Erreur: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Récupère le "premier bon souvenir" - moment de valeur rapide
     * GET /walk-experience/first-moment?city=Poitiers
     * 
     * 🔥 PIÈGE 7 : Premier bon souvenir
     */
    public function getFirstGoodMoment($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $city = $_GET['city'] ?? null;
        if (!$city) {
            Response::error('City parameter required', 400);
        }

        try {
            $walkExperienceService = new WalkExperienceService();
            $moment = $walkExperienceService->getFirstGoodMoment($userId, $city);
            Response::success($moment);
        } catch (Exception $e) {
            Response::error('Erreur: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Met à jour le signal social
     * POST /walk-experience/social-signal
     * 
     * 🔥 PIÈGE 1 : Signal social léger
     */
    public function updateSocialSignal($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            $data = $_POST;
        }

        $petId = $data['pet_id'] ?? null;
        $walkStatusId = $data['walk_status_id'] ?? null;
        $isOpenToChat = isset($data['is_open_to_chat']) ? (bool)$data['is_open_to_chat'] : false;
        $walkMood = $data['walk_mood'] ?? 'tranquille';

        if (!$petId || !$walkStatusId) {
            Response::error('Pet ID and walk_status_id required', 400);
        }

        // Valider walk_mood
        $validMoods = ['tranquille', 'sociable', 'sportif'];
        if (!in_array($walkMood, $validMoods)) {
            Response::error('Invalid walk_mood. Must be one of: ' . implode(', ', $validMoods), 400);
        }

        try {
            $socialSignalsService = new WalkSocialSignalsService();
            $success = $socialSignalsService->updateSocialSignal(
                $userId,
                $petId,
                $walkStatusId,
                $isOpenToChat,
                $walkMood
            );

            if ($success) {
                Response::success([
                    'message' => 'Signal social mis à jour',
                    'is_open_to_chat' => $isOpenToChat,
                    'walk_mood' => $walkMood
                ]);
            } else {
                Response::error('Erreur lors de la mise à jour du signal', 500);
            }
        } catch (Exception $e) {
            Response::error('Erreur: ' . $e->getMessage(), 500);
        }
    }

    /**
     * Marque la récompense GPS upgrade comme affichée
     * POST /walk-experience/gps-upgrade-reward
     * 
     * 🔥 PIÈGE 6 : Passage ville → GPS
     */
    public function markGpsUpgradeRewardShown($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            $data = $_POST;
        }

        $walkEventId = $data['walk_event_id'] ?? null;
        if (!$walkEventId) {
            Response::error('walk_event_id required', 400);
        }

        try {
            // Vérifier que l'événement appartient à l'utilisateur
            $event = $this->db->fetchOne(
                "SELECT id FROM walk_events WHERE id = ? AND user_id = ?",
                [$walkEventId, $userId]
            );

            if (!$event) {
                Response::error('Walk event not found', 404);
            }

            // Marquer la récompense comme affichée
            $this->db->query(
                "UPDATE walk_events SET gps_upgrade_reward_shown = 1 WHERE id = ?",
                [$walkEventId]
            );

            Response::success(['message' => 'Récompense marquée comme affichée']);
        } catch (Exception $e) {
            Response::error('Erreur: ' . $e->getMessage(), 500);
        }
    }
}
