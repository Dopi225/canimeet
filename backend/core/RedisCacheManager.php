<?php
/**
 * Gestionnaire de cache Redis avec fallback automatique
 * 
 * Système de cache haute performance avec :
 * - Support Redis (si disponible)
 * - Fallback automatique vers MemoryCache si Redis indisponible
 * - Pattern cache-aside
 * - TTL dynamique selon la volatilité des données
 * - Invalidation ciblée
 * - Logs MISS/HIT pour monitoring
 * - Non-bloquant (ne ralentit jamais l'application)
 * 
 * @package Core
 * @version 1.0
 */

require_once __DIR__ . '/MemoryCache.php';
require_once __DIR__ . '/Logger.php';
// CircuitBreaker chargé conditionnellement pour éviter les erreurs
if (file_exists(__DIR__ . '/CircuitBreaker.php')) {
    require_once __DIR__ . '/CircuitBreaker.php';
}

class RedisCacheManager {
    private static $redis = null;
    private static $isAvailable = null;
    private static $fallbackCache = null;
    private static $config = null;
    private static $lastConnectionAttempt = 0; // Timestamp de la dernière tentative
    private static $connectionRetryDelay = 60; // Attendre 60s avant de réessayer
    
    // Statistiques de cache
    private static $stats = [
        'hits' => 0,
        'misses' => 0,
        'sets' => 0,
        'deletes' => 0,
        'errors' => 0
    ];
    
    /**
     * Initialise la connexion Redis
     * 
     * @return bool true si Redis est disponible, false sinon
     */
    private static function init() {
        // Si déjà initialisé, retourner immédiatement
        if (self::$isAvailable !== null) {
            return self::$isAvailable;
        }
        
        try {
            self::$config = require __DIR__ . '/../config/config.php';
            $redisConfig = self::$config['redis'] ?? [];
            
            // Vérifier si Redis est activé - SI NON, NE PAS ESSAYER DE SE CONNECTER
            $enabled = $redisConfig['enabled'] ?? false;
            if (!$enabled) {
                self::$isAvailable = false;
                self::initFallback();
                // Log seulement une fois
                Logger::info('RedisCacheManager: Redis désactivé, utilisation du fallback MemoryCache', []);
                return false;
            }
            
            // Si déjà initialisé et non disponible, vérifier si on peut réessayer
            // (seulement si Redis est activé)
            if (self::$isAvailable === false) {
                // Utiliser CircuitBreaker pour éviter les tentatives répétées
                if (class_exists('CircuitBreaker')) {
                    try {
                        if (CircuitBreaker::isOpen('redis', ['failureThreshold' => 3, 'timeout' => 60])) {
                            // Circuit ouvert : ne pas réessayer, utiliser fallback directement
                            return false;
                        }
                    } catch (Exception $e) {
                        // Ignorer les erreurs CircuitBreaker
                    }
                }
                
                // Vérifier le délai de retry
                $timeSinceLastAttempt = time() - self::$lastConnectionAttempt;
                if ($timeSinceLastAttempt < self::$connectionRetryDelay) {
                    // Trop tôt pour réessayer, utiliser fallback
                    return false;
                }
            }
            
            // Enregistrer la tentative
            self::$lastConnectionAttempt = time(); 
            
            // Tenter la connexion Redis
            $host = $redisConfig['host'] ?? '127.0.0.1';
            $port = $redisConfig['port'] ?? 6379;
            $password = $redisConfig['password'] ?? null;
            $database = $redisConfig['database'] ?? 0;
            $timeout = $redisConfig['timeout'] ?? 2; // Timeout court pour ne pas bloquer
            
            // Essayer d'abord avec l'extension phpredis
            if (extension_loaded('redis')) {
                $redisClass = 'Redis';
                if (class_exists($redisClass)) {
                    self::$redis = new $redisClass();
                    $connected = @self::$redis->connect($host, $port, $timeout);
                    
                    if ($connected) {
                        if ($password) {
                            self::$redis->auth($password);
                        }
                        self::$redis->select($database);
                        
                        // Test de connexion
                        self::$redis->ping();
                        
                        self::$isAvailable = true;
                        if (class_exists('CircuitBreaker')) {
                            try {
                                CircuitBreaker::recordSuccess('redis');
                            } catch (Exception $e) {
                                // Ignorer les erreurs CircuitBreaker
                            }
                        }
                        Logger::info('RedisCacheManager: Connexion Redis réussie (phpredis)', [
                            'host' => $host,
                            'port' => $port
                        ]);
                        return true;
                    }
                }
            }
            
            // Si phpredis n'est pas disponible, essayer Predis (composer)
            $predisClass = '\Predis\Client';
            if (class_exists($predisClass)) {
                $predisConfig = [
                    'scheme' => 'tcp',
                    'host' => $host,
                    'port' => $port,
                    'timeout' => $timeout,
                    'read_timeout' => $timeout
                ];
                
                if ($password) {
                    $predisConfig['password'] = $password;
                }
                
                if ($database > 0) {
                    $predisConfig['database'] = $database;
                }
                
                self::$redis = new $predisClass($predisConfig);
                self::$redis->ping();
                
                self::$isAvailable = true;
                if (class_exists('CircuitBreaker')) {
                    try {
                        CircuitBreaker::recordSuccess('redis');
                    } catch (Exception $e) {
                        // Ignorer les erreurs CircuitBreaker
                    }
                }
                Logger::info('RedisCacheManager: Connexion Redis réussie (Predis)', [
                    'host' => $host,
                    'port' => $port
                ]);
                return true;
            }
            
            // Redis non disponible
            self::$isAvailable = false;
            self::initFallback();
            if (class_exists('CircuitBreaker')) {
                try {
                    CircuitBreaker::recordFailure('redis', ['failureThreshold' => 3, 'timeout' => 60]);
                } catch (Exception $e) {
                    // Ignorer les erreurs CircuitBreaker
                }
            }
            
            // Log seulement la première fois
            if (self::$lastConnectionAttempt === 0) {
                Logger::info('RedisCacheManager: Redis non disponible, utilisation du fallback MemoryCache', [
                    'reason' => 'Extension Redis non chargée et Predis non installé'
                ]);
            }
            return false;
            
        } catch (Exception $e) {
            self::$isAvailable = false;
            self::initFallback();
            if (class_exists('CircuitBreaker')) {
                try {
                    CircuitBreaker::recordFailure('redis', ['failureThreshold' => 3, 'timeout' => 60]);
                } catch (Exception $e2) {
                    // Ignorer les erreurs CircuitBreaker
                }
            }
            
            // Log seulement la première fois pour éviter le spam
            if (self::$lastConnectionAttempt === 0) {
                Logger::warning('RedisCacheManager: Erreur de connexion Redis, utilisation du fallback MemoryCache', [
                    'error' => $e->getMessage()
                ]);
            }
            return false;
        }
    }
    
    /**
     * Initialise le cache de fallback (MemoryCache)
     */
    private static function initFallback() {
        if (self::$fallbackCache === null) {
            self::$fallbackCache = true; // MemoryCache est statique
        }
    }
    
    /**
     * Récupère une valeur du cache (pattern cache-aside)
     * 
     * @param string $key Clé du cache
     * @return mixed|null Valeur en cache ou null si absente/expirée
     */
    // Cache de la config pour éviter les appels répétés
    private static $configCache = null;
    private static $debugCache = null;
    
    public static function get($key) {
        // Si Redis n'est pas disponible, utiliser directement MemoryCache (plus rapide)
        // Cette vérification est la plus rapide possible (pas de fonction)
        if (self::$isAvailable === false) {
            return MemoryCache::get($key);
        }
        
        // Initialiser seulement si nécessaire (une seule fois)
        if (self::$isAvailable === null) {
            self::init();
        }
        
        try {
            if (self::$isAvailable && self::$redis !== null) {
                // Utiliser Redis
                $value = self::getFromRedis($key);
                if ($value !== null) {
                    self::$stats['hits']++;
                    // Log seulement si debug activé (évite la surcharge)
                    if (self::$debugCache === null) {
                        if (self::$configCache === null) {
                            self::$configCache = require __DIR__ . '/../config/config.php';
                        }
                        self::$debugCache = (self::$configCache['cache']['debug'] ?? false);
                    }
                    if (self::$debugCache) {
                    self::logCacheHit($key);
                    }
                    return $value;
                } else {
                    self::$stats['misses']++;
                    if (self::$debugCache === null) {
                        if (self::$configCache === null) {
                            self::$configCache = require __DIR__ . '/../config/config.php';
                        }
                        self::$debugCache = (self::$configCache['cache']['debug'] ?? false);
                    }
                    if (self::$debugCache) {
                    self::logCacheMiss($key);
                    }
                    return null;
                }
            } else {
                // Utiliser le fallback (MemoryCache) - Ultra-rapide (< 1ms)
                // Pas de vérification supplémentaire pour performance maximale
                $value = MemoryCache::get($key);
                if ($value !== null) {
                    self::$stats['hits']++;
                    // Log seulement si debug activé (évite la surcharge)
                    if (self::$debugCache === null) {
                        if (self::$configCache === null) {
                            self::$configCache = require __DIR__ . '/../config/config.php';
                    }
                        self::$debugCache = (self::$configCache['cache']['debug'] ?? false);
                    }
                    if (self::$debugCache) {
                        self::logCacheHit($key);
                    }
                    return $value;
                } else {
                    self::$stats['misses']++;
                    if (self::$debugCache === null) {
                        if (self::$configCache === null) {
                            self::$configCache = require __DIR__ . '/../config/config.php';
                    }
                        self::$debugCache = (self::$configCache['cache']['debug'] ?? false);
                    }
                    if (self::$debugCache) {
                        self::logCacheMiss($key);
                    }
                    return null;
                }
            }
        } catch (Exception $e) {
            self::$stats['errors']++;
            // En cas d'erreur, retourner null (cache miss) pour ne pas bloquer
            // Pas de log pour éviter le spam - l'erreur est déjà gérée par getFromRedis
            return null;
        }
    }
    
    /**
     * Récupère une valeur depuis Redis
     * 
     * @param string $key Clé du cache
     * @return mixed|null Valeur ou null
     */
    private static function getFromRedis($key) {
        if (self::$redis === null) {
            return null;
        }
        
        try {
            // Gérer phpredis et Predis différemment
            $redisClass = 'Redis';
            $predisClass = '\Predis\Client';
            if (self::$redis !== null && get_class(self::$redis) === $redisClass) {
                $value = self::$redis->get($key);
                if ($value === false) {
                    return null;
                }
                return json_decode($value, true);
            } elseif (self::$redis !== null && class_exists($predisClass) && get_class(self::$redis) === $predisClass) {
                $value = self::$redis->get($key);
                if ($value === null) {
                    return null;
                }
                return json_decode($value, true);
            }
        } catch (Exception $e) {
            // En cas d'erreur, marquer Redis comme indisponible et basculer sur fallback
            self::$isAvailable = false;
            self::$redis = null;
            if (class_exists('CircuitBreaker')) {
                try {
                    CircuitBreaker::recordFailure('redis', ['failureThreshold' => 3, 'timeout' => 60]);
                } catch (Exception $e2) {
                    // Ignorer les erreurs CircuitBreaker
                }
            }
        }
        
        return null;
    }
    
    /**
     * Stocke une valeur dans le cache
     * 
     * @param string $key Clé du cache
     * @param mixed $value Valeur à stocker
     * @param int|null $ttl Durée de vie en secondes (null = TTL par défaut selon le type)
     * @return bool true si succès
     */
    public static function set($key, $value, $ttl = null) {
        // Si Redis n'est pas disponible, utiliser directement MemoryCache (plus rapide)
        if (self::$isAvailable === false) {
            $ttl = $ttl ?? 300;
            MemoryCache::set($key, $value, $ttl);
            self::$stats['sets']++;
            return true;
        }
        
        // Initialiser seulement si nécessaire
        if (self::$isAvailable === null) {
            self::init();
        }
        
        try {
            if (self::$isAvailable && self::$redis !== null) {
                // Utiliser Redis
                $success = self::setInRedis($key, $value, $ttl);
                if ($success) {
                    self::$stats['sets']++;
                }
                return $success;
            } else {
                // Utiliser le fallback (MemoryCache)
                $ttl = $ttl ?? 300; // TTL par défaut pour MemoryCache
                MemoryCache::set($key, $value, $ttl);
                self::$stats['sets']++;
                return true;
            }
        } catch (Exception $e) {
            self::$stats['errors']++;
            Logger::warning('RedisCacheManager::set - Erreur', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
            // En cas d'erreur, retourner false mais ne pas bloquer
            return false;
        }
    }
    
    /**
     * Stocke une valeur dans Redis
     * 
     * @param string $key Clé du cache
     * @param mixed $value Valeur à stocker
     * @param int|null $ttl Durée de vie en secondes
     * @return bool true si succès
     */
    private static function setInRedis($key, $value, $ttl = null) {
        if (self::$redis === null) {
            return false;
        }
        
        try {
            // Optimisation JSON : utiliser les flags optimisés pour performance
            // JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_NUMERIC_CHECK
            // JSON_NUMERIC_CHECK évite la conversion string->number côté Redis
            $serialized = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_NUMERIC_CHECK);
            
            // Gérer phpredis et Predis différemment
            $redisClass = 'Redis';
            $predisClass = '\Predis\Client';
            if (self::$redis !== null && get_class(self::$redis) === $redisClass) {
                if ($ttl !== null && $ttl > 0) {
                    return self::$redis->setex($key, $ttl, $serialized);
                } else {
                    return self::$redis->set($key, $serialized);
                }
            } elseif (self::$redis !== null && class_exists($predisClass) && get_class(self::$redis) === $predisClass) {
                if ($ttl !== null && $ttl > 0) {
                    return self::$redis->setex($key, $ttl, $serialized);
                } else {
                    return self::$redis->set($key, $serialized);
                }
            }
        } catch (Exception $e) {
            Logger::warning('RedisCacheManager::setInRedis - Erreur', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
            // En cas d'erreur, marquer Redis comme indisponible
            self::$isAvailable = false;
            self::$redis = null;
        }
        
        return false;
    }
    
    /**
     * Supprime une clé du cache
     * 
     * @param string $key Clé à supprimer
     * @return bool true si supprimé
     */
    public static function delete($key) {
        // Si Redis n'est pas disponible, utiliser directement MemoryCache
        if (self::$isAvailable === false) {
            MemoryCache::delete($key);
            return true;
        }
        
        // Initialiser seulement si nécessaire
        if (self::$isAvailable === null) {
            self::init();
        }
        
        try {
            if (self::$isAvailable && self::$redis !== null) {
                // Utiliser Redis
                $deleted = self::deleteFromRedis($key);
                if ($deleted) {
                    self::$stats['deletes']++;
                }
                return $deleted;
            } else {
                // Utiliser le fallback
                MemoryCache::delete($key);
                self::$stats['deletes']++;
                return true;
            }
        } catch (Exception $e) {
            self::$stats['errors']++;
            Logger::warning('RedisCacheManager::delete - Erreur', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Supprime une clé de Redis
     * 
     * @param string $key Clé à supprimer
     * @return bool true si supprimé
     */
    private static function deleteFromRedis($key) {
        if (self::$redis === null) {
            return false;
        }
        
        try {
            $redisClass = 'Redis';
            $predisClass = '\Predis\Client';
            if (self::$redis !== null && get_class(self::$redis) === $redisClass) {
                return self::$redis->del($key) > 0;
            } elseif (self::$redis !== null && class_exists($predisClass) && get_class(self::$redis) === $predisClass) {
                return self::$redis->del($key) > 0;
            }
        } catch (Exception $e) {
            Logger::warning('RedisCacheManager::deleteFromRedis - Erreur', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
            self::$isAvailable = false;
            self::$redis = null;
        }
        
        return false;
    }
    
    /**
     * Supprime toutes les clés correspondant à un pattern
     * 
     * @param string $pattern Pattern à matcher (ex: "user:*" ou "match:123:*")
     * @return int Nombre de clés supprimées
     */
    public static function deleteByPattern($pattern) {
        self::init();
        
        try {
            if (self::$isAvailable && self::$redis !== null) {
                // Utiliser Redis SCAN pour éviter de bloquer
                $count = 0;
                $redisClass = 'Redis';
                $predisClass = '\Predis\Client';
                
                if (self::$redis !== null && get_class(self::$redis) === $redisClass) {
                    $iterator = null;
                    while (true) {
                        $keys = self::$redis->scan($iterator, $pattern, 100);
                        if ($keys === false) {
                            break;
                        }
                        if (!empty($keys)) {
                            $deleted = self::$redis->del($keys);
                            $count += $deleted;
                        }
                        if ($iterator === 0) {
                            break;
                        }
                    }
                } elseif (self::$redis !== null && class_exists($predisClass) && get_class(self::$redis) === $predisClass) {
                    $iterator = 0;
                    do {
                        $result = self::$redis->scan($iterator, ['MATCH' => $pattern, 'COUNT' => 100]);
                        $keys = $result[1] ?? [];
                        if (!empty($keys)) {
                            $deleted = self::$redis->del($keys);
                            $count += $deleted;
                        }
                    } while ($iterator > 0);
                }
                
                self::$stats['deletes'] += $count;
                return $count;
            } else {
                // Pour MemoryCache, on ne peut pas faire de pattern matching efficace
                // On retourne 0 car MemoryCache n'a pas de méthode getKeys()
                return 0;
            }
        } catch (Exception $e) {
            Logger::warning('RedisCacheManager::deleteByPattern - Erreur', [
                'pattern' => $pattern,
                'error' => $e->getMessage()
            ]);
            return 0;
        }
    }
    
    /**
     * Pattern cache-aside : récupère ou calcule une valeur
     * 
     * @param string $key Clé du cache
     * @param callable $callback Fonction à appeler si cache miss
     * @param int|null $ttl Durée de vie en secondes
     * @return mixed Valeur depuis le cache ou résultat du callback
     */
    public static function remember($key, $callback, $ttl = null) {
        $value = self::get($key);
        
        if ($value !== null) {
            return $value;
        }
        
        // Cache miss, exécuter le callback
        try {
            $value = call_user_func($callback);
            
            // Mettre en cache (même si $value est null, on peut vouloir le cacher)
            if ($value !== null) {
                self::set($key, $value, $ttl);
            }
            
            return $value;
        } catch (Exception $e) {
            Logger::error('RedisCacheManager::remember - Erreur dans callback', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
            throw $e; // Re-lancer l'exception pour que l'app puisse la gérer
        }
    }
    
    /**
     * Vérifie si une clé existe dans le cache
     * 
     * @param string $key Clé à vérifier
     * @return bool true si existe
     */
    public static function has($key) {
        // Si Redis n'est pas disponible, utiliser directement MemoryCache
        if (self::$isAvailable === false) {
            return MemoryCache::has($key);
        }
        
        return self::get($key) !== null;
    }
    
    /**
     * Vide tout le cache (à utiliser avec précaution)
     * 
     * @return bool true si succès
     */
    public static function clear() {
        // Si Redis n'est pas disponible, utiliser directement MemoryCache
        if (self::$isAvailable === false) {
            MemoryCache::clear();
            return true;
        }
        
        // Initialiser seulement si nécessaire
        if (self::$isAvailable === null) {
            self::init();
        }
        
        try {
            if (self::$isAvailable && self::$redis !== null) {
                $redisClass = 'Redis';
                $predisClass = '\Predis\Client';
                if (get_class(self::$redis) === $redisClass) {
                    return self::$redis->flushDB();
                } elseif (class_exists($predisClass) && get_class(self::$redis) === $predisClass) {
                    return self::$redis->flushdb();
                }
            } else {
                MemoryCache::clear();
                return true;
            }
        } catch (Exception $e) {
            Logger::warning('RedisCacheManager::clear - Erreur', [
                'error' => $e->getMessage()
            ]);
            return false;
        }
        
        return false;
    }
    
    /**
     * Récupère les statistiques du cache
     * 
     * @return array Statistiques (hits, misses, sets, deletes, errors, hit_rate)
     */
    public static function getStats() {
        $total = self::$stats['hits'] + self::$stats['misses'];
        $hitRate = $total > 0 ? (self::$stats['hits'] / $total) * 100 : 0;
        
        return [
            'hits' => self::$stats['hits'],
            'misses' => self::$stats['misses'],
            'sets' => self::$stats['sets'],
            'deletes' => self::$stats['deletes'],
            'errors' => self::$stats['errors'],
            'hit_rate' => round($hitRate, 2),
            'backend' => self::$isAvailable ? 'redis' : 'memory',
            'available' => self::$isAvailable
        ];
    }
    
    /**
     * Réinitialise les statistiques
     */
    public static function resetStats() {
        self::$stats = [
            'hits' => 0,
            'misses' => 0,
            'sets' => 0,
            'deletes' => 0,
            'errors' => 0
        ];
    }
    
    /**
     * Log un cache HIT
     * 
     * @param string $key Clé du cache
     */
    private static function logCacheHit($key) {
        // Log seulement en mode debug pour éviter la surcharge
        // @phpstan-ignore-next-line - CACHE_DEBUG peut ne pas être définie
        if (defined('CACHE_DEBUG') && constant('CACHE_DEBUG')) {
            Logger::debug('Cache HIT', ['key' => $key]);
        }
    }
    
    /**
     * Log un cache MISS
     * 
     * @param string $key Clé du cache
     */
    private static function logCacheMiss($key) {
        // Log seulement en mode debug pour éviter la surcharge
        // @phpstan-ignore-next-line - CACHE_DEBUG peut ne pas être définie
        if (defined('CACHE_DEBUG') && constant('CACHE_DEBUG')) {
            Logger::debug('Cache MISS', ['key' => $key]);
        }
    }
    
    /**
     * Vérifie si Redis est disponible
     * 
     * @return bool true si Redis est disponible
     */
    public static function isAvailable() {
        self::init();
        return self::$isAvailable === true;
    }
}

