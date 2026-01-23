<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../utils/Geo.php';

/**
 * RetentionNotificationService
 * Phase 3: Stratégie comportementale complète AVANT/PENDANT/APRÈS
 * 
 * Types de notifications basées sur la psychologie comportementale :
 * - Timing contextuel (heures de balade typiques)
 * - Valeur immédiate (toujours utile)
 * - Non-intrusivité (max 2/jour, heures silencieuses)
 * - Déclencheurs naturels (habitudes réelles)
 */
class RetentionNotificationService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Vérifie et crée les notifications de rétention pour tous les utilisateurs actifs
     * À appeler périodiquement (cron job ou worker) - toutes les 5 minutes
     */
    public function checkAndCreateRetentionNotifications() {
        // AVANT LA BALADE
        $this->notifyUpcomingWalks(); // Rappel 15 min avant
        $this->notifySpontaneousOpportunity(); // Opportunité spontanée
        $this->notifyHabitReminder(); // Rappel habitude si inactif
        
        // PENDANT LA BALADE
        $this->notifyRealtimeProximity(); // Proximité temps réel
        $this->notifyLongWalkReminder(); // Rappel durée si >45min
        $this->notifyViewNotifications(); // 🔥 PRIORITÉ 1 : "Quelqu'un vous a vu"
        
        // APRÈS LA BALADE
        $this->notifyPostWalkFeedback(); // Feedback immédiat (2-5 min)
        $this->notifyDelayedFeedback(); // Feedback différé (30-60 min)
        
        // HEBDOMADAIRE
        $this->notifyWeeklyStats(); // Statistiques dimanche soir
    }

    /**
     * Notification 1 : Rappel balade prévue (15 min avant)
     * Condition : Statut planned avec planned_walk_time dans 15 min
     */
    private function notifyUpcomingWalks() {
        $upcomingWalks = $this->db->fetchAll(
            "SELECT ws.*, u.id as user_id, p.name as pet_name
             FROM walk_statuses ws
             JOIN users u ON ws.user_id = u.id
             JOIN pets p ON ws.pet_id = p.id
             WHERE ws.status = 'planned'
               AND ws.planned_walk_time IS NOT NULL
               AND ws.planned_walk_time BETWEEN NOW() AND DATE_ADD(NOW(), INTERVAL 15 MINUTE)
               AND u.is_active = 1"
        );

        foreach ($upcomingWalks as $walk) {
            $userId = $walk['user_id'];
            
            // Vérifier qu'on n'a pas déjà envoyé cette notification pour cette balade
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_reminder_15min'
                   AND DATE(created_at) = CURDATE()
                   AND message LIKE ?",
                [$userId, '%' . $walk['pet_name'] . '%']
            );
            
            if ($existingNotification) {
                continue;
            }

            // Heures silencieuses : 22h-7h
            $currentHour = (int)date('H');
            if ($currentHour >= 22 || $currentHour < 7) {
                continue;
            }

            $location = $walk['planned_location_name'] ? '📍 ' . $walk['planned_location_name'] : '📍 Lieu prévu';
            
            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_reminder_15min', ?, ?)",
                [
                    $userId,
                    '⏰ Votre balade avec ' . $walk['pet_name'] . ' commence dans 15 minutes',
                    $location
                ]
            );

            // Envoyer une notification push native
            $this->sendPushNotification($userId, 
                '⏰ Votre balade avec ' . $walk['pet_name'] . ' commence dans 15 minutes',
                $location,
                ['type' => 'walk_reminder_15min', 'pet_id' => $walk['pet_id']],
                '/'
            );

            $this->invalidateNotificationCache($userId);
        }
    }

    /**
     * Notification 2 : Opportunité spontanée (si dispo + autres en balade)
     * Condition : Heures 7h-9h ou 17h-20h, statut available/offline, 2+ personnes en balade dans 3km
     */
    private function notifySpontaneousOpportunity() {
        $currentHour = (int)date('H');
        if (!(($currentHour >= 7 && $currentHour <= 9) || ($currentHour >= 17 && $currentHour <= 20))) {
            return;
        }

        $availableUsers = $this->db->fetchAll(
            "SELECT DISTINCT ws.user_id, ws.pet_id, u.id as user_id, p.name as pet_name
             FROM walk_statuses ws
             JOIN users u ON ws.user_id = u.id
             JOIN pets p ON ws.pet_id = p.id
             WHERE ws.status IN ('available_today', 'offline')
               AND u.is_active = 1
               AND u.last_login_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
             LIMIT 100"
        );

        foreach ($availableUsers as $userStatus) {
            $userId = $userStatus['user_id'];
            
            // Pas de balade dans les 12 dernières heures
            $recentWalk = $this->db->fetchOne(
                "SELECT id FROM walk_history 
                 WHERE user_id = ? 
                   AND end_time >= DATE_SUB(NOW(), INTERVAL 12 HOUR)",
                [$userId]
            );
            
            if ($recentWalk) {
                continue;
            }

            if (!$this->canSendNotification($userId, 'walk_opportunity_nearby')) {
                continue;
            }

            $userLocation = $this->getUserLocation($userId);
            if (!$userLocation) {
                continue;
            }

            // Compter les personnes en balade dans un rayon de 3km
            $walkingNearby = $this->db->fetchAll(
                "SELECT ws.*, 
                        (6371 * acos(cos(radians(?)) * cos(radians(ws.location_latitude)) * 
                        cos(radians(ws.location_longitude) - radians(?)) + 
                        sin(radians(?)) * sin(radians(ws.location_latitude)))) AS distance_km
                 FROM walk_statuses ws
                 JOIN users u ON ws.user_id = u.id
                 WHERE ws.status = 'walking_now'
                   AND ws.user_id != ?
                   AND ws.location_latitude IS NOT NULL
                   AND ws.location_longitude IS NOT NULL
                   AND u.is_active = 1
                 HAVING distance_km <= 3
                 LIMIT 10",
                [$userLocation['lat'], $userLocation['lon'], $userLocation['lat'], $userId]
            );

            if (count($walkingNearby) >= 2) {
                $count = count($walkingNearby);
                $plural = $count > 1 ? 's' : '';
                $verb = $count > 1 ? 'sont' : 'est';
                
                $title = '🚶 ' . $count . ' personne' . $plural . ' ' . $verb . ' en balade près de chez vous';
                $message = '💡 C\'est le bon moment pour sortir ' . $userStatus['pet_name'] . ' ?';
                
                $this->db->query(
                    "INSERT INTO notifications (user_id, type, title, message) 
                     VALUES (?, 'walk_opportunity_nearby', ?, ?)",
                    [$userId, $title, $message]
                );

                // Envoyer une notification push native
                $this->sendPushNotification($userId, $title, $message,
                    ['type' => 'walk_opportunity_nearby', 'count' => $count],
                    '/live-map'
                );

                $this->invalidateNotificationCache($userId);
            }
        }
    }

    /**
     * Notification 3 : Rappel habitude (si inactif depuis 2 jours)
     * Condition : Aucune balade 48h+, heures 8h-9h ou 18h-19h, max 2x/semaine
     */
    private function notifyHabitReminder() {
        $currentHour = (int)date('H');
        if (!(($currentHour >= 8 && $currentHour <= 9) || ($currentHour >= 18 && $currentHour <= 19))) {
            return;
        }

        $inactiveUsers = $this->db->fetchAll(
            "SELECT DISTINCT u.id as user_id, p.id as pet_id, p.name as pet_name
             FROM users u
             JOIN pets p ON p.user_id = u.id
             WHERE u.is_active = 1
               AND u.last_login_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
               AND NOT EXISTS (
                   SELECT 1 FROM walk_history wh 
                   WHERE wh.user_id = u.id 
                     AND wh.end_time >= DATE_SUB(NOW(), INTERVAL 48 HOUR)
               )
             LIMIT 50"
        );

        foreach ($inactiveUsers as $user) {
            $userId = $user['user_id'];
            
            // Max 2x/semaine
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_habit_reminder'
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
                [$userId]
            );
            
            if ($existingNotification) {
                continue;
            }

            if (!$this->canSendNotification($userId, 'walk_habit_reminder')) {
                continue;
            }

            // Compter les personnes disponibles
            $availableCount = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT ws.user_id) as count
                 FROM walk_statuses ws
                 JOIN users u ON ws.user_id = u.id
                 WHERE ws.status = 'available_today'
                   AND u.is_active = 1
                   AND ws.user_id != ?",
                [$userId]
            )['count'] ?? 0;

            if ($availableCount > 0) {
                $plural = $availableCount > 1 ? 's' : '';
                
                $this->db->query(
                    "INSERT INTO notifications (user_id, type, title, message) 
                     VALUES (?, 'walk_habit_reminder', ?, ?)",
                    [
                        $userId,
                        '🐾 ' . $user['pet_name'] . ' a besoin de sortir ?',
                        'Il y a ' . $availableCount . ' personne' . $plural . ' disponible' . $plural . ' aujourd\'hui'
                    ]
                );

                $this->invalidateNotificationCache($userId);
            }
        }
    }

    /**
     * Notification 4 : Proximité temps réel (pendant la balade)
     * Condition : Statut walking_now depuis 5+ min, nouvelle personne <500m détectée
     */
    private function notifyRealtimeProximity() {
        $activeWalks = $this->db->fetchAll(
            "SELECT ws.*, u.id as user_id, p.name as pet_name
             FROM walk_statuses ws
             JOIN users u ON ws.user_id = u.id
             JOIN pets p ON ws.pet_id = p.id
             WHERE ws.status = 'walking_now'
               AND ws.start_time <= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
               AND ws.location_latitude IS NOT NULL
               AND ws.location_longitude IS NOT NULL
               AND u.is_active = 1"
        );

        foreach ($activeWalks as $walk) {
            $userId = $walk['user_id'];
            
            // Pas déjà notifié pour cette balade (dans les 2h)
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_proximity_realtime'
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 2 HOUR)
                   AND message LIKE ?",
                [$userId, '%' . $walk['pet_name'] . '%']
            );
            
            if ($existingNotification) {
                continue;
            }

            $walkLat = (float)$walk['location_latitude'];
            $walkLon = (float)$walk['location_longitude'];

            // Chercher personnes très proches (<500m)
            $nearbyWalkers = $this->db->fetchAll(
                "SELECT ws.*, p.name as pet_name, u.first_name, u.last_name,
                        (6371 * acos(cos(radians(?)) * cos(radians(ws.location_latitude)) * 
                        cos(radians(ws.location_longitude) - radians(?)) + 
                        sin(radians(?)) * sin(radians(ws.location_latitude)))) * 1000 AS distance_m
                 FROM walk_statuses ws
                 JOIN users u ON ws.user_id = u.id
                 JOIN pets p ON ws.pet_id = p.id
                 WHERE ws.status = 'walking_now'
                   AND ws.user_id != ?
                   AND ws.location_latitude IS NOT NULL
                   AND ws.location_longitude IS NOT NULL
                   AND u.is_active = 1
                 HAVING distance_m <= 500
                 ORDER BY distance_m ASC
                 LIMIT 1",
                [$walkLat, $walkLon, $walkLat, $userId]
            );

            if (!empty($nearbyWalkers)) {
                $nearby = $nearbyWalkers[0];
                $distance = round($nearby['distance_m']);
                $ownerName = $nearby['first_name'] . ' ' . $nearby['last_name'];
                
                $this->db->query(
                    "INSERT INTO notifications (user_id, type, title, message) 
                     VALUES (?, 'walk_proximity_realtime', ?, ?)",
                    [
                        $userId,
                        '👋 ' . $walk['pet_name'] . ' est à ' . $distance . 'm de ' . $nearby['pet_name'],
                        '💬 ' . $ownerName . ' est aussi en balade'
                    ]
                );

                $this->invalidateNotificationCache($userId);
            }
        }
    }

    /**
     * Notification 5 : Rappel durée (si balade >45min)
     * Condition : Statut walking_now depuis 45+ minutes
     */
    private function notifyLongWalkReminder() {
        $longWalks = $this->db->fetchAll(
            "SELECT ws.*, u.id as user_id, p.name as pet_name,
                    TIMESTAMPDIFF(MINUTE, ws.start_time, NOW()) as duration_minutes
             FROM walk_statuses ws
             JOIN users u ON ws.user_id = u.id
             JOIN pets p ON ws.pet_id = p.id
             WHERE ws.status = 'walking_now'
               AND ws.start_time <= DATE_SUB(NOW(), INTERVAL 45 MINUTE)
               AND u.is_active = 1"
        );

        foreach ($longWalks as $walk) {
            $userId = $walk['user_id'];
            $duration = (int)$walk['duration_minutes'];
            
            // Pas déjà notifié pour cette balade (dans les 2h)
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_duration_reminder'
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 2 HOUR)
                   AND message LIKE ?",
                [$userId, '%' . $walk['pet_name'] . '%']
            );
            
            if ($existingNotification) {
                continue;
            }

            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_duration_reminder', ?, ?)",
                [
                    $userId,
                    '⏱️ ' . $walk['pet_name'] . ' est en balade depuis ' . $duration . ' minutes',
                    '💡 Tout se passe bien ?'
                ]
            );

            $this->invalidateNotificationCache($userId);
        }
    }

    /**
     * Notification 6 : Feedback immédiat (2-5 min après fin)
     * Condition : Balade terminée il y a 2-5 minutes, pas de feedback
     */
    private function notifyPostWalkFeedback() {
        $recentEndedWalks = $this->db->fetchAll(
            "SELECT wh.*, u.id as user_id, p.name as pet_name
             FROM walk_history wh
             JOIN users u ON wh.user_id = u.id
             JOIN pets p ON wh.pet_id = p.id
             WHERE wh.end_time IS NOT NULL
               AND wh.end_time >= DATE_SUB(NOW(), INTERVAL 5 MINUTE)
               AND wh.end_time <= DATE_SUB(NOW(), INTERVAL 2 MINUTE)
               AND wh.feedback_submitted_at IS NULL
               AND u.is_active = 1"
        );

        foreach ($recentEndedWalks as $walk) {
            $userId = $walk['user_id'];
            
            // Pas déjà notifié pour cette balade
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_feedback_immediate'
                   AND message LIKE ?",
                [$userId, '%' . $walk['pet_name'] . '%']
            );
            
            if ($existingNotification) {
                continue;
            }

            // Feedback immédiat : toujours envoyé (ne compte pas dans la limite)
            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_feedback_immediate', ?, ?)",
                [
                    $userId,
                    '🐾 Comment s\'est passée la balade de ' . $walk['pet_name'] . ' ?',
                    '👍 Bien | 😊 Super | 🐾 Rencontre faite'
                ]
            );

            // Envoyer une notification push native (priorité absolue)
            $this->sendPushNotification($userId,
                '🐾 Comment s\'est passée la balade de ' . $walk['pet_name'] . ' ?',
                '👍 Bien | 😊 Super | 🐾 Rencontre faite',
                ['type' => 'walk_feedback_immediate', 'walk_history_id' => $walk['id']],
                '/'
            );

            $this->invalidateNotificationCache($userId);
        }
    }

    /**
     * Notification 7 : Feedback différé (30-60 min après fin si pas répondu)
     * Condition : Balade terminée il y a 30-60 min, pas de feedback
     */
    private function notifyDelayedFeedback() {
        $delayedWalks = $this->db->fetchAll(
            "SELECT wh.*, u.id as user_id, p.name as pet_name
             FROM walk_history wh
             JOIN users u ON wh.user_id = u.id
             JOIN pets p ON wh.pet_id = p.id
             WHERE wh.end_time IS NOT NULL
               AND wh.end_time >= DATE_SUB(NOW(), INTERVAL 60 MINUTE)
               AND wh.end_time <= DATE_SUB(NOW(), INTERVAL 30 MINUTE)
               AND wh.feedback_submitted_at IS NULL
               AND u.is_active = 1"
        );

        foreach ($delayedWalks as $walk) {
            $userId = $walk['user_id'];
            
            // Pas déjà notifié pour cette balade
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_feedback_delayed'
                   AND message LIKE ?",
                [$userId, '%' . $walk['pet_name'] . '%']
            );
            
            if ($existingNotification) {
                continue;
            }

            if (!$this->canSendNotification($userId, 'walk_feedback_delayed')) {
                continue;
            }

            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_feedback_delayed', ?, ?)",
                [
                    $userId,
                    '📊 Partagez votre expérience avec ' . $walk['pet_name'],
                    'Cela aide la communauté à mieux se rencontrer'
                ]
            );

            $this->invalidateNotificationCache($userId);
        }
    }

    /**
     * Notification 8 : Statistiques hebdomadaires (dimanche soir)
     * Condition : Dimanche 19h-21h, au moins 3 balades cette semaine
     */
    private function notifyWeeklyStats() {
        $currentDay = (int)date('w'); // 0 = dimanche
        $currentHour = (int)date('H');
        
        if ($currentDay !== 0 || $currentHour < 19 || $currentHour > 21) {
            return;
        }

        $activeUsers = $this->db->fetchAll(
            "SELECT u.id as user_id, p.id as pet_id, p.name as pet_name,
                    COUNT(wh.id) as total_walks,
                    COUNT(CASE WHEN wh.feedback_rating = 'met_someone' THEN 1 END) as meetings
             FROM users u
             JOIN pets p ON p.user_id = u.id
             JOIN walk_history wh ON wh.user_id = u.id AND wh.pet_id = p.id
             WHERE u.is_active = 1
               AND wh.start_time >= DATE_SUB(NOW(), INTERVAL 7 DAY)
             GROUP BY u.id, p.id, p.name
             HAVING total_walks >= 3
             LIMIT 100"
        );

        foreach ($activeUsers as $user) {
            $userId = $user['user_id'];
            
            // Pas déjà notifié cette semaine
            $existingNotification = $this->db->fetchOne(
                "SELECT id FROM notifications 
                 WHERE user_id = ? 
                   AND type = 'walk_stats_weekly'
                   AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)",
                [$userId]
            );
            
            if ($existingNotification) {
                continue;
            }

            if (!$this->canSendNotification($userId, 'walk_stats_weekly')) {
                continue;
            }

            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_stats_weekly', ?, ?)",
                [
                    $userId,
                    '📊 Semaine de ' . $user['pet_name'] . ' : ' . $user['total_walks'] . ' balades, ' . ($user['meetings'] ?? 0) . ' rencontres',
                    '🎉 Continuez comme ça !'
                ]
            );

            $this->invalidateNotificationCache($userId);
        }
    }

    /**
     * Vérifie si on peut envoyer une notification à un utilisateur
     * Respecte les limites globales (max 2/jour, heures silencieuses, cooldown)
     */
    private function canSendNotification($userId, $notificationType) {
        $currentHour = (int)date('H');
        
        // Heures silencieuses : 22h-7h
        if ($currentHour >= 22 || $currentHour < 7) {
            return false;
        }

        // Compter les notifications envoyées aujourd'hui (hors feedback immédiat)
        $todayCount = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM notifications 
             WHERE user_id = ? 
               AND DATE(created_at) = CURDATE()
               AND type NOT IN ('walk_feedback_immediate')",
            [$userId]
        )['count'] ?? 0;

        // Maximum 2 notifications/jour (hors feedback immédiat)
        if ($todayCount >= 2) {
            return false;
        }

        // Cooldown : 4h minimum entre 2 notifications du même type
        $lastNotification = $this->db->fetchOne(
            "SELECT created_at FROM notifications 
             WHERE user_id = ? 
               AND type = ?
             ORDER BY created_at DESC 
             LIMIT 1",
            [$userId, $notificationType]
        );

        if ($lastNotification) {
            $lastTime = strtotime($lastNotification['created_at']);
            $now = time();
            $hoursSince = ($now - $lastTime) / 3600;
            
            if ($hoursSince < 4) {
                return false;
            }
        }

        return true;
    }

    /**
     * Récupère la localisation d'un utilisateur (avec décryptage)
     */
    private function getUserLocation($userId) {
        $userLocation = $this->db->fetchOne(
            "SELECT latitude, longitude FROM locations WHERE user_id = ?",
            [$userId]
        );

        if (!$userLocation) {
            return null;
        }

        $userLat = null;
        $userLon = null;
        try {
            $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
            $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);
            if ($decLat !== false && is_numeric($decLat)) {
                $userLat = (float)$decLat;
            } elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) {
                $userLat = (float)$userLocation['latitude'];
            }
            if ($decLng !== false && is_numeric($decLng)) {
                $userLon = (float)$decLng;
            } elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) {
                $userLon = (float)$userLocation['longitude'];
            }
        } catch (Exception $e) {
            return null;
        }

        if ($userLat === null || $userLon === null) {
            return null;
        }

        return ['lat' => $userLat, 'lon' => $userLon];
    }

    /**
     * Invalide le cache des notifications pour un utilisateur
     */
    private function invalidateNotificationCache($userId) {
        try {
            CacheService::invalidateNotifications($userId);
        } catch (Exception $e) {
            // Ne pas bloquer si l'invalidation échoue
            Logger::warning('Failed to invalidate notification cache', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
        }
    }

    /**
     * 🔥 PRIORITÉ 1 : Notification "Quelqu'un vous a vu"
     * Envoie une notification quand quelqu'un voit votre profil en balade
     */
    private function notifyViewNotifications() {
        // Récupérer les vues non notifiées des dernières 30 minutes
        $since = date('Y-m-d H:i:s', strtotime('-30 minutes'));
        
        $views = $this->db->fetchAll(
            "SELECT 
                wv.id,
                wv.viewed_user_id,
                wv.viewed_pet_id,
                wv.viewer_user_id,
                wv.viewed_at,
                u.first_name,
                u.last_name,
                p.name as pet_name
             FROM walk_views wv
             JOIN users u ON wv.viewer_user_id = u.id
             LEFT JOIN pets p ON wv.viewer_pet_id = p.id
             WHERE wv.is_notified = 0
               AND wv.viewed_at >= ?
               AND wv.viewed_at <= DATE_SUB(NOW(), INTERVAL 2 MINUTE)
             ORDER BY wv.viewed_at DESC",
            [$since]
        );

        // Grouper par utilisateur vu pour éviter le spam
        $viewsByUser = [];
        foreach ($views as $view) {
            $key = $view['viewed_user_id'] . '_' . $view['viewed_pet_id'];
            if (!isset($viewsByUser[$key])) {
                $viewsByUser[$key] = [];
            }
            $viewsByUser[$key][] = $view;
        }

        foreach ($viewsByUser as $userKey => $userViews) {
            $viewedUserId = $userViews[0]['viewed_user_id'];
            $viewedPetId = $userViews[0]['viewed_pet_id'];
            
            // Vérifier que l'utilisateur est toujours en balade
            $isWalking = $this->db->fetchOne(
                "SELECT id FROM walk_statuses 
                 WHERE user_id = ? AND pet_id = ? AND status = 'walking_now'",
                [$viewedUserId, $viewedPetId]
            );

            if (!$isWalking) {
                // Marquer comme notifiées même si pas en balade (pour éviter de renvoyer)
                $viewIds = array_column($userViews, 'id');
                $placeholders = implode(',', array_fill(0, count($viewIds), '?'));
                $this->db->query(
                    "UPDATE walk_views SET is_notified = 1 WHERE id IN ($placeholders)",
                    $viewIds
                );
                continue;
            }

            // Vérifier les limites de notifications
            if (!$this->canSendNotification($viewedUserId, 'walk_view_notification')) {
                continue;
            }

            $viewCount = count($userViews);
            $viewerName = $userViews[0]['first_name'] . ' ' . $userViews[0]['last_name'];
            $petName = $userViews[0]['pet_name'] ?? 'un chien';

            // Créer la notification
            $title = $viewCount === 1 
                ? "👁️ {$viewerName} vous a vu en balade"
                : "👁️ {$viewCount} personnes vous ont vu en balade";
            
            $message = $viewCount === 1
                ? "{$viewerName} avec {$petName} a vu votre profil"
                : "Dont {$viewerName} avec {$petName}";

            $this->db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_view_notification', ?, ?)",
                [$viewedUserId, $title, $message]
            );

            // Envoyer notification push
            $this->sendPushNotification(
                $viewedUserId,
                $title,
                $message,
                ['type' => 'walk_view_notification', 'pet_id' => $viewedPetId],
                '/live-map'
            );

            // Marquer comme notifiées
            $viewIds = array_column($userViews, 'id');
            $placeholders = implode(',', array_fill(0, count($viewIds), '?'));
            $this->db->query(
                "UPDATE walk_views SET is_notified = 1 WHERE id IN ($placeholders)",
                $viewIds
            );

            $this->invalidateNotificationCache($viewedUserId);
        }
    }

    /**
     * Envoie une notification push native à un utilisateur
     * @param int $userId ID de l'utilisateur
     * @param string $title Titre de la notification
     * @param string $body Corps de la notification
     * @param array $data Données supplémentaires
     * @param string $url URL à ouvrir au clic
     */
    private function sendPushNotification($userId, $title, $body, $data = [], $url = '/') {
        try {
            require_once __DIR__ . '/WebPushService.php';
            $webPushService = new WebPushService();
            $webPushService->sendToUser($userId, $title, $body, $data, $url);
        } catch (Exception $e) {
            // Ne pas bloquer si l'envoi push échoue
            Logger::warning('Failed to send push notification', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
        }
    }
}
