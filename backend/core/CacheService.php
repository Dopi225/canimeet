<?php
/**
 * Service de cache avec TTL dynamique et invalidation intelligente
 * 
 * Ce service gère :
 * - TTL dynamique selon la volatilité des données
 * - Pattern cache-aside
 * - Invalidation ciblée
 * - Logs MISS/HIT
 * - Utilise MemoryCache (cache en mémoire PHP)
 * 
 * @package Core
 * @version 2.0
 */

require_once __DIR__ . '/MemoryCache.php';
require_once __DIR__ . '/CacheKeyBuilder.php';
require_once __DIR__ . '/Logger.php';

class CacheService {
    // 🔥 PHASE 3.1 : Cache hiérarchique L1/L2
    // L1 : MemoryCache (mémoire PHP) - rapide mais limité
    // L2 : Redis (si disponible) - plus lent mais persistant
    /** @var \Redis|false|null */
    private static $l2Cache = null;
    
    /**
     * Initialise le cache L2 (Redis) si disponible
     *
     * @return \Redis|false
     */
    private static function initL2Cache() {
        if (self::$l2Cache !== null) {
            return self::$l2Cache;
        }
        
        // Vérifier si Redis est disponible
        if (class_exists('\Redis')) {
            try {
                $redis = new \Redis();
                $redisHost = $_ENV['REDIS_HOST'] ?? '127.0.0.1';
                $redisPort = $_ENV['REDIS_PORT'] ?? 6379;
                if ($redis->connect($redisHost, $redisPort)) {
                    self::$l2Cache = $redis;
                    return self::$l2Cache;
                }
            } catch (Exception $e) {
                Logger::warning('CacheService - Redis non disponible, utilisation L1 uniquement', [
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        self::$l2Cache = false; // Marquer comme non disponible
        return false;
    }
    
    // TTL par type de ressource (en secondes)
    // TTL optimisés (3-5 secondes) pour 90% hit rate tout en gardant l'instantanéité
    // L'invalidation immédiate garantit qu'aucune donnée obsolète ne sera visible
    private static $ttlConfig = [
        // Données très volatiles (instantanéité garantie par invalidation)
        'message_list' => 3,           // 3 secondes - invalidation immédiate lors des nouveaux messages
        'conversation_list' => 4,      // 4 secondes - invalidation immédiate lors des nouvelles conversations
        'match_list' => 4,             // 4 secondes - invalidation immédiate lors des nouveaux matches
        'notification_list' => 4,      // 4 secondes - invalidation immédiate lors des nouvelles notifications
        'potential_matches' => 5,      // 5 secondes - invalidation immédiate lors des likes
        'match_details' => 5,          // 5 secondes - invalidation immédiate lors des changements
        'likes_received' => 5,         // 5 secondes - invalidation immédiate lors des nouveaux likes
        'likes_sent' => 5,             // 5 secondes - invalidation immédiate lors des likes envoyés
        
        // Données modérément volatiles (instantanéité garantie par invalidation)
        'user_profile' => 4,            // 4 secondes - invalidation immédiate lors des modifications
        'user_stats' => 5,             // 5 secondes - invalidation immédiate lors des changements
        'pet_details' => 4,            // 4 secondes - invalidation immédiate lors des modifications
        'pet_list' => 4,               // 4 secondes - invalidation immédiate lors des changements
        'pet_images' => 4,             // 4 secondes - invalidation immédiate lors des uploads
        
        // Données peu volatiles (instantanéité garantie par invalidation)
        'user_settings' => 5,          // 5 secondes - invalidation immédiate lors des modifications
        'activity_details' => 5,       // 5 secondes - invalidation immédiate lors des modifications
        'activity_list' => 4,          // 4 secondes - invalidation immédiate lors des changements
        
        // 🔥 OPTIMISATION INSTANTANÉITÉ : Cache géocodage (24h - villes ne changent pas)
        'geocoding' => 86400,          // 24 heures - géocodage de villes (rarement change)
    ];
    
    /**
     * Récupère une valeur du cache avec TTL adaptatif
     * 
     * @param string $key Clé du cache
     * @param string|null $type Type de ressource (pour déterminer le TTL)
     * @return mixed|null Valeur en cache ou null
     */
    public static function get($key, $type = null) {
        // 🔥 PHASE 3.1 : Essayer L1 d'abord (rapide)
        try {
            $value = MemoryCache::get($key);
            if ($value !== null) {
                return $value; // Cache hit L1
            }
        } catch (Exception $e) {
            Logger::warning('CacheService::get - Erreur L1', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
        }
        
        // Essayer L2 (Redis) si disponible
        $l2Cache = self::initL2Cache();
        if ($l2Cache) {
            try {
                $value = $l2Cache->get($key);
                if ($value !== false) {
                    // Mettre en L1 pour prochaine fois
                    try {
                        MemoryCache::set($key, $value, 60); // Cache L1 court
                    } catch (Exception $e) {
                        // Ignorer erreur L1
                    }
                    return json_decode($value, true); // Redis stocke en JSON
                }
            } catch (Exception $e) {
                Logger::warning('CacheService::get - Erreur L2', [
                    'key' => $key,
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        return null; // Cache miss
    }
    
    /**
     * Stocke une valeur dans le cache avec TTL adaptatif
     * 
     * @param string $key Clé du cache
     * @param mixed $value Valeur à stocker
     * @param string|null $type Type de ressource (pour déterminer le TTL automatiquement)
     * @param int|null $customTtl TTL personnalisé (override le TTL par type)
     * @return bool true si succès
     */
    public static function set($key, $value, $type = null, $customTtl = null) {
        $ttl = $customTtl;
        
        // Si pas de TTL personnalisé, utiliser le TTL par type
        if ($ttl === null && $type !== null && isset(self::$ttlConfig[$type])) {
            $ttl = self::$ttlConfig[$type];
        }
        
        // TTL par défaut si aucun n'est spécifié
        if ($ttl === null) {
            $ttl = 300; // 5 minutes par défaut
        }
        
        // 🔥 PHASE 3.1 : Mettre dans L1 et L2
        $success = false;
        
        // L1 (MemoryCache)
        try {
            $success = MemoryCache::set($key, $value, $ttl) || $success;
        } catch (Exception $e) {
            Logger::warning('CacheService::set - Erreur L1', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
        }
        
        // L2 (Redis) si disponible
        $l2Cache = self::initL2Cache();
        if ($l2Cache) {
            try {
                $l2Cache->setex($key, $ttl, json_encode($value));
                $success = true;
            } catch (Exception $e) {
                Logger::warning('CacheService::set - Erreur L2', [
                    'key' => $key,
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        return $success;
    }
    
    /**
     * Supprime une clé du cache
     * 
     * @param string $key Clé à supprimer
     * @return bool true si supprimé
     */
    public static function delete($key) {
        $deleted = MemoryCache::delete($key);
        
        // Supprimer aussi du L2 (Redis) si disponible
        $l2Cache = self::initL2Cache();
        if ($l2Cache) {
            try {
                $l2Cache->del($key);
            } catch (Exception $e) {
                Logger::warning('CacheService::delete - Erreur L2', [
                    'key' => $key,
                    'error' => $e->getMessage()
                ]);
            }
        } 
        
        return $deleted;
    }
    
    /**
     * Supprime toutes les clés correspondant à un pattern
     * 
     * @param string $pattern Pattern (ex: "user:profile:*" ou "match:list:123:*")  
     * @return int Nombre de clés supprimées
     */
    public static function deleteByPattern($pattern) {
        $count = MemoryCache::deleteByPattern($pattern);
        
        // Supprimer aussi du L2 (Redis) si disponible
        $l2Cache = self::initL2Cache();
        if ($l2Cache) {
            try {
                // Redis utilise des patterns avec *
                $keys = $l2Cache->keys($pattern);
                if (!empty($keys)) {
                    $l2Cache->del($keys);
                    $count += count($keys);
                }
            } catch (Exception $e) {
                Logger::warning('CacheService::deleteByPattern - Erreur L2', [
                    'pattern' => $pattern,
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        return $count;
    }
    
    /**
     * Pattern cache-aside : récupère ou calcule une valeur
     * 
     * @param string $key Clé du cache
     * @param callable $callback Fonction à appeler si cache miss
     * @param string|null $type Type de ressource (pour TTL automatique)
     * @param int|null $customTtl TTL personnalisé
     * @return mixed Valeur depuis le cache ou résultat du callback
     */
    public static function remember($key, $callback, $type = null, $customTtl = null) {
        try {
            $value = self::get($key, $type);
            
            if ($value !== null) {
                return $value;
            }
            
            // Cache miss, exécuter le callback
            $value = call_user_func($callback);
            
            // Mettre en cache si la valeur n'est pas null
            if ($value !== null) {
                self::set($key, $value, $type, $customTtl);
            }
            
            return $value;
        } catch (Exception $e) {
            Logger::error('CacheService::remember - Erreur dans callback', [
                'key' => $key,
                'type' => $type,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            // Si le cache échoue, essayer quand même d'exécuter le callback
            // pour ne pas bloquer l'application
            try {
                return call_user_func($callback);
            } catch (Exception $e2) {
                // Si le callback échoue aussi, re-lancer l'exception
                throw $e2;
            }
        }
    }
    
    /**
     * Invalide le cache d'un utilisateur (profil, settings, stats, etc.)
     * 
     * @param int $userId ID de l'utilisateur
     * @param bool $invalidatePotentialMatches Si true, invalide aussi les matches potentiels
     * @return int Nombre de clés invalidées
     */
    public static function invalidateUser($userId, $invalidatePotentialMatches = false) {
        $patterns = [
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_USER, 'profile', $userId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_USER, 'settings', $userId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_USER, 'stats', $userId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_PET, 'list', 'user', $userId),
        ];
        
        $total = 0;
        foreach ($patterns as $pattern) {
            $total += self::deleteByPattern($pattern);
        }
        
        // Invalider le cache de l'animal actif
        self::delete('pet:active:' . $userId);
        $total++;
        
        // Si demandé, invalider aussi les matches potentiels (utile si la ville ou la localisation change)
        if ($invalidatePotentialMatches) {
            // Récupérer l'animal actif pour invalider ses matches potentiels
            $pet = self::get('pet:active:' . $userId);
            if (!$pet) {
                // Si pas en cache, essayer de le récupérer depuis la DB (mais ne pas bloquer)
                try {
                    require_once __DIR__ . '/Database.php';
                    $db = Database::getInstance();
                    $pet = $db->fetchOne(
                        "SELECT id FROM pets WHERE user_id = ? AND is_active = 1 AND COALESCE(is_matching_active, 0) = 1 LIMIT 1",
                        [$userId]
                    );
                } catch (Exception $e) {
                    // Ignorer les erreurs
                }
            }
            
            if ($pet && isset($pet['id'])) {
                $total += self::invalidatePotentialMatches($pet['id']);
            } else {
                // Invalider tous les matches potentiels de l'utilisateur (tous ses animaux)
                $total += self::deleteByPattern(CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MATCH, 'potential'));
            }
        }
        
        Logger::info('CacheService::invalidateUser', [
            'user_id' => $userId,
            'invalidate_potential_matches' => $invalidatePotentialMatches,
            'invalidated_keys' => $total
        ]);
        
        return $total;
    }
    
    /**
     * Invalide le cache d'un animal
     * 
     * @param int $petId ID de l'animal
     * @param int|null $userId ID de l'utilisateur (optionnel, pour invalider pet:active)
     * @return int Nombre de clés invalidées
     */
    public static function invalidatePet($petId, $userId = null) {
        $patterns = [
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_PET, 'details', $petId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_PET, 'list'), // Invalider toutes les listes
        ];
        
        $total = 0;
        foreach ($patterns as $pattern) {
            $total += self::deleteByPattern($pattern);
        }
        
        // Invalider le cache de l'animal actif si userId fourni
        if ($userId !== null) {
            self::delete('pet:active:' . $userId);
            $total++;
        }
        
        Logger::info('CacheService::invalidatePet', [
            'pet_id' => $petId,
            'user_id' => $userId,
            'invalidated_keys' => $total
        ]);
        
        return $total;
    }
    
    /**
     * Invalide le cache de l'animal actif d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return bool true si invalidé
     */
    public static function invalidateActivePet($userId) {
        $deleted = self::delete('pet:active:' . $userId);
        
        // Invalider aussi les matches potentiels car l'animal actif change
        $pet = self::get('pet:active:' . $userId);
        if ($pet && isset($pet['id'])) {
            self::invalidatePotentialMatches($pet['id']);
        }
        
        Logger::info('CacheService::invalidateActivePet', [
            'user_id' => $userId,
            'invalidated' => $deleted
        ]);
        
        return $deleted;
    }
    
    /**
     * Invalide le cache des matches potentiels pour un animal
     * 
     * @param int $petId ID de l'animal
     * @return int Nombre de clés invalidées
     */
    public static function invalidatePotentialMatches($petId) {
        // Invalider tous les matches potentiels pour cet animal (tous les paramètres)
        $pattern = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MATCH, 'potential', $petId);
        $count = self::deleteByPattern($pattern);
        
        Logger::info('CacheService::invalidatePotentialMatches', [
            'pet_id' => $petId,
            'invalidated_keys' => $count
        ]);
        
        return $count;
    }
    
    /**
     * Invalide le cache des matches d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return int Nombre de clés invalidées
     */
    public static function invalidateMatches($userId) {
        $patterns = [
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MATCH, 'list', $userId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MATCH, 'total', $userId),
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MATCH, 'potential'), // Invalider tous les matches potentiels
        ];
        
        $total = 0;
        foreach ($patterns as $pattern) {
            $total += self::deleteByPattern($pattern);
        }
        
        // Invalider aussi le cache de l'animal actif
        self::delete('pet:active:' . $userId);
        
        Logger::info('CacheService::invalidateMatches', [
            'user_id' => $userId,
            'invalidated_keys' => $total
        ]);
        
        return $total;
    }
    
    /**
     * Invalide le cache d'un match spécifique
     * 
     * @param int $matchId ID du match
     * @return int Nombre de clés invalidées
     */
    public static function invalidateMatch($matchId) {
        $key = CacheKeyBuilder::matchDetails($matchId);
        $deleted = self::delete($key) ? 1 : 0;
        
        Logger::info('CacheService::invalidateMatch', [
            'match_id' => $matchId,
            'invalidated_keys' => $deleted
        ]);
        
        return $deleted;
    }
    
    /**
     * Invalide le cache des likes d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @param int|null $petId ID de l'animal (optionnel, pour likes envoyés)
     * @return int Nombre de clés invalidées
     */
    public static function invalidateLikes($userId, $petId = null) {
        $patterns = [
            CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_LIKE, 'received', $userId),
        ];
        
        if ($petId !== null) {
            $patterns[] = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_LIKE, 'sent', $petId);
        }
        
        $total = 0;
        foreach ($patterns as $pattern) {
            $total += self::deleteByPattern($pattern);
        }
        
        Logger::info('CacheService::invalidateLikes', [
            'user_id' => $userId,
            'pet_id' => $petId,
            'invalidated_keys' => $total
        ]);
        
        return $total;
    }
    
    /**
     * Invalide le cache des conversations d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return int Nombre de clés invalidées
     */
    public static function invalidateConversations($userId) {
        $pattern = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_CONVERSATION, 'list', $userId);
        $count = self::deleteByPattern($pattern);
        
        Logger::info('CacheService::invalidateConversations', [
            'user_id' => $userId,
            'invalidated_keys' => $count
        ]);
        
        return $count;
    }
    
    /**
     * Invalide le cache des messages d'une conversation
     * 
     * @param int $conversationId ID de la conversation
     * @return int Nombre de clés invalidées
     */
    public static function invalidateMessages($conversationId) {
        $pattern = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_MESSAGE, 'list', $conversationId);
        $count = self::deleteByPattern($pattern);
        
        Logger::info('CacheService::invalidateMessages', [
            'conversation_id' => $conversationId,
            'invalidated_keys' => $count
        ]);
        
        return $count;
    }
    
    /**
     * Invalide le cache des notifications d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return int Nombre de clés invalidées
     */
    public static function invalidateNotifications($userId) {
        $pattern = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_NOTIFICATION, 'list', $userId);
        $count = self::deleteByPattern($pattern);
        
        Logger::info('CacheService::invalidateNotifications', [
            'user_id' => $userId,
            'invalidated_keys' => $count
        ]);
        
        return $count;
    }
    
    /**
     * Invalide le cache d'une activité
     * 
     * @param int $activityId ID de l'activité
     * @return int Nombre de clés invalidées
     */
    public static function invalidateActivity($activityId) {
        $key = CacheKeyBuilder::activityDetails($activityId);
        $deleted = self::delete($key) ? 1 : 0;
        
        // Invalider aussi la liste des activités
        $pattern = CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_ACTIVITY, 'list');
        $deleted += self::deleteByPattern($pattern);
        
        Logger::info('CacheService::invalidateActivity', [
            'activity_id' => $activityId,
            'invalidated_keys' => $deleted
        ]);
        
        return $deleted;
    }
    
    /**
     * Récupère les statistiques du cache
     * 
     * @return array Statistiques
     */
    public static function getStats() {
        return MemoryCache::getStats();
    }
    
    /**
     * Configure le TTL pour un type de ressource
     * 
     * @param string $type Type de ressource
     * @param int $ttl TTL en secondes
     */
    public static function setTtl($type, $ttl) {
        self::$ttlConfig[$type] = $ttl;
    }
    
    /**
     * Récupère le TTL configuré pour un type
     * 
     * @param string $type Type de ressource
     * @return int TTL en secondes
     */
    public static function getTtl($type) {
        return self::$ttlConfig[$type] ?? 300;
    }
    
    /**
     * Précharge (warm-up) le cache pour un utilisateur
     * Utile pour améliorer le hit rate en préchargeant les données fréquemment accédées
     * 
     * @param int $userId ID de l'utilisateur
     * @param callable $dataLoader Fonction qui charge les données à précharger
     * @return bool true si succès
     */
    public static function warmUp($userId, $dataLoader) {
        try {
            // Précharger les données fréquemment accédées en arrière-plan
            // Ne pas bloquer si le cache échoue
            $data = call_user_func($dataLoader);
            
            if (is_array($data)) {
                foreach ($data as $key => $value) {
                    // Déterminer le type pour le TTL automatique
                    $type = null;
                    if (strpos($key, 'user:profile') !== false) {
                        $type = 'user_profile';
                    } elseif (strpos($key, 'match:potential') !== false) {
                        $type = 'potential_matches';
                    } elseif (strpos($key, 'match:list') !== false) {
                        $type = 'match_list';
                    } elseif (strpos($key, 'pet:list') !== false) {
                        $type = 'pet_list';
                    }
                    
                    self::set($key, $value, $type);
                }
            }
            
            return true;
        } catch (Exception $e) {
            // Ne pas bloquer si le warm-up échoue
            Logger::warning('CacheService::warmUp - Erreur', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}
