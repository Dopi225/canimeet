<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/ControllerHelper.php';

/**
 * WalkSocialController
 * Gère les fonctionnalités sociales autour des balades :
 * - Vues en temps réel (quand quelqu'un vous voit)
 * - Streaks de balades
 * - Badges de progression
 * - Statistiques sociales
 */
class WalkSocialController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Track une vue : quand quelqu'un voit un profil en balade
     * POST /walk-social/track-view
     */
    public function trackView($params) {
        $viewerUserId = $GLOBALS['current_user_id'] ?? null;
        if (!$viewerUserId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            $data = $_POST;
        }

        $viewedUserId = $data['viewed_user_id'] ?? null;
        $viewedPetId = $data['viewed_pet_id'] ?? null;
        $viewerPetId = $data['viewer_pet_id'] ?? null;

        if (!$viewedUserId || !$viewedPetId) {
            Response::error('viewed_user_id and viewed_pet_id are required', 400);
        }

        // Ne pas tracker si on se voit soi-même
        if ($viewerUserId == $viewedUserId) {
            Response::success(['tracked' => false, 'reason' => 'self_view']);
        }

        // Vérifier que le profil vu est bien en balade
        $walkStatus = $this->db->fetchOne(
            "SELECT id FROM walk_statuses 
             WHERE user_id = ? AND pet_id = ? AND status = 'walking_now'",
            [$viewedUserId, $viewedPetId]
        );

        if (!$walkStatus) {
            Response::success(['tracked' => false, 'reason' => 'not_walking']);
        }

        // Vérifier si on a déjà tracké cette vue aujourd'hui (éviter spam)
        $today = date('Y-m-d');
        $existingView = $this->db->fetchOne(
            "SELECT id FROM walk_views 
             WHERE viewer_user_id = ? 
               AND viewed_user_id = ? 
               AND viewed_pet_id = ? 
               AND DATE(viewed_at) = ?",
            [$viewerUserId, $viewedUserId, $viewedPetId, $today]
        );

        if ($existingView) {
            Response::success(['tracked' => false, 'reason' => 'already_tracked_today']);
        }

        // Enregistrer la vue
        try {
            $this->db->query(
                "INSERT INTO walk_views (
                    viewed_user_id, viewed_pet_id, viewer_user_id, viewer_pet_id, walk_status_id
                ) VALUES (?, ?, ?, ?, ?)",
                [
                    $viewedUserId,
                    $viewedPetId,
                    $viewerUserId,
                    $viewerPetId,
                    $walkStatus['id']
                ]
            );

            Response::success(['tracked' => true]);
        } catch (Exception $e) {
            Logger::error('WalkSocialController::trackView - Error', [
                'error' => $e->getMessage(),
                'viewer_user_id' => $viewerUserId,
                'viewed_user_id' => $viewedUserId
            ]);
            Response::error('Error tracking view', 500);
        }
    }

    /**
     * Récupère le compteur de vues pour l'utilisateur actuel
     * GET /walk-social/view-count
     */
    public function getViewCount($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        // Vérifier que l'animal appartient à l'utilisateur
        $pet = $this->db->fetchOne(
            "SELECT id FROM pets WHERE id = ? AND user_id = ?",
            [$petId, $userId]
        );
        if (!$pet) {
            Response::error('Pet not found or access denied', 404);
        }

        // Compter les vues aujourd'hui
        $today = date('Y-m-d');
        $todayCount = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM walk_views 
             WHERE viewed_user_id = ? AND viewed_pet_id = ? AND DATE(viewed_at) = ?",
            [$userId, $petId, $today]
        );

        // Compter les vues cette semaine
        $weekStart = date('Y-m-d', strtotime('monday this week'));
        $weekCount = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM walk_views 
             WHERE viewed_user_id = ? AND viewed_pet_id = ? AND DATE(viewed_at) >= ?",
            [$userId, $petId, $weekStart]
        );

        // Compter les vues totales
        $totalCount = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM walk_views 
             WHERE viewed_user_id = ? AND viewed_pet_id = ?",
            [$userId, $petId]
        );

        Response::success([
            'today' => (int)($todayCount['count'] ?? 0),
            'this_week' => (int)($weekCount['count'] ?? 0),
            'total' => (int)($totalCount['count'] ?? 0)
        ]);
    }

    /**
     * Récupère les notifications de vues non notifiées
     * GET /walk-social/view-notifications
     */
    public function getViewNotifications($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        // Récupérer les vues non notifiées des dernières 24h
        $since = date('Y-m-d H:i:s', strtotime('-24 hours'));
        $views = $this->db->fetchAll(
            "SELECT 
                wv.id,
                wv.viewer_user_id,
                wv.viewed_at,
                u.first_name,
                u.last_name,
                p.name as pet_name
             FROM walk_views wv
             JOIN users u ON wv.viewer_user_id = u.id
             LEFT JOIN pets p ON wv.viewer_pet_id = p.id
             WHERE wv.viewed_user_id = ? 
               AND wv.viewed_pet_id = ? 
               AND wv.is_notified = 0
               AND wv.viewed_at >= ?
             ORDER BY wv.viewed_at DESC
             LIMIT 10",
            [$userId, $petId, $since]
        );

        // Marquer comme notifiées
        if (!empty($views)) {
            $viewIds = array_column($views, 'id');
            $placeholders = implode(',', array_fill(0, count($viewIds), '?'));
            $this->db->query(
                "UPDATE walk_views SET is_notified = 1 WHERE id IN ($placeholders)",
                $viewIds
            );
        }

        Response::success($views);
    }

    /**
     * Récupère le streak actuel
     * GET /walk-social/streak
     */
    public function getStreak($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        // Récupérer ou créer le streak
        $streak = $this->db->fetchOne(
            "SELECT * FROM walk_streaks WHERE user_id = ? AND pet_id = ?",
            [$userId, $petId]
        );

        if (!$streak) {
            // Créer un streak initial
            $this->db->query(
                "INSERT INTO walk_streaks (user_id, pet_id) VALUES (?, ?)",
                [$userId, $petId]
            );
            $streak = $this->db->fetchOne(
                "SELECT * FROM walk_streaks WHERE user_id = ? AND pet_id = ?",
                [$userId, $petId]
            );
        }

        Response::success([
            'current_streak' => (int)($streak['current_streak'] ?? 0),
            'longest_streak' => (int)($streak['longest_streak'] ?? 0),
            'total_walks' => (int)($streak['total_walks'] ?? 0),
            'last_walk_date' => $streak['last_walk_date'],
            'streak_start_date' => $streak['streak_start_date']
        ]);
    }

    /**
     * Met à jour le streak après une balade
     * POST /walk-social/update-streak
     */
    public function updateStreak($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            $data = $_POST;
        }

        $petId = $data['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        $today = date('Y-m-d');
        
        // Récupérer ou créer le streak
        $streak = $this->db->fetchOne(
            "SELECT * FROM walk_streaks WHERE user_id = ? AND pet_id = ?",
            [$userId, $petId]
        );

        if (!$streak) {
            // Créer un streak initial
            $this->db->query(
                "INSERT INTO walk_streaks (user_id, pet_id, current_streak, longest_streak, total_walks, last_walk_date, streak_start_date) 
                 VALUES (?, ?, 1, 1, 1, ?, ?)",
                [$userId, $petId, $today, $today]
            );
            Response::success(['streak_updated' => true, 'new_streak' => 1]);
            return;
        }

        $lastWalkDate = $streak['last_walk_date'];
        $currentStreak = (int)($streak['current_streak'] ?? 0);
        $longestStreak = (int)($streak['longest_streak'] ?? 0);
        $totalWalks = (int)($streak['total_walks'] ?? 0);
        $streakStartDate = $streak['streak_start_date'];

        // Si dernière balade était hier, continuer le streak
        if ($lastWalkDate) {
            $yesterday = date('Y-m-d', strtotime('-1 day'));
            if ($lastWalkDate === $yesterday) {
                // Continuer le streak
                $newStreak = $currentStreak + 1;
                $newLongestStreak = max($longestStreak, $newStreak);
                
                $this->db->query(
                    "UPDATE walk_streaks 
                     SET current_streak = ?, 
                         longest_streak = ?, 
                         total_walks = total_walks + 1,
                         last_walk_date = ?,
                         updated_at = NOW()
                     WHERE user_id = ? AND pet_id = ?",
                    [$newStreak, $newLongestStreak, $today, $userId, $petId]
                );

                Response::success([
                    'streak_updated' => true,
                    'new_streak' => $newStreak,
                    'is_new_streak' => false
                ]);
                return;
            } elseif ($lastWalkDate === $today) {
                // Déjà une balade aujourd'hui, ne pas compter deux fois
                Response::success(['streak_updated' => false, 'reason' => 'already_counted_today']);
                return;
            }
        }

        // Nouveau streak (première balade ou streak cassé)
        $newStreak = 1;
        $newLongestStreak = max($longestStreak, 1);
        
        $this->db->query(
            "UPDATE walk_streaks 
             SET current_streak = ?, 
                 longest_streak = ?, 
                 total_walks = total_walks + 1,
                 last_walk_date = ?,
                 streak_start_date = ?,
                 updated_at = NOW()
             WHERE user_id = ? AND pet_id = ?",
            [$newStreak, $newLongestStreak, $today, $today, $userId, $petId]
        );

        Response::success([
            'streak_updated' => true,
            'new_streak' => $newStreak,
            'is_new_streak' => true
        ]);
    }

    /**
     * Récupère les badges obtenus
     * GET /walk-social/badges
     */
    public function getBadges($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        $badges = $this->db->fetchAll(
            "SELECT * FROM walk_badges 
             WHERE user_id = ? AND pet_id = ? 
             ORDER BY earned_at DESC",
            [$userId, $petId]
        );

        Response::success($badges);
    }

    /**
     * Récupère les statistiques sociales (balades dans la ville)
     * GET /walk-social/stats
     */
    public function getSocialStats($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer la ville de l'utilisateur
        $userLocation = $this->db->fetchOne(
            "SELECT city FROM locations WHERE user_id = ?",
            [$userId]
        );

        if (!$userLocation || !$userLocation['city']) {
            Response::success([
                'city' => null,
                'today_walks' => 0,
                'this_week_walks' => 0,
                'active_now' => 0
            ]);
        }

        $city = $userLocation['city'];
        $today = date('Y-m-d');
        $weekStart = date('Y-m-d', strtotime('monday this week'));

        // Compter les balades aujourd'hui dans la ville
        $todayWalks = $this->db->fetchOne(
            "SELECT COUNT(DISTINCT ws.id) as count
             FROM walk_statuses ws
             JOIN locations l ON ws.user_id = l.user_id
             WHERE l.city = ? 
               AND DATE(ws.start_time) = ? 
               AND ws.status = 'walking_now'",
            [$city, $today]
        );

        // Compter les balades cette semaine
        $weekWalks = $this->db->fetchOne(
            "SELECT COUNT(DISTINCT ws.id) as count
             FROM walk_statuses ws
             JOIN locations l ON ws.user_id = l.user_id
             WHERE l.city = ? 
               AND DATE(ws.start_time) >= ?",
            [$city, $weekStart]
        );

        // Compter les personnes actuellement en balade
        $activeNow = $this->db->fetchOne(
            "SELECT COUNT(DISTINCT ws.id) as count
             FROM walk_statuses ws
             JOIN locations l ON ws.user_id = l.user_id
             WHERE l.city = ? 
               AND ws.status = 'walking_now'",
            [$city]
        );

        Response::success([
            'city' => $city,
            'today_walks' => (int)($todayWalks['count'] ?? 0),
            'this_week_walks' => (int)($weekWalks['count'] ?? 0),
            'active_now' => (int)($activeNow['count'] ?? 0)
        ]);
    }

    /**
     * Récupère l'historique social (personnes croisées cette semaine)
     * GET /walk-social/social-history
     */
    public function getSocialHistory($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $_GET['pet_id'] ?? null;
        if (!$petId) {
            Response::error('pet_id is required', 400);
        }

        // Récupérer les personnes croisées cette semaine (vues réciproques ou likes)
        $weekStart = date('Y-m-d', strtotime('monday this week'));
        
        // Compter les vues uniques cette semaine
        $uniqueViews = $this->db->fetchOne(
            "SELECT COUNT(DISTINCT viewer_user_id) as count
             FROM walk_views
             WHERE viewed_user_id = ? 
               AND viewed_pet_id = ?
               AND DATE(viewed_at) >= ?",
            [$userId, $petId, $weekStart]
        );

        // Compter les likes échangés cette semaine (matches)
        $matchesThisWeek = $this->db->fetchOne(
            "SELECT COUNT(DISTINCT CASE 
                 WHEN l.from_pet_id = ? THEN l.to_pet_id
                 ELSE l.from_pet_id
             END) as count
             FROM likes l
             JOIN matches m ON (m.pet1_id = l.from_pet_id AND m.pet2_id = l.to_pet_id)
                OR (m.pet1_id = l.to_pet_id AND m.pet2_id = l.from_pet_id)
             WHERE (l.from_pet_id = ? OR l.to_pet_id = ?)
               AND DATE(m.created_at) >= ?",
            [$petId, $petId, $petId, $weekStart]
        );

        $peopleMet = max(
            (int)($uniqueViews['count'] ?? 0),
            (int)($matchesThisWeek['count'] ?? 0)
        );

        Response::success([
            'this_week' => $peopleMet,
            'week_start' => $weekStart
        ]);
    }

    /**
     * Vérifie si la zone est active (plus de 3 personnes en balade)
     * GET /walk-social/zone-active
     */
    public function isZoneActive($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer la position de l'utilisateur
        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
            [$userId]
        );

        if (!$userLocation) {
            Response::success(['is_active' => false, 'count' => 0]);
        }

        $city = $userLocation['city'] ?? null;

        if ($city) {
            // Compter les personnes en balade dans la même ville
            $count = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT ws.id) as count
                 FROM walk_statuses ws
                 JOIN locations l ON ws.user_id = l.user_id
                 WHERE l.city = ? 
                   AND ws.status = 'walking_now'
                   AND ws.user_id != ?",
                [$city, $userId]
            );
            $activeCount = (int)($count['count'] ?? 0);
        } else {
            // Fallback : compter toutes les personnes en balade (moins précis)
            $count = $this->db->fetchOne(
                "SELECT COUNT(*) as count
                 FROM walk_statuses
                 WHERE status = 'walking_now'
                   AND user_id != ?",
                [$userId]
            );
            $activeCount = (int)($count['count'] ?? 0);
        }

        Response::success([
            'is_active' => $activeCount >= 3,
            'count' => $activeCount
        ]);
    }
}

