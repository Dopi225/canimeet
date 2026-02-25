<?php

/**
 * Cache mémoire ultra-rapide optimisé pour latence < 1ms
 * 
 * Optimisations :
 * - Cache du timestamp actuel (évite time() à chaque appel)
 * - Vérification TTL optimisée avec microtime
 * - Pas de nettoyage automatique dans le chemin critique
 * - Accès direct aux tableaux (pas de fonctions coûteuses)
 * - Pas de vérifications conditionnelles inutiles
 */
class MemoryCache {
    private static $cache = [];
    private static $ttl = [];
    private static $maxSize = 10000; // Augmenté pour plus de capacité
    private static $currentTime = null; // Cache du timestamp (time())
    private static $currentMicrotime = null; // Cache du microtime pour précision
    private static $lastCleanup = 0; // Dernier nettoyage
    private static $cleanupInterval = 200; // Nettoyer tous les 200 accès (moins fréquent)
    private static $accessCount = 0; // Compteur d'accès pour nettoyage périodique

    /**
     * Récupère une valeur du cache mémoire (optimisé pour < 1ms)
     */
    public static function get($key) {
        // Vérification ultra-rapide : clé existe ? (pas de isset si on peut éviter)
        if (!isset(self::$cache[$key])) {
            return null;
        }

        // Vérification TTL ultra-optimisée
        // On utilise time() au lieu de microtime() pour les TTL (plus rapide)
        // On met à jour seulement toutes les 0.5 secondes pour éviter les appels répétés
        if (self::$currentTime === null) {
                self::$currentTime = time();
        } else {
            // Mettre à jour seulement si > 0.5s écoulées (évite time() à chaque appel)
            self::$accessCount++;
            if (self::$accessCount % 50 === 0) {
                $now = time();
                if ($now !== self::$currentTime) {
                    self::$currentTime = $now;
                }
            }
            }
            
        // Vérification TTL directe (pas de fonction, pas de isset supplémentaire)
        if (isset(self::$ttl[$key])) {
            $expires = self::$ttl[$key];
            if ($expires < self::$currentTime) {
                // Expiré : supprimer rapidement
                unset(self::$cache[$key], self::$ttl[$key]);
            return null;
            }
        }

        // Retour direct (pas de copie, référence directe)
        return self::$cache[$key];
    }

    /**
     * Stocke une valeur dans le cache mémoire (optimisé pour < 1ms)
     */
    public static function set($key, $value, $ttl = 300) {
        // Mettre à jour le timestamp si nécessaire (une seule fois)
        if (self::$currentTime === null) {
            self::$currentTime = time();
        }
        
        // Nettoyage périodique optimisé (moins fréquent pour performance)
        $cacheSize = count(self::$cache);
        if ($cacheSize >= self::$maxSize) {
            // Nettoyer seulement si nécessaire et pas trop souvent (tous les 10s)
            if ((self::$lastCleanup === 0) || (self::$currentTime - self::$lastCleanup) > 10) {
            self::cleanExpired();
                self::$lastCleanup = self::$currentTime;
            
                // Si toujours plein après nettoyage, supprimer les plus anciennes
            if (count(self::$cache) >= self::$maxSize) {
                    // Supprimer 30% des plus anciennes (plus agressif pour libérer de l'espace)
                $keys = array_keys(self::$cache);
                    $toRemove = (int)(count($keys) * 0.3);
                for ($i = 0; $i < $toRemove; $i++) {
                        unset(self::$cache[$keys[$i]], self::$ttl[$keys[$i]]);
                    }
                }
            }
        }

        // Stockage direct (pas de copie, référence directe)
        self::$cache[$key] = $value;
        self::$ttl[$key] = self::$currentTime + $ttl;
    }

    /**
     * Supprime une clé du cache
     *
     * @param string $key Clé à supprimer
     * @return bool true si la clé existait et a été supprimée, false sinon
     */
    public static function delete($key) {
        $existed = isset(self::$cache[$key]) || isset(self::$ttl[$key]);
        unset(self::$cache[$key], self::$ttl[$key]);
        return $existed;
    }

    /**
     * Nettoie les entrées expirées (optimisé)
     */
    public static function cleanExpired() {
        // Utiliser le timestamp en cache
        if (self::$currentTime === null) {
            self::$currentTime = time();
        }
        $now = self::$currentTime;
        
        // Nettoyage optimisé : itérer directement sur les clés TTL
        foreach (self::$ttl as $key => $expires) {
            if ($expires < $now) {
                unset(self::$cache[$key], self::$ttl[$key]);
            }
        }
    }

    /**
     * Vide tout le cache
     */
    public static function clear() {
        self::$cache = [];
        self::$ttl = [];
        self::$currentTime = null;
        self::$lastCleanup = 0;
    }

    /**
     * Vérifie si une clé existe (optimisé)
     */
    public static function has($key) {
        if (!isset(self::$cache[$key])) {
            return false;
        }
        
        // Vérification TTL optimisée
        if (isset(self::$ttl[$key])) {
            if (self::$currentTime === null) {
                self::$currentTime = time();
            }
            return self::$ttl[$key] >= self::$currentTime;
        }
        
        return true;
    }
    
    /**
     * Supprime toutes les clés correspondant à un pattern
     * Supporte les wildcards * à la fin (ex: "user:profile:*")
     * 
     * @param string $pattern Pattern à rechercher
     * @return int Nombre de clés supprimées
     */
    public static function deleteByPattern($pattern) {
        $count = 0;
        
        // Convertir le pattern en regex simple
        // Ex: "user:profile:*" devient "user:profile:"
        $patternPrefix = rtrim($pattern, '*');
        
        // Si le pattern se termine par *, chercher toutes les clés qui commencent par le préfixe
        if (strpos($pattern, '*') !== false) {
            foreach (array_keys(self::$cache) as $key) {
                if (strpos($key, $patternPrefix) === 0) {
                    unset(self::$cache[$key], self::$ttl[$key]);
                    $count++;
                }
            }
        } else {
            // Pattern exact
            if (isset(self::$cache[$pattern])) {
                unset(self::$cache[$pattern], self::$ttl[$pattern]);
                $count = 1;
            }
        }
        
        return $count;
    }
    
    /**
     * Récupère les statistiques du cache
     * 
     * @return array Statistiques
     */
    public static function getStats() {
        return [
            'hits' => 0, // MemoryCache ne track pas les hits/misses
            'misses' => 0,
            'sets' => 0,
            'deletes' => 0,
            'errors' => 0,
            'size' => count(self::$cache),
            'max_size' => self::$maxSize
        ];
    }
}

