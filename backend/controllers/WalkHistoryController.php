<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/ControllerHelper.php';

/**
 * WalkHistoryController
 * Phase 2: Gère l'historique des balades et le feedback post-balade
 * Phase 3: Ajout de méthodes pour récupérer l'historique complet
 */
class WalkHistoryController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Récupère l'historique des balades d'un utilisateur
     * Phase 3: Pour la page "Mes balades"
     */
    public function getHistory($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        try {
            $page = max(1, (int)($_GET['page'] ?? 1));
            $limit = max(1, min(100, (int)($_GET['limit'] ?? 20))); // Limiter à 100 max
            $offset = ($page - 1) * $limit;
            $petId = !empty($_GET['pet_id']) ? (int)$_GET['pet_id'] : null;

            $where = "wh.user_id = ?";
            $queryParams = [$userId];

            if ($petId) {
                // Vérifier que l'animal appartient à l'utilisateur
                $pet = $this->db->fetchOne(
                    "SELECT id FROM pets WHERE id = ? AND user_id = ?",
                    [$petId, $userId]
                );
                if (!$pet) {
                    Response::error('Pet not found or access denied', 404);
                }
                $where .= " AND wh.pet_id = ?";
                $queryParams[] = $petId;
            }

            // Récupérer les balades avec gestion d'erreurs
            try {
                $walks = $this->db->fetchAll(
                    "SELECT wh.*, 
                            p.name as pet_name, 
                            p.profile_picture_url as pet_picture
                     FROM walk_history wh
                     JOIN pets p ON wh.pet_id = p.id
                     WHERE $where
                     ORDER BY wh.start_time DESC
                     LIMIT ? OFFSET ?",
                    array_merge($queryParams, [$limit, $offset])
                );
            } catch (Exception $e) {
                Logger::error('WalkHistoryController::getHistory - Erreur récupération balades', [
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'error' => $e->getMessage()
                ]);
                $walks = [];
            }

            // Compter le total avec gestion d'erreurs
            try {
                $totalResult = $this->db->fetchOne(
                    "SELECT COUNT(*) as total FROM walk_history wh WHERE $where",
                    $queryParams
                );
                $total = (int)($totalResult['total'] ?? 0);
            } catch (Exception $e) {
                Logger::error('WalkHistoryController::getHistory - Erreur comptage total', [
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'error' => $e->getMessage()
                ]);
                $total = count($walks); // Fallback sur le nombre de résultats récupérés
            }

            // Calculer les statistiques avec gestion d'erreurs
            try {
                $stats = $this->db->fetchOne(
                    "SELECT 
                        COUNT(*) as total_walks,
                        COUNT(CASE WHEN feedback_rating = 'met_someone' THEN 1 END) as total_meetings,
                        AVG(TIMESTAMPDIFF(MINUTE, start_time, end_time)) as avg_duration_minutes
                     FROM walk_history
                     WHERE user_id = ?" . ($petId ? " AND pet_id = ?" : ""),
                    $petId ? [$userId, $petId] : [$userId]
                );
                
                // 🔥 PHASE 1 : Calculer le streak (jours consécutifs avec balade)
                $streakDays = 0;
                try {
                    // Récupérer toutes les dates uniques de balade (dernières 30 jours max pour performance)
                    $walkDates = $this->db->fetchAll(
                        "SELECT DISTINCT DATE(start_time) as walk_date
                         FROM walk_history
                         WHERE user_id = ?" . ($petId ? " AND pet_id = ?" : "") . "
                           AND start_time >= DATE_SUB(NOW(), INTERVAL 30 DAY)
                         ORDER BY walk_date DESC",
                        $petId ? [$userId, $petId] : [$userId]
                    );
                    
                    if (!empty($walkDates)) {
                        $today = date('Y-m-d');
                        $yesterday = date('Y-m-d', strtotime('-1 day'));
                        $currentDate = $today;
                        $streakDays = 0;
                        
                        // Vérifier si une balade a eu lieu aujourd'hui ou hier
                        $hasToday = false;
                        $hasYesterday = false;
                        foreach ($walkDates as $row) {
                            $walkDate = $row['walk_date'];
                            if ($walkDate === $today) {
                                $hasToday = true;
                            }
                            if ($walkDate === $yesterday) {
                                $hasYesterday = true;
                            }
                        }
                        
                        // Si balade aujourd'hui, commencer le streak à partir d'aujourd'hui
                        // Sinon, commencer à partir d'hier
                        if ($hasToday) {
                            $currentDate = $today;
                            $streakDays = 1;
                        } else if ($hasYesterday) {
                            $currentDate = $yesterday;
                            $streakDays = 1;
                        } else {
                            // Pas de balade récente, streak = 0
                            $streakDays = 0;
                        }
                        
                        // Compter les jours consécutifs en remontant
                        if ($streakDays > 0) {
                            $checkDate = date('Y-m-d', strtotime($currentDate . ' -1 day'));
                            foreach ($walkDates as $row) {
                                $walkDate = $row['walk_date'];
                                if ($walkDate === $checkDate) {
                                    $streakDays++;
                                    $checkDate = date('Y-m-d', strtotime($checkDate . ' -1 day'));
                                } else if ($walkDate < $checkDate) {
                                    // Gap trouvé, arrêter le streak
                                    break;
                                }
                            }
                        }
                    }
                } catch (Exception $e) {
                    // En cas d'erreur, streak = 0
                    Logger::warning('WalkHistoryController::getHistory - Erreur calcul streak', [
                        'user_id' => $userId,
                        'pet_id' => $petId,
                        'error' => $e->getMessage()
                    ]);
                    $streakDays = 0;
                }
                
                $stats['streak_days'] = $streakDays;
            } catch (Exception $e) {
                // En cas d'erreur, utiliser des valeurs par défaut
                Logger::error('WalkHistoryController::getHistory - Erreur calcul stats', [
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'error' => $e->getMessage()
                ]);
                $stats = [
                    'total_walks' => 0,
                    'total_meetings' => 0,
                    'avg_duration_minutes' => null,
                    'streak_days' => 0
                ];
            }

            // Structure de réponse standard : data = array des balades, meta.stats = statistiques
            // Response::success() va wrapper dans { success: true, data: ... }
            // Donc on passe directement la structure complète
            $responseData = [
                'data' => $walks ?: [], // Array des balades
                'meta' => [
                    'stats' => [
                        'total_walks' => (int)($stats['total_walks'] ?? 0),
                        'total_meetings' => (int)($stats['total_meetings'] ?? 0),
                        'avg_duration_minutes' => isset($stats['avg_duration_minutes']) && $stats['avg_duration_minutes'] !== null
                            ? round((float)$stats['avg_duration_minutes'], 1)
                            : null,
                        'streak_days' => (int)($stats['streak_days'] ?? 0),
                    ],
                    'pagination' => [
                        'page' => (int)$page,
                        'limit' => (int)$limit,
                        'total' => (int)$total,
                        'pages' => (int)ceil($total / max($limit, 1))
                    ]
                ]
            ];
            
            Response::success($responseData);
            
        } catch (Exception $e) {
            Logger::error('WalkHistoryController::getHistory - Erreur générale', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::error('Une erreur s\'est produite lors de la récupération de l\'historique', 500);
        }
    }

    /**
     * 🔥 PHASE 3 : Récupère les statistiques hebdomadaires avec gamification
     * GET /api/walk-history/weekly-stats
     */
    public function getWeeklyStats($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        try {
            $petId = !empty($_GET['pet_id']) ? (int)$_GET['pet_id'] : null;

            // Vérifier que l'animal appartient à l'utilisateur si spécifié
            if ($petId) {
                $pet = $this->db->fetchOne(
                    "SELECT id FROM pets WHERE id = ? AND user_id = ?",
                    [$petId, $userId]
                );
                if (!$pet) {
                    Response::error('Pet not found or access denied', 404);
                }
            }

            // Calculer le début de la semaine (lundi)
            $startOfWeek = date('Y-m-d', strtotime('monday this week'));
            $endOfWeek = date('Y-m-d', strtotime('sunday this week 23:59:59'));

            // Statistiques de la semaine actuelle
            $whereClause = "wh.user_id = ? AND wh.start_time >= ? AND wh.start_time <= ?";
            $queryParams = [$userId, $startOfWeek, $endOfWeek];
            
            if ($petId) {
                $whereClause .= " AND wh.pet_id = ?";
                $queryParams[] = $petId;
            }

            $currentWeekStats = $this->db->fetchOne(
                "SELECT 
                    COUNT(*) as total_walks,
                    COUNT(CASE WHEN feedback_rating = 'met_someone' THEN 1 END) as total_meetings,
                    AVG(TIMESTAMPDIFF(MINUTE, start_time, end_time)) as avg_duration_minutes,
                    SUM(TIMESTAMPDIFF(MINUTE, start_time, end_time)) as total_duration_minutes
                 FROM walk_history wh
                 WHERE $whereClause",
                $queryParams
            );

            // Statistiques de la semaine précédente (pour comparaison)
            $startOfLastWeek = date('Y-m-d', strtotime('monday last week'));
            $endOfLastWeek = date('Y-m-d', strtotime('sunday last week 23:59:59'));
            
            $lastWeekWhereClause = "wh.user_id = ? AND wh.start_time >= ? AND wh.start_time <= ?";
            $lastWeekParams = [$userId, $startOfLastWeek, $endOfLastWeek];
            
            if ($petId) {
                $lastWeekWhereClause .= " AND wh.pet_id = ?";
                $lastWeekParams[] = $petId;
            }

            $lastWeekStats = $this->db->fetchOne(
                "SELECT 
                    COUNT(*) as total_walks,
                    COUNT(CASE WHEN feedback_rating = 'met_someone' THEN 1 END) as total_meetings,
                    AVG(TIMESTAMPDIFF(MINUTE, start_time, end_time)) as avg_duration_minutes
                 FROM walk_history wh
                 WHERE $lastWeekWhereClause",
                $lastWeekParams
            );

            // Calculer les tendances
            $currentWalks = (int)($currentWeekStats['total_walks'] ?? 0);
            $lastWalks = (int)($lastWeekStats['total_walks'] ?? 0);
            $walksTrend = $lastWalks > 0 
                ? round((($currentWalks - $lastWalks) / $lastWalks) * 100, 1)
                : ($currentWalks > 0 ? 100 : 0);

            // Badges de réussite (gamification)
            $badges = [];
            $totalDuration = (float)($currentWeekStats['total_duration_minutes'] ?? 0);
            $totalDistanceKm = ($totalDuration / 60) * 4; // Approximation : 4km/h de marche moyenne

            if ($currentWalks >= 7) {
                $badges[] = ['id' => 'daily_walker', 'name' => 'Marcheur Quotidien', 'emoji' => '🚶', 'description' => '7+ balades cette semaine'];
            }
            if ($currentWalks >= 10) {
                $badges[] = ['id' => 'super_walker', 'name' => 'Super Marcheur', 'emoji' => '🏃', 'description' => '10+ balades cette semaine'];
            }
            if ($totalDistanceKm >= 10) {
                $badges[] = ['id' => 'explorer', 'name' => 'Explorateur', 'emoji' => '🗺️', 'description' => '10+ km parcourus'];
            }
            if ($currentWeekStats['total_meetings'] >= 3) {
                $badges[] = ['id' => 'social', 'name' => 'Social', 'emoji' => '💕', 'description' => '3+ rencontres cette semaine'];
            }
            if ($walksTrend > 20) {
                $badges[] = ['id' => 'improving', 'name' => 'En Progrès', 'emoji' => '📈', 'description' => '+20% vs semaine dernière'];
            }

            // Activité quotidienne de la semaine
            $dailyActivity = $this->db->fetchAll(
                "SELECT 
                    DATE(wh.start_time) as date,
                    COUNT(*) as walks_count,
                    SUM(TIMESTAMPDIFF(MINUTE, wh.start_time, wh.end_time)) as total_minutes
                 FROM walk_history wh
                 WHERE $whereClause
                 GROUP BY DATE(wh.start_time)
                 ORDER BY date ASC",
                $queryParams
            );

            // Remplir les jours sans activité avec 0
            $fullWeekActivity = [];
            $currentTimestamp = strtotime($startOfWeek);
            $endTimestamp = strtotime($endOfWeek);
            
            while ($currentTimestamp <= $endTimestamp) {
                $dateStr = date('Y-m-d', $currentTimestamp);
                $dayActivity = null;
                
                foreach ($dailyActivity as $activity) {
                    if ($activity['date'] === $dateStr) {
                        $dayActivity = $activity;
                        break;
                    }
                }
                
                if ($dayActivity) {
                    $fullWeekActivity[] = $dayActivity;
                } else {
                    $fullWeekActivity[] = [
                        'date' => $dateStr,
                        'walks_count' => 0,
                        'total_minutes' => 0
                    ];
                }
                
                $currentTimestamp = strtotime('+1 day', $currentTimestamp);
            }

            $responseData = [
                'current_week' => [
                    'start_date' => $startOfWeek,
                    'end_date' => $endOfWeek,
                    'total_walks' => $currentWalks,
                    'total_meetings' => (int)($currentWeekStats['total_meetings'] ?? 0),
                    'avg_duration_minutes' => isset($currentWeekStats['avg_duration_minutes']) && $currentWeekStats['avg_duration_minutes'] !== null
                        ? round((float)$currentWeekStats['avg_duration_minutes'], 1)
                        : null,
                    'total_duration_minutes' => round($totalDuration, 1),
                    'estimated_distance_km' => round($totalDistanceKm, 1),
                    'daily_activity' => $fullWeekActivity,
                ],
                'last_week' => [
                    'total_walks' => $lastWalks,
                    'total_meetings' => (int)($lastWeekStats['total_meetings'] ?? 0),
                    'avg_duration_minutes' => isset($lastWeekStats['avg_duration_minutes']) && $lastWeekStats['avg_duration_minutes'] !== null
                        ? round((float)$lastWeekStats['avg_duration_minutes'], 1)
                        : null,
                ],
                'trends' => [
                    'walks_trend' => $walksTrend,
                    'direction' => $walksTrend > 0 ? 'up' : ($walksTrend < 0 ? 'down' : 'stable'),
                ],
                'badges' => $badges,
            ];

            Response::success($responseData);

        } catch (Exception $e) {
            Logger::error('WalkHistoryController::getWeeklyStats - Erreur', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::error('Une erreur s\'est produite lors de la récupération des statistiques', 500);
        }
    }

    /**
     * Soumet un feedback pour une balade terminée
     */
    public function submitFeedback($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $walkHistoryId = ControllerHelper::validateId($params['id'] ?? null, 'walk_history_id');

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data) {
            Response::error('Invalid request data', 400);
        }

        $rating = $data['feedback_rating'] ?? null;
        $message = $data['feedback_message'] ?? null;

        // Valider le rating
        $validRatings = ['good', 'great', 'met_someone'];
        if (!$rating || !in_array($rating, $validRatings)) {
            Response::error('Invalid rating', 400);
        }

        // Vérifier que la balade appartient à l'utilisateur
        $walkHistory = $this->db->fetchOne(
            "SELECT id FROM walk_history WHERE id = ? AND user_id = ?",
            [$walkHistoryId, $userId]
        );

        if (!$walkHistory) {
            Response::error('Walk history not found or access denied', 404);
        }

        // Mettre à jour le feedback
        $this->db->query(
            "UPDATE walk_history SET 
                feedback_rating = ?,
                feedback_message = ?,
                feedback_submitted_at = NOW()
             WHERE id = ?",
            [
                $rating,
                $message ? trim($message) : null,
                $walkHistoryId
            ]
        );

        // Invalider le cache si nécessaire
        try {
            CacheService::invalidateNotifications($userId);
        } catch (Exception $e) {
            // Ne pas bloquer si l'invalidation échoue
            Logger::warning('Failed to invalidate cache after feedback', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
        }

        Response::success(['message' => 'Feedback submitted successfully']);
    }
}
