<?php
/**
 * Système de cache basé sur les fichiers
 * Optimise les performances en mettant en cache les données fréquemment accédées
 * 
 * @package Core
 */
class Cache {
    private static $cacheDir = null;
    private static $defaultTtl = 3600; // 1 heure par défaut

    /**
     * Initialise le répertoire de cache
     */
    private static function init() {
        if (self::$cacheDir === null) {
            $config = require __DIR__ . '/../config/config.php';
            $cachePath = $config['cache']['path'] ?? sys_get_temp_dir() . '/mattingmatch_cache';
            self::$cacheDir = $cachePath;
            
            // Créer le répertoire s'il n'existe pas
            if (!is_dir(self::$cacheDir)) {
                mkdir(self::$cacheDir, 0755, true);
            }
        }
    }

    /**
     * Récupère une valeur du cache
     * 
     * @param string $key Clé du cache
     * @return mixed|null Valeur en cache ou null si expirée/inexistante
     */
    public static function get($key) {
        self::init();
        $file = self::getCacheFile($key);
        
        if (!file_exists($file)) {
            return null;
        }
        
        $data = json_decode(file_get_contents($file), true);
        
        if (!$data) {
            return null;
        }
        
        // Vérifier l'expiration
        if (isset($data['expires_at']) && $data['expires_at'] < time()) {
            self::delete($key);
            return null;
        }
        
        return $data['value'] ?? null;
    }

    /**
     * Stocke une valeur dans le cache
     * 
     * @param string $key Clé du cache
     * @param mixed $value Valeur à stocker
     * @param int|null $ttl Durée de vie en secondes (null = valeur par défaut)
     * @return bool true si succès
     */
    public static function set($key, $value, $ttl = null) {
        self::init();
        $file = self::getCacheFile($key);
        
        $ttl = $ttl ?? self::$defaultTtl;
        $data = [
            'value' => $value,
            'expires_at' => time() + $ttl,
            'created_at' => time()
        ];
        
        return file_put_contents($file, json_encode($data)) !== false;
    }

    /**
     * Supprime une clé du cache
     * 
     * @param string $key Clé à supprimer
     * @return bool true si supprimé
     */
    public static function delete($key) {
        self::init();
        $file = self::getCacheFile($key);
        
        if (file_exists($file)) {
            return unlink($file);
        }
        
        return true;
    }

    /**
     * Supprime toutes les clés correspondant à un préfixe
     * Utile pour invalider un groupe de caches (ex: tous les caches de matching)
     * 
     * Pour les caches de matching, on supprime tous les caches qui contiennent des profils
     * pour un petId donné. Comme les clés sont hashées, on doit vérifier le contenu.
     * 
     * @param string $prefix Préfixe des clés à supprimer (ex: "potential_matches_123_")
     * @return int Nombre de fichiers supprimés
     */
    public static function deleteByPrefix($prefix) {
        self::init();
        $count = 0;
        
        // Extraire le petId du préfixe si c'est un cache de matching
        // Format attendu: "potential_matches_{petId}_"
        $petId = null;
        if (preg_match('/potential_matches_(\d+)_/', $prefix, $matches)) {
            $petId = (int)$matches[1];
        }
        
        // Si on a un petId, on supprime tous les caches de matching pour ce pet
        // Sinon, on supprime tous les caches qui correspondent au préfixe
        $files = glob(self::$cacheDir . '/*.cache');
        
        foreach ($files as $file) {
            if (!is_file($file)) {
                continue;
            }
            
            $content = @file_get_contents($file);
            if (!$content) {
                continue;
            }
            
            $data = @json_decode($content, true);
            if (!$data || !isset($data['value'])) {
                continue;
            }
            
            // Si c'est un cache de matching (contient des profils)
            if (is_array($data['value']) && !empty($data['value'])) {
                $firstItem = $data['value'][0];
                
                // Vérifier si c'est un profil (a un id et potentiellement compatibility_score)
                if (isset($firstItem['id']) && (isset($firstItem['compatibility_score']) || isset($firstItem['name']))) {
                    // Si on a un petId spécifique, on vérifie que les profils sont pour ce pet
                    // Sinon, on supprime tous les caches de matching
                    if ($petId !== null) {
                        // Pour un petId spécifique, on supprime tous les caches de matching
                        // car ils peuvent contenir des résultats pour ce pet
                        if (unlink($file)) {
                            $count++;
                        }
                    } else {
                        // Pas de petId spécifique, on supprime tous les caches de matching
                        if (unlink($file)) {
                            $count++;
                        }
                    }
                }
            }
        }
        
        return $count;
    }

    /**
     * Vérifie si une clé existe dans le cache
     * 
     * @param string $key Clé à vérifier
     * @return bool true si existe et non expirée
     */
    public static function has($key) {
        return self::get($key) !== null;
    }

    /**
     * Vide tout le cache
     * 
     * @return int Nombre de fichiers supprimés
     */
    public static function clear() {
        self::init();
        $count = 0;
        $files = glob(self::$cacheDir . '/*');
        
        foreach ($files as $file) {
            if (is_file($file) && unlink($file)) {
                $count++;
            }
        }
        
        return $count;
    }

    /**
     * Nettoie les entrées expirées du cache
     * À appeler périodiquement (cron) pour libérer de l'espace
     * 
     * @return int Nombre de fichiers supprimés
     */
    public static function cleanExpired() {
        self::init();
        $count = 0;
        $files = glob(self::$cacheDir . '/*');
        $now = time();
        
        foreach ($files as $file) {
            if (!is_file($file)) {
                continue;
            }
            
            $data = json_decode(file_get_contents($file), true);
            if ($data && isset($data['expires_at']) && $data['expires_at'] < $now) {
                if (unlink($file)) {
                    $count++;
                }
            }
        }
        
        return $count;
    }

    /**
     * Génère le chemin du fichier de cache
     * 
     * @param string $key Clé du cache
     * @return string Chemin du fichier
     */
    private static function getCacheFile($key) {
        return self::$cacheDir . '/' . md5($key) . '.cache';
    }

    /**
     * Récupère ou calcule une valeur avec cache automatique
     * Si la valeur n'est pas en cache, appelle $callback pour la calculer
     * 
     * @param string $key Clé du cache
     * @param callable $callback Fonction qui calcule la valeur si absente
     * @param int|null $ttl Durée de vie en secondes
     * @return mixed Valeur en cache ou calculée
     */
    public static function remember($key, $callback, $ttl = null) {
        $value = self::get($key);
        
        if ($value !== null) {
            return $value;
        }
        
        $value = call_user_func($callback);
        self::set($key, $value, $ttl);
        
        return $value;
    }
}

