<?php

/**
 * Cache mémoire pour données fréquemment accédées
 * Plus rapide que le cache fichier pour 30+ utilisateurs simultanés
 */
class MemoryCache {
    private static $cache = [];
    private static $ttl = [];
    private static $maxSize = 1000; // Limite de 1000 entrées en mémoire

    /**
     * Récupère une valeur du cache mémoire
     */
    public static function get($key) {
        // Vérifier si la clé existe et n'est pas expirée
        if (!isset(self::$cache[$key])) {
            return null;
        }

        if (isset(self::$ttl[$key]) && self::$ttl[$key] < time()) {
            self::delete($key);
            return null;
        }

        return self::$cache[$key];
    }

    /**
     * Stocke une valeur dans le cache mémoire
     */
    public static function set($key, $value, $ttl = 300) {
        // Si le cache est plein, supprimer les entrées expirées ou les plus anciennes
        if (count(self::$cache) >= self::$maxSize) {
            self::cleanExpired();
            
            // Si toujours plein, supprimer les 10% les plus anciennes
            if (count(self::$cache) >= self::$maxSize) {
                $keys = array_keys(self::$cache);
                $toRemove = (int)(count($keys) * 0.1);
                for ($i = 0; $i < $toRemove; $i++) {
                    unset(self::$cache[$keys[$i]]);
                    unset(self::$ttl[$keys[$i]]);
                }
            }
        }

        self::$cache[$key] = $value;
        self::$ttl[$key] = time() + $ttl;
    }

    /**
     * Supprime une clé du cache
     */
    public static function delete($key) {
        unset(self::$cache[$key]);
        unset(self::$ttl[$key]);
    }

    /**
     * Nettoie les entrées expirées
     */
    public static function cleanExpired() {
        $now = time();
        foreach (self::$ttl as $key => $expires) {
            if ($expires < $now) {
                unset(self::$cache[$key]);
                unset(self::$ttl[$key]);
            }
        }
    }

    /**
     * Vide tout le cache
     */
    public static function clear() {
        self::$cache = [];
        self::$ttl = [];
    }

    /**
     * Vérifie si une clé existe
     */
    public static function has($key) {
        return isset(self::$cache[$key]) && 
               (!isset(self::$ttl[$key]) || self::$ttl[$key] >= time());
    }
}

