<?php
/**
 * Service de cache backend - AUDIT 2025
 * Gère : cache mémoire pour requêtes fréquentes, invalidation intelligente
 */

require_once __DIR__ . '/MemoryCache.php';
require_once __DIR__ . '/Logger.php';

class CacheService {
    /**
     * Récupère une valeur du cache
     * 
     * @param string $key Clé du cache
     * @return mixed|null Valeur en cache ou null si non trouvée
     */
    public static function get($key) {
        try {
            $cache = MemoryCache::getInstance();
            return $cache->get($key);
        } catch (Exception $e) {
            Logger::warning('CacheService::get - Erreur: ' . $e->getMessage(), ['key' => $key]);
            return null;
        }
    }
    
    /**
     * Définit une valeur dans le cache
     * 
     * @param string $key Clé du cache
     * @param mixed $value Valeur à mettre en cache
     * @param int $ttl Durée de vie en secondes (défaut: 300 = 5 minutes)
     * @return bool true si succès
     */
    public static function set($key, $value, $ttl = 300) {
        try {
            $cache = MemoryCache::getInstance();
            return $cache->set($key, $value, $ttl);
        } catch (Exception $e) {
            Logger::warning('CacheService::set - Erreur: ' . $e->getMessage(), ['key' => $key]);
            return false;
        }
    }
    
    /**
     * Supprime une valeur du cache
     * 
     * @param string $key Clé du cache
     * @return bool true si succès
     */
    public static function delete($key) {
        try {
            $cache = MemoryCache::getInstance();
            return $cache->delete($key);
        } catch (Exception $e) {
            Logger::warning('CacheService::delete - Erreur: ' . $e->getMessage(), ['key' => $key]);
            return false;
        }
    }
    
    /**
     * Invalide tous les caches correspondant à un pattern
     * AUDIT 2025 : Invalidation intelligente par pattern
     * 
     * @param string $pattern Pattern à matcher (ex: 'pets:*' invalide tous les caches de pets)
     * @return int Nombre de clés invalidées
     */
    public static function invalidate($pattern) {
        try {
            $cache = MemoryCache::getInstance();
            $keys = $cache->getKeys();
            $invalidated = 0;
            
            // Convertir le pattern en regex
            $regex = str_replace('*', '.*', preg_quote($pattern, '/'));
            $regex = '/^' . $regex . '$/';
            
            foreach ($keys as $key) {
                if (preg_match($regex, $key)) {
                    $cache->delete($key);
                    $invalidated++;
                }
            }
            
            return $invalidated;
        } catch (Exception $e) {
            Logger::warning('CacheService::invalidate - Erreur: ' . $e->getMessage(), ['pattern' => $pattern]);
            return 0;
        }
    }
    
    /**
     * Récupère ou calcule une valeur (cache-aside pattern)
     * AUDIT 2025 : Pattern cache-aside pour requêtes fréquentes
     * 
     * @param string $key Clé du cache
     * @param callable $callback Fonction à appeler si cache miss
     * @param int $ttl Durée de vie en secondes
     * @return mixed Valeur depuis le cache ou résultat du callback
     */
    public static function remember($key, $callback, $ttl = 300) {
        $value = self::get($key);
        
        if ($value !== null) {
            return $value;
        }
        
        // Cache miss, exécuter le callback
        $value = $callback();
        
        // Mettre en cache
        self::set($key, $value, $ttl);
        
        return $value;
    }
    
    /**
     * Nettoie les caches expirés
     * 
     * @return int Nombre de caches nettoyés
     */
    public static function clean() {
        try {
            $cache = MemoryCache::getInstance();
            return $cache->clean();
        } catch (Exception $e) {
            Logger::warning('CacheService::clean - Erreur: ' . $e->getMessage());
            return 0;
        }
    }
}

