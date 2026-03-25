<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/CacheService.php';

class SubscriptionService {
    private $db;
    
    // Limites par plan (mises à jour 2025-12 - FREE et PREMIUM alignés avec la nouvelle offre)
    const LIMITS = [ 
        'free' => [
            'swipes' => 10,
            'likes' => 10,
            'messages' => -1, // Illimité pour tout le monde
            'photos_per_pet' => 3,
            // 🔄 FREE : jusqu'à 2 animaux par compte
            'pets_per_account' => 2,
            'search_radius_km' => 200, // 200 km limit maxs
            'min_search_radius_km' => 0,
            'activities_created_per_month' => 1,
            'activities_created_per_week' => 1, // FREE : 1 activité par semaine (vérifié via count sur table activities)
            'rewinds_per_day' => 0,
            'can_send_first_message' => true, // Tout le monde peut envoyer le premier message
            'can_see_who_liked' => false,
            'can_use_advanced_filters' => false,
            'can_see_statistics' => false,
        ],
        'premium' => [
            'swipes' => -1, // Illimité
            'likes' => -1,
            'messages' => -1,
            'photos_per_pet' => 10,
            // 🔄 PREMIUM : jusqu'à 4 animaux par compte
            'pets_per_account' => 4,
            'search_radius_km' => 200,
            'min_search_radius_km' => 0,
            'activities_created_per_month' => 5,
            'rewinds_per_day' => 3,
            'can_send_first_message' => true,
            'can_see_who_liked' => true,
            'can_use_advanced_filters' => true,
            'can_see_statistics' => true,
        ],
        'breeder' => [
            'swipes' => -1,
            'likes' => -1,
            'messages' => -1,
            'photos_per_pet' => 20,
            'pets_per_account' => 10,
            'search_radius_km' => -1, // Illimité
            'min_search_radius_km' => 0,
            'activities_created_per_month' => -1,
            'rewinds_per_day' => 10,
            'can_send_first_message' => true,
            'can_see_who_liked' => true,
            'can_use_advanced_filters' => true,
            'can_see_statistics' => true,
        ],
    ];

    /** Clés booléennes pour les overrides admin (stockées 0/1 en base) */
    const BOOLEAN_LIMIT_KEYS = ['can_see_who_liked', 'can_use_advanced_filters', 'can_see_statistics', 'can_send_first_message'];
    
    // Messages d'erreur standardisés
    const ERROR_MESSAGES = [
        'swipes_limit_reached' => [
            'message' => 'Vous avez utilisé vos {limit} swipes du jour.',
            'upgrade_message' => 'Premium supprime cette limite et ajoute des options de confort (filtres, visibilité, “Qui m’a liké ?”).',
            'action' => 'upgrade_to_premium',
        ],
        'likes_limit_reached' => [
            'message' => 'Limite quotidienne de likes atteinte.',
            'upgrade_message' => 'Premium supprime cette limite et vous donne plus de marge pour découvrir et matcher.',
            'action' => 'upgrade_to_premium',
        ],
        'messages_limit_reached' => [
            'message' => 'Limite quotidienne de messages atteinte.',
            'upgrade_message' => 'Revenez demain.',
            'action' => null,
        ],
        'first_message_blocked' => [
            'message' => 'Les utilisateurs gratuits ne peuvent pas envoyer le premier message.',
            'upgrade_message' => 'Premium permet d’envoyer le premier message et de gagner du temps sur les échanges.',
            'action' => 'upgrade_to_premium',
        ],
        'see_who_liked_blocked' => [
            'message' => 'Vous avez {count} likes !',
            'upgrade_message' => 'Premium permet de voir qui vous a liké, pour répondre plus vite aux bons profils.',
            'action' => 'upgrade_to_premium',
        ],
        'photos_limit_reached' => [
            'message' => 'Limite de {limit} photos atteinte.',
            'upgrade_message' => 'Premium permet d’ajouter davantage de photos (jusqu’à 10 par animal).',
            'action' => 'upgrade_to_premium',
        ],
        'pets_limit_reached' => [
            'message' => 'Limite de {limit} animal atteinte.',
            // Aligné avec la nouvelle limite PREMIUM (4 animaux)
            'upgrade_message' => 'Premium permet d’ajouter davantage d’animaux (jusqu’à 4).',
            'action' => 'upgrade_to_premium',
        ],
        'advanced_filters_blocked' => [
            'message' => 'Filtres avancés réservés aux Premium.',
            'upgrade_message' => 'Premium permet d’affiner la recherche avec tous les filtres avancés.',
            'action' => 'upgrade_to_premium',
        ],
        'rewind_blocked' => [
            'message' => 'Rewind réservé aux Premium.',
            'upgrade_message' => 'Premium permet de revoir un profil passé récemment (Rewind).',
            'action' => 'upgrade_to_premium',
        ],
        'activities_limit_reached' => [
            'message' => 'Limite mensuelle atteinte.',
            'upgrade_message' => 'Premium augmente cette limite et vous donne plus de liberté pour organiser des sorties.',
            'action' => 'upgrade_to_premium',
        ],
        'activities_weekly_limit_reached' => [
            'message' => 'Limite hebdomadaire atteinte. Revenez la semaine prochaine pour créer une nouvelle activité.',
            'upgrade_message' => 'Premium augmente cette limite et vous donne plus de liberté pour organiser des sorties.',
            'action' => 'upgrade_to_premium',
        ],
        'statistics_blocked' => [
            'message' => 'Statistiques réservées aux Premium.',
            'upgrade_message' => 'Premium débloque une vue plus détaillée pour mieux comprendre ce qui fonctionne.',
            'action' => 'upgrade_to_premium',
        ],
    ];
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Obtenir l'abonnement actif d'un utilisateur
     */
    public function getActiveSubscription($userId) {
        $cacheKey = "subscription:active:{$userId}";
        
        return CacheService::remember($cacheKey, function() use ($userId) {
            $subscription = $this->db->fetchOne(
                "SELECT * FROM subscriptions 
                 WHERE user_id = ? 
                 AND status IN ('active', 'trial')
                 AND (expires_at IS NULL OR expires_at > NOW())
                 ORDER BY started_at DESC 
                 LIMIT 1",
                [$userId]
            );
            
            // Si pas d'abonnement, créer un abonnement gratuit
            if (!$subscription) {
                $this->createFreeSubscription($userId);
                $subscription = $this->db->fetchOne(
                    "SELECT * FROM subscriptions 
                     WHERE user_id = ? 
                     AND status = 'active'
                     ORDER BY started_at DESC 
                     LIMIT 1",
                    [$userId]
                );
            }
            
            return $subscription ?: null;
        }, 'subscription', 60); // Cache 60 secondes
    }
    
    /**
     * Créer un abonnement gratuit pour un utilisateur
     */
    private function createFreeSubscription($userId) {
        try {
            $this->db->query(
                "INSERT INTO subscriptions (user_id, plan_type, status, started_at)
                 VALUES (?, 'free', 'active', NOW())
                 ON DUPLICATE KEY UPDATE user_id = user_id",
                [$userId]
            );
        } catch (PDOException $e) {
            // Ignorer si déjà existant
        }
    }
    
    /**
     * Récupérer les overrides admin pour un utilisateur (limites personnalisées)
     * @return array<string, int|bool> limit_key => value (typed)
     */
    public function getOverrides($userId) {
        try {
            $rows = $this->db->fetchAll(
                "SELECT limit_key, limit_value FROM admin_limit_overrides WHERE user_id = ?",
                [(int) $userId]
            );
        } catch (Exception $e) {
            return [];
        }
        $out = [];
        foreach ($rows as $row) {
            $k = $row['limit_key'];
            $v = $row['limit_value'];
            if (in_array($k, self::BOOLEAN_LIMIT_KEYS, true)) {
                $out[$k] = (bool) (int) $v;
            } else {
                $out[$k] = (int) $v;
            }
        }
        return $out;
    }

    /**
     * Limites effectives = plan + merge des overrides admin
     * @return array limites utilisées pour checkAction / getLimits
     */
    public function getEffectiveLimits($userId) {
        $subscription = $this->getActiveSubscription($userId);
        $planType = $subscription['plan_type'] ?? 'free';
        $limits = isset(self::LIMITS[$planType]) ? self::LIMITS[$planType] : self::LIMITS['free'];
        $limits = array_merge([], $limits);
        $overrides = $this->getOverrides($userId);
        foreach ($overrides as $key => $value) {
            if (array_key_exists($key, $limits)) {
                $limits[$key] = $value;
            }
        }
        return $limits;
    }
    
    /**
     * Vérifier si une action est autorisée
     */
    public function checkAction($userId, $action, $context = []) {
        $subscription = $this->getActiveSubscription($userId);
        $planType = $subscription['plan_type'] ?? 'free';
        $limits = $this->getEffectiveLimits($userId);
        
        // Vérifier les limites spécifiques
        switch ($action) {
            case 'swipe':
                return $this->checkDailyLimit($userId, 'swipes', $limits['swipes']);
                
            case 'like':
                return $this->checkDailyLimit($userId, 'likes', $limits['likes']);
                
            case 'send_message':
                // Messages illimités pour tout le monde
                return ['allowed' => true];
                
            case 'see_who_liked':
                if (!$limits['can_see_who_liked']) {
                    $likeCount = $this->getLikeCount($userId);
                    return [
                        'allowed' => false,
                        'error' => [
                            'message' => str_replace('{count}', $likeCount, self::ERROR_MESSAGES['see_who_liked_blocked']['message']),
                            'upgrade_message' => self::ERROR_MESSAGES['see_who_liked_blocked']['upgrade_message'],
                        ],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return ['allowed' => true];
                
            case 'upload_photo':
                $petId = $context['pet_id'] ?? null;
                $currentPhotoCount = $this->getPhotoCount($petId);
                $limit = $limits['photos_per_pet'];
                
                if ($currentPhotoCount >= $limit) {
                    return [
                        'allowed' => false,
                        'error' => [
                            'message' => str_replace('{limit}', $limit, self::ERROR_MESSAGES['photos_limit_reached']['message']),
                            'upgrade_message' => self::ERROR_MESSAGES['photos_limit_reached']['upgrade_message'],
                        ],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return ['allowed' => true];
                
            case 'create_pet':
                $currentPetCount = $this->getPetCount($userId);
                $limit = $limits['pets_per_account'];
                
                if ($currentPetCount >= $limit) {
                    return [
                        'allowed' => false,
                        'error' => [
                            'message' => str_replace('{limit}', $limit, self::ERROR_MESSAGES['pets_limit_reached']['message']),
                            'upgrade_message' => self::ERROR_MESSAGES['pets_limit_reached']['upgrade_message'],
                        ],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return ['allowed' => true];
                
            case 'use_advanced_filters':
                if (!$limits['can_use_advanced_filters']) {
                    return [
                        'allowed' => false,
                        'error' => self::ERROR_MESSAGES['advanced_filters_blocked'],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return ['allowed' => true];
                
            case 'rewind':
                if ($limits['rewinds_per_day'] === 0) {
                    return [
                        'allowed' => false,
                        'error' => self::ERROR_MESSAGES['rewind_blocked'],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return $this->checkDailyLimit($userId, 'rewinds', $limits['rewinds_per_day']);
                
            case 'create_activity':
                if ($planType === 'free') {
                    $count = $this->getWeeklyActivitiesCreatedCount($userId);
                    $limit = $limits['activities_created_per_week'] ?? 1;
                    if ($count >= $limit) {
                        return [
                            'allowed' => false,
                            'error' => self::ERROR_MESSAGES['activities_weekly_limit_reached'],
                            'upgrade_action' => 'upgrade_to_premium',
                        ];
                    }
                    return ['allowed' => true];
                }
                return $this->checkMonthlyLimit($userId, 'activities_created', $limits['activities_created_per_month']);
                
            case 'see_statistics':
                if (!$limits['can_see_statistics']) {
                    return [
                        'allowed' => false,
                        'error' => self::ERROR_MESSAGES['statistics_blocked'],
                        'upgrade_action' => 'upgrade_to_premium',
                    ];
                }
                return ['allowed' => true];
        }
        
        return ['allowed' => true];
    }
    
    /**
     * Vérifier une limite quotidienne
     */
    private function checkDailyLimit($userId, $action, $limit) {
        if ($limit === -1) {
            return ['allowed' => true];
        }
        
        $this->resetDailyLimitsIfNeeded($userId);
        
        $currentCount = $this->getDailyCount($userId, $action);
        
        if ($currentCount >= $limit) {
            $errorKey = $action . '_limit_reached';
            $errorMsg = self::ERROR_MESSAGES[$errorKey] ?? [
                'message' => 'Limite atteinte.',
                'upgrade_message' => 'Premium peut améliorer le confort d’utilisation.',
            ];
            
            return [
                'allowed' => false,
                'error' => [
                    'message' => str_replace('{limit}', $limit, $errorMsg['message']),
                    'upgrade_message' => $errorMsg['upgrade_message'] ?? 'Premium peut améliorer le confort d’utilisation.',
                ],
                'upgrade_action' => $errorMsg['action'] ?? 'upgrade_to_premium',
            ];
        }
        
        return ['allowed' => true];
    }
    
    /**
     * Vérifier une limite mensuelle
     */
    private function checkMonthlyLimit($userId, $action, $limit) {
        if ($limit === -1) {
            return ['allowed' => true];
        }
        
        $this->resetMonthlyLimitsIfNeeded($userId);
        
        $currentCount = $this->getMonthlyCount($userId, $action);
        
        if ($currentCount >= $limit) {
            $errorKey = $action . '_limit_reached';
            $errorMsg = self::ERROR_MESSAGES[$errorKey] ?? [
                'message' => 'Limite mensuelle atteinte.',
                'upgrade_message' => 'Premium peut améliorer le confort d’utilisation.',
            ];
            
            return [
                'allowed' => false,
                'error' => $errorMsg,
                'upgrade_action' => $errorMsg['action'] ?? 'upgrade_to_premium',
            ];
        }
        
        return ['allowed' => true];
    }
    
    /**
     * Obtenir le compte quotidien actuel
     */
    private function getDailyCount($userId, $action) {
        $today = date('Y-m-d');
        
        $limit = $this->db->fetchOne(
            "SELECT daily_count FROM subscription_limits 
             WHERE user_id = ? AND limit_type = ? AND last_reset_date = ?",
            [$userId, $action, $today]
        );
        
        return $limit ? (int)$limit['daily_count'] : 0;
    }
    
    /**
     * Obtenir le compte mensuel actuel
     */
    private function getMonthlyCount($userId, $action) {
        $firstOfMonth = date('Y-m-01');
        
        $limit = $this->db->fetchOne(
            "SELECT monthly_count FROM subscription_limits 
             WHERE user_id = ? AND limit_type = ? AND last_reset_month = ?",
            [$userId, $action, $firstOfMonth]
        );
        
        return $limit ? (int)$limit['monthly_count'] : 0;
    }
    
    /**
     * Incrémenter le compte quotidien
     */
    public function incrementDailyCount($userId, $action) {
        $today = date('Y-m-d');
        
        $this->db->query(
            "INSERT INTO subscription_limits (user_id, limit_type, daily_count, last_reset_date)
             VALUES (?, ?, 1, ?)
             ON DUPLICATE KEY UPDATE 
             daily_count = daily_count + 1,
             last_reset_date = ?",
            [$userId, $action, $today, $today]
        );
        
        // Invalider le cache
        CacheService::delete("subscription:limits:{$userId}");
    }
    
    /**
     * Incrémenter le compte mensuel
     */
    public function incrementMonthlyCount($userId, $action) {
        $firstOfMonth = date('Y-m-01');
        
        $this->db->query(
            "INSERT INTO subscription_limits (user_id, limit_type, monthly_count, last_reset_month)
             VALUES (?, ?, 1, ?)
             ON DUPLICATE KEY UPDATE 
             monthly_count = monthly_count + 1,
             last_reset_month = ?",
            [$userId, $action, $firstOfMonth, $firstOfMonth]
        );
        
        // Invalider le cache
        CacheService::delete("subscription:limits:{$userId}");
    }
    
    /**
     * Réinitialiser les limites quotidiennes si nécessaire
     */
    private function resetDailyLimitsIfNeeded($userId) {
        $today = date('Y-m-d');
        
        $this->db->query(
            "UPDATE subscription_limits 
             SET daily_count = 0, last_reset_date = ? 
             WHERE user_id = ? AND last_reset_date < ?",
            [$today, $userId, $today]
        );
    }
    
    /**
     * Réinitialiser les limites mensuelles si nécessaire
     */
    private function resetMonthlyLimitsIfNeeded($userId) {
        $firstOfMonth = date('Y-m-01');
        
        $this->db->query(
            "UPDATE subscription_limits 
             SET monthly_count = 0, last_reset_month = ? 
             WHERE user_id = ? AND last_reset_month < ?",
            [$firstOfMonth, $userId, $firstOfMonth]
        );
    }
    
    /**
     * Vérifier si l'utilisateur est premium
     */
    public function isPremium($userId) {
        $subscription = $this->getActiveSubscription($userId);
        return $subscription && in_array($subscription['plan_type'], ['premium', 'breeder']);
    }
    
    /**
     * Obtenir les limites actuelles d'un utilisateur
     */
    public function getLimits($userId) {
        $subscription = $this->getActiveSubscription($userId);
        $planType = $subscription['plan_type'] ?? 'free';
        $limits = $this->getEffectiveLimits($userId);
        
        // Ajouter les compteurs actuels
        $today = date('Y-m-d');
        $firstOfMonth = date('Y-m-01');
        
        $dailyLimits = $this->db->fetchAll(
            "SELECT limit_type, daily_count FROM subscription_limits 
             WHERE user_id = ? AND last_reset_date = ?",
            [$userId, $today]
        );
        
        $monthlyLimits = $this->db->fetchAll(
            "SELECT limit_type, monthly_count FROM subscription_limits 
             WHERE user_id = ? AND last_reset_month = ?",
            [$userId, $firstOfMonth]
        );
        
        $result = [
            'plan_type' => $planType,
            'limits' => $limits,
            'current' => [
                'daily' => [],
                'monthly' => [],
                'weekly' => [],
            ],
            // Exposer aussi les limites des autres plans pour le frontend (comparatif / CTA)
            'plans' => [
                'free' => self::LIMITS['free'],
                'premium' => self::LIMITS['premium'],
                'breeder' => self::LIMITS['breeder'],
            ],
        ];
        
        // Plan free (ou limites effectives) : exposition du compteur hebdo d'activités créées
        $activitiesPerWeek = $limits['activities_created_per_week'] ?? null;
        if ($activitiesPerWeek !== null) {
            $result['current']['weekly']['activities_created'] = $this->getWeeklyActivitiesCreatedCount($userId);
            $result['limits']['activities_created_per_week'] = $activitiesPerWeek;
            $result['activities_limit_period'] = 'week';
        }
        
        foreach ($dailyLimits as $limit) {
            $result['current']['daily'][$limit['limit_type']] = (int)$limit['daily_count'];
        }
        
        foreach ($monthlyLimits as $limit) {
            $result['current']['monthly'][$limit['limit_type']] = (int)$limit['monthly_count'];
        }
        
        return $result;
    }
    
    /**
     * Obtenir le nombre d'activités créées par l'utilisateur sur les 7 derniers jours (pour limite free).
     * Utilise la colonne created_at de la table activities si elle existe ; sinon adaptez la requête.
     */
    private function getWeeklyActivitiesCreatedCount($userId) {
        $row = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM activities 
             WHERE user_id = ? AND created_at >= NOW() - INTERVAL 7 DAY",
            [$userId]
        );
        return $row ? (int)$row['count'] : 0;
    }
    
    /**
     * Obtenir le nombre de likes reçus (pour message d'erreur)
     */
    private function getLikeCount($userId) {
        // Récupérer l'animal actif
        $activePet = $this->db->fetchOne(
            "SELECT id FROM pets 
             WHERE user_id = ? AND is_active = 1 
             AND COALESCE(is_matching_active, 0) = 1
             LIMIT 1",
            [$userId]
        );
        
        if (!$activePet) {
            return 0;
        }
        
        $count = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM likes 
             WHERE to_pet_id = ? AND is_liked = 1
             AND from_pet_id NOT IN (
                 SELECT id FROM pets WHERE user_id = ?
             )",
            [$activePet['id'], $userId]
        );
        
        return $count ? (int)$count['count'] : 0;
    }
    
    /**
     * Obtenir le nombre de photos d'un animal
     */
    private function getPhotoCount($petId) {
        if (!$petId) {
            return 0;
        }
        
        $count = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM pet_images WHERE pet_id = ?",
            [$petId]
        );
        
        return $count ? (int)$count['count'] : 0;
    }
    
    /**
     * Obtenir le nombre d'animaux d'un utilisateur
     */
    private function getPetCount($userId) {
        $count = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM pets WHERE user_id = ? AND is_active = 1",
            [$userId]
        );
        
        return $count ? (int)$count['count'] : 0;
    }
    
    /**
     * Obtenir le rayon maximum autorisé
     */
    public function getMaxRadius($userId) {
        $limits = $this->getEffectiveLimits($userId);
        return $limits['search_radius_km'] === -1 ? 999999 : (int) $limits['search_radius_km'];
    }
}

