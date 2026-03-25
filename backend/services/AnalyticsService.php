<?php
/**
 * Service d'analyse comportementale (ADMIN ONLY)
 * Collecte silencieuse des données d'usage sans impact UX
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

class AnalyticsService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Enregistre une action utilisateur (collecte silencieuse)
     * Ne doit jamais bloquer ou ralentir l'application
     */
    public function trackAction($userId, $action, $metadata = []) {
        if (!$userId) {
            return; // Ignorer si pas d'utilisateur
        }

        try {
            // Collecte asynchrone : ne pas bloquer si erreur
            // Vérifier si la colonne metadata existe, sinon utiliser action uniquement
            try {
                $this->db->query(
                    "INSERT INTO behavior_logs (user_id, action, ip_address, success, created_at) 
                     VALUES (?, ?, ?, 1, NOW())",
                    [
                        $userId,
                        $action,
                        $_SERVER['REMOTE_ADDR'] ?? null
                    ]
                );
            } catch (Exception $e) {
                // Si erreur de colonne, essayer sans metadata
                $this->db->query(
                    "INSERT INTO behavior_logs (user_id, action, ip_address, success, created_at) 
                     VALUES (?, ?, ?, 1, NOW())",
                    [
                        $userId,
                        $action,
                        $_SERVER['REMOTE_ADDR'] ?? null
                    ]
                );
            }
        } catch (Exception $e) {
            // Ignorer silencieusement - ne pas impacter l'UX
            // Logger uniquement en mode debug (éviter erreur "Undefined constant" si non défini)
            if (defined('APP_DEBUG') && constant('APP_DEBUG')) {
                Logger::warning('AnalyticsService::trackAction - Failed', [
                    'error' => $e->getMessage(),
                    'action' => $action
                ]);
            }
        }
    }

    /**
     * Récupère les statistiques d'usage intelligentes et détaillées (ADMIN ONLY)
     */
    public function getUsageStats($dateFrom = null, $dateTo = null) {
        $dateFrom = $dateFrom ?: date('Y-m-d', strtotime('-30 days'));
        $dateTo = $dateTo ?: date('Y-m-d');

        $stats = [
            'total_actions' => 0,
            'unique_users' => 0,
            'actions_by_type' => [],
            'daily_activity' => [],
            'top_features' => [],
            'error_rate' => 0,
            'retention_data' => [],
            'funnels' => [],
            'user_engagement' => [],
            'peak_hours' => [],
            'conversion_rates' => [],
            'trends' => []
        ];

        try {
            // Total d'actions
            $total = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['total_actions'] = $total['total'] ?? 0;

            // Utilisateurs uniques
            $unique = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT user_id) as total FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ? AND user_id IS NOT NULL",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['unique_users'] = $unique['total'] ?? 0;

            // Actions par type (top 20)
            $actionsByType = $this->db->fetchAll(
                "SELECT action, COUNT(*) as count 
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?
                 GROUP BY action 
                 ORDER BY count DESC 
                 LIMIT 20",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['actions_by_type'] = $actionsByType;

            // Activité quotidienne avec tendance
            $daily = $this->db->fetchAll(
                "SELECT DATE(created_at) as date, COUNT(*) as count,
                        COUNT(DISTINCT user_id) as unique_users
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?
                 GROUP BY DATE(created_at) 
                 ORDER BY date ASC",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['daily_activity'] = $daily;

            // Calculer les tendances (croissance/décroissance)
            if (count($daily) >= 2) {
                $firstWeek = array_slice($daily, 0, min(7, count($daily)));
                $lastWeek = array_slice($daily, -min(7, count($daily)));
                $firstAvg = array_sum(array_column($firstWeek, 'count')) / count($firstWeek);
                $lastAvg = array_sum(array_column($lastWeek, 'count')) / count($lastWeek);
                $trend = $lastAvg > 0 ? round((($lastAvg - $firstAvg) / $firstAvg) * 100, 1) : 0;
                $stats['trends'] = [
                    'growth_rate' => $trend,
                    'direction' => $trend > 0 ? 'up' : ($trend < 0 ? 'down' : 'stable'),
                    'first_week_avg' => round($firstAvg, 1),
                    'last_week_avg' => round($lastAvg, 1)
                ];
            }

            // HOTFIX 2025-12-11: Top fonctionnalités avec pourcentages (exclure rate_limit_429)
            $topFeatures = $this->db->fetchAll(
                "SELECT action, COUNT(*) as count 
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?
                   AND action IN ('like', 'message_sent', 'activity_created', 'activity_joined', 'pet_active_changed')
                   AND action != 'rate_limit_429'
                 GROUP BY action 
                 ORDER BY count DESC",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            // Ajouter les pourcentages
            $totalFeatures = array_sum(array_column($topFeatures, 'count'));
            foreach ($topFeatures as &$feature) {
                $feature['percentage'] = $totalFeatures > 0 
                    ? round(($feature['count'] / $totalFeatures) * 100, 1) 
                    : 0;
            }
            unset($feature);
            $stats['top_features'] = $topFeatures;
            
            // HOTFIX 2025-12-11: Tendances 429 (rate limit errors)
            $rateLimit429 = $this->db->fetchAll(
                "SELECT DATE(created_at) as date, COUNT(*) as count
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?
                   AND action = 'rate_limit_429'
                 GROUP BY DATE(created_at)
                 ORDER BY date ASC",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['rate_limit_429_trends'] = $rateLimit429;
            $stats['rate_limit_429_total'] = array_sum(array_column($rateLimit429, 'count'));

            // Taux d'erreurs
            $errors = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ? AND success = 0",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $errorCount = $errors['total'] ?? 0;
            $stats['error_rate'] = $stats['total_actions'] > 0 
                ? round(($errorCount / $stats['total_actions']) * 100, 2) 
                : 0;

            // Données de rétention (utilisateurs actifs par jour)
            $retention = $this->db->fetchAll(
                "SELECT DATE(created_at) as date, COUNT(DISTINCT user_id) as active_users 
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ? AND user_id IS NOT NULL
                 GROUP BY DATE(created_at) 
                 ORDER BY date ASC",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['retention_data'] = $retention;

            // 🔥 ANALYTICS INTELLIGENT : Funnels (inscription → premier like → premier message)
            $funnels = $this->db->fetchAll(
                "SELECT 
                    COUNT(DISTINCT u.id) as registered_users,
                    COUNT(DISTINCT CASE WHEN l.id IS NOT NULL THEN u.id END) as users_with_likes,
                    COUNT(DISTINCT CASE WHEN m.id IS NOT NULL THEN u.id END) as users_with_messages,
                    COUNT(DISTINCT CASE WHEN a.id IS NOT NULL THEN u.id END) as users_with_activities
                 FROM users u
                 LEFT JOIN likes l ON l.from_user_id = u.id
                 LEFT JOIN messages m ON m.sender_user_id = u.id
                 LEFT JOIN activities a ON a.user_id = u.id
                 WHERE u.created_at >= ? AND u.created_at <= ?",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            if (!empty($funnels)) {
                $funnel = $funnels[0];
                $registered = $funnel['registered_users'] ?? 0;
                $stats['funnels'] = [
                    'registered' => $registered,
                    'with_likes' => $funnel['users_with_likes'] ?? 0,
                    'with_messages' => $funnel['users_with_messages'] ?? 0,
                    'with_activities' => $funnel['users_with_activities'] ?? 0,
                    'like_conversion' => $registered > 0 ? round((($funnel['users_with_likes'] ?? 0) / $registered) * 100, 1) : 0,
                    'message_conversion' => $registered > 0 ? round((($funnel['users_with_messages'] ?? 0) / $registered) * 100, 1) : 0,
                    'activity_conversion' => $registered > 0 ? round((($funnel['users_with_activities'] ?? 0) / $registered) * 100, 1) : 0
                ];
            }

            // 🔥 ANALYTICS INTELLIGENT : Engagement utilisateur (actions par utilisateur)
            $engagement = $this->db->fetchAll(
                "SELECT 
                    user_id,
                    COUNT(*) as total_actions,
                    COUNT(DISTINCT DATE(created_at)) as active_days,
                    MIN(created_at) as first_action,
                    MAX(created_at) as last_action
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ? AND user_id IS NOT NULL
                 GROUP BY user_id
                 ORDER BY total_actions DESC
                 LIMIT 50",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['user_engagement'] = $engagement;

            // 🔥 ANALYTICS INTELLIGENT : Heures de pointe
            $peakHours = $this->db->fetchAll(
                "SELECT HOUR(created_at) as hour, COUNT(*) as count
                 FROM behavior_logs 
                 WHERE created_at >= ? AND created_at <= ?
                 GROUP BY HOUR(created_at)
                 ORDER BY count DESC
                 LIMIT 10",
                [$dateFrom . ' 00:00:00', $dateTo . ' 23:59:59']
            );
            $stats['peak_hours'] = $peakHours;

            // 🔥 ANALYTICS INTELLIGENT : Taux de conversion (likes → matches → messages)
            $conversions = $this->db->fetchAll(
                "SELECT 
                    (SELECT COUNT(*) FROM likes WHERE created_at >= ? AND created_at <= ?) as total_likes,
                    (SELECT COUNT(*) FROM matches WHERE created_at >= ? AND created_at <= ?) as total_matches,
                    (SELECT COUNT(*) FROM messages WHERE created_at >= ? AND created_at <= ?) as total_messages",
                [
                    $dateFrom . ' 00:00:00', $dateTo . ' 23:59:59',
                    $dateFrom . ' 00:00:00', $dateTo . ' 23:59:59',
                    $dateFrom . ' 00:00:00', $dateTo . ' 23:59:59'
                ]
            );
            if (!empty($conversions)) {
                $conv = $conversions[0];
                $likes = $conv['total_likes'] ?? 0;
                $matches = $conv['total_matches'] ?? 0;
                $messages = $conv['total_messages'] ?? 0;
                $stats['conversion_rates'] = [
                    'likes_to_matches' => $likes > 0 ? round(($matches / $likes) * 100, 2) : 0,
                    'matches_to_messages' => $matches > 0 ? round(($messages / $matches) * 100, 2) : 0,
                    'total_likes' => $likes,
                    'total_matches' => $matches,
                    'total_messages' => $messages
                ];
            }

            // Parcours / drop-off : étapes du funnel (utilisateurs actifs, état actuel)
            $inscrits = $this->db->fetchOne("SELECT COUNT(*) as c FROM users WHERE is_active = 1")['c'] ?? 0;
            $avecAnimal = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT p.user_id) as c FROM pets p INNER JOIN users u ON p.user_id = u.id WHERE u.is_active = 1"
            )['c'] ?? 0;
            $avecLocation = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT l.user_id) as c FROM locations l INNER JOIN users u ON l.user_id = u.id WHERE (l.city IS NOT NULL AND l.city != '') AND u.is_active = 1"
            )['c'] ?? 0;
            $avecLike = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT l.from_user_id) as c FROM likes l INNER JOIN users u ON l.from_user_id = u.id WHERE l.is_liked = 1 AND u.is_active = 1"
            )['c'] ?? 0;
            $avecMatch = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT m.user_id) as c FROM (
                    SELECT user1_id as user_id FROM matches
                    UNION SELECT user2_id FROM matches
                ) m INNER JOIN users u ON m.user_id = u.id WHERE u.is_active = 1"
            )['c'] ?? 0;
            $avecMessage = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT m.sender_user_id) as c FROM messages m INNER JOIN users u ON m.sender_user_id = u.id WHERE u.is_active = 1"
            )['c'] ?? 0;
            $avecActivite = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT a.user_id) as c FROM (
                    SELECT user_id FROM activities
                    UNION SELECT user_id FROM activity_participants
                ) a INNER JOIN users u ON a.user_id = u.id WHERE u.is_active = 1"
            )['c'] ?? 0;

            $steps = [
                ['step' => 1, 'label' => 'Inscrits', 'count' => (int)$inscrits, 'drop_off_prev' => null],
                ['step' => 2, 'label' => 'Avec au moins un animal', 'count' => (int)$avecAnimal, 'drop_off_prev' => (int)$inscrits - (int)$avecAnimal],
                ['step' => 3, 'label' => 'Avec localisation', 'count' => (int)$avecLocation, 'drop_off_prev' => (int)$avecAnimal - (int)$avecLocation],
                ['step' => 4, 'label' => 'A liké', 'count' => (int)$avecLike, 'drop_off_prev' => (int)$avecLocation - (int)$avecLike],
                ['step' => 5, 'label' => 'A un match', 'count' => (int)$avecMatch, 'drop_off_prev' => (int)$avecLike - (int)$avecMatch],
                ['step' => 6, 'label' => 'A envoyé un message', 'count' => (int)$avecMessage, 'drop_off_prev' => (int)$avecMatch - (int)$avecMessage],
                ['step' => 7, 'label' => 'A une activité', 'count' => (int)$avecActivite, 'drop_off_prev' => (int)$avecMessage - (int)$avecActivite],
            ];
            $stats['funnel_steps'] = $steps;

        } catch (Exception $e) {
            Logger::error('AnalyticsService::getUsageStats - Error', [
                'error' => $e->getMessage()
            ]);
        } 

        return $stats;
    }

    /**
     * Récupère les utilisateurs actifs/inactifs
     */
    public function getUserActivityStatus($daysActive = 7) {
        try {
            $since = date('Y-m-d H:i:s', strtotime("-{$daysActive} days"));
            
            $active = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT user_id) as count 
                 FROM behavior_logs 
                 WHERE created_at >= ? AND user_id IS NOT NULL",
                [$since]
            );

            $total = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM users WHERE is_active = 1"
            );

            $activeCount = $active['count'] ?? 0;
            $totalCount = $total['count'] ?? 0;
            $inactiveCount = max(0, $totalCount - $activeCount);

            return [
                'active' => $activeCount,
                'inactive' => $inactiveCount,
                'total' => $totalCount
            ];
        } catch (Exception $e) {
            Logger::error('AnalyticsService::getUserActivityStatus - Error', [
                'error' => $e->getMessage()
            ]);
            return ['active' => 0, 'inactive' => 0, 'total' => 0];
        }
    }

    /**
     * Récupère les erreurs fréquentes
     */
    public function getFrequentErrors($limit = 10) {
        try {
            $errors = $this->db->fetchAll(
                "SELECT action, COUNT(*) as count, MAX(created_at) as last_occurrence
                 FROM behavior_logs 
                 WHERE success = 0 
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
                 GROUP BY action 
                 ORDER BY count DESC 
                 LIMIT ?",
                [$limit]
            );
            return $errors;
        } catch (Exception $e) {
            Logger::error('AnalyticsService::getFrequentErrors - Error', [
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
}

