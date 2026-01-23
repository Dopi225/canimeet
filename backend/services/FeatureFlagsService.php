<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service de feature flags
 * Permet d'activer/désactiver des features sans déploiement
 * Supporte A/B testing et rollback instantané
 */
class FeatureFlagsService {
    private $db;
    private static $cache = [];
    private static $cacheExpiry = 300; // 5 minutes
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->initTable();
    }
    
    /**
     * Initialise la table des feature flags
     */
    private function initTable() {
        try {
            $this->db->query("
                CREATE TABLE IF NOT EXISTS feature_flags (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    flag_key VARCHAR(100) NOT NULL UNIQUE,
                    enabled BOOLEAN DEFAULT FALSE,
                    rollout_percentage INT DEFAULT 0,
                    target_users JSON,
                    metadata JSON,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_key (flag_key),
                    INDEX idx_enabled (enabled)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            ");
        } catch (\Exception $e) {
            Logger::error('FeatureFlagsService: Erreur lors de l\'initialisation', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Vérifie si un feature flag est activé pour un utilisateur
     * @param string $flagKey Clé du flag
     * @param int|null $userId ID de l'utilisateur (optionnel)
     * @return bool
     */
    public function isEnabled($flagKey, $userId = null) {
        // Vérifier le cache
        $cacheKey = "{$flagKey}_{$userId}";
        if (isset(self::$cache[$cacheKey]) && 
            (time() - self::$cache[$cacheKey]['timestamp']) < self::$cacheExpiry) {
            return self::$cache[$cacheKey]['value'];
        }
        
        try {
            $flag = $this->db->fetchOne(
                "SELECT enabled, rollout_percentage, target_users 
                 FROM feature_flags 
                 WHERE flag_key = ?",
                [$flagKey]
            );
            
            if (!$flag) {
                // Flag n'existe pas = désactivé par défaut
                $result = false;
            } elseif (!$flag['enabled']) {
                // Flag désactivé globalement
                $result = false;
            } elseif ($flag['rollout_percentage'] === 100) {
                // 100% = activé pour tous
                $result = true;
            } elseif ($userId === null) {
                // Pas d'utilisateur = désactivé
                $result = false;
            } else {
                // Vérifier si l'utilisateur est dans la liste cible
                $targetUsers = json_decode($flag['target_users'] ?? '[]', true);
                if (in_array($userId, $targetUsers)) {
                    $result = true;
                } else {
                    // Rollout par pourcentage (hash stable)
                    $hash = crc32("{$flagKey}_{$userId}");
                    $percentage = abs($hash % 100);
                    $result = $percentage < $flag['rollout_percentage'];
                }
            }
            
            // Mettre en cache
            self::$cache[$cacheKey] = [
                'value' => $result,
                'timestamp' => time()
            ];
            
            return $result;
        } catch (\Exception $e) {
            Logger::error('FeatureFlagsService: Erreur lors de la vérification', [
                'flag_key' => $flagKey,
                'error' => $e->getMessage()
            ]);
            // En cas d'erreur, retourner false (sécurité)
            return false;
        }
    }
    
    /**
     * Crée ou met à jour un feature flag
     * @param string $flagKey Clé du flag
     * @param bool $enabled Activé ou non
     * @param int $rolloutPercentage Pourcentage de rollout (0-100)
     * @param array $targetUsers Liste d'IDs utilisateurs cibles
     * @param array $metadata Métadonnées additionnelles
     */
    public function setFlag($flagKey, $enabled = false, $rolloutPercentage = 0, $targetUsers = [], $metadata = []) {
        try {
            $this->db->query(
                "INSERT INTO feature_flags (flag_key, enabled, rollout_percentage, target_users, metadata)
                 VALUES (?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE
                    enabled = VALUES(enabled),
                    rollout_percentage = VALUES(rollout_percentage),
                    target_users = VALUES(target_users),
                    metadata = VALUES(metadata),
                    updated_at = CURRENT_TIMESTAMP",
                [
                    $flagKey,
                    $enabled ? 1 : 0,
                    max(0, min(100, $rolloutPercentage)),
                    json_encode($targetUsers),
                    json_encode($metadata)
                ]
            );
            
            // Invalider le cache
            $this->clearCache($flagKey);
            
            Logger::info('FeatureFlagsService: Flag mis à jour', [
                'flag_key' => $flagKey,
                'enabled' => $enabled,
                'rollout_percentage' => $rolloutPercentage
            ]);
            
            return true;
        } catch (\Exception $e) {
            Logger::error('FeatureFlagsService: Erreur lors de la mise à jour', [
                'flag_key' => $flagKey,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Supprime un feature flag
     */
    public function deleteFlag($flagKey) {
        try {
            $this->db->query("DELETE FROM feature_flags WHERE flag_key = ?", [$flagKey]);
            $this->clearCache($flagKey);
            return true;
        } catch (\Exception $e) {
            Logger::error('FeatureFlagsService: Erreur lors de la suppression', [
                'flag_key' => $flagKey,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Récupère tous les feature flags
     */
    public function getAllFlags() {
        try {
            return $this->db->fetchAll("SELECT * FROM feature_flags ORDER BY flag_key");
        } catch (\Exception $e) {
            Logger::error('FeatureFlagsService: Erreur lors de la récupération', [
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
    
    /**
     * Vide le cache pour un flag spécifique ou tous les flags
     */
    private function clearCache($flagKey = null) {
        if ($flagKey === null) {
            self::$cache = [];
        } else {
            // Supprimer toutes les entrées de cache pour ce flag
            foreach (array_keys(self::$cache) as $key) {
                if (strpos($key, $flagKey) === 0) {
                    unset(self::$cache[$key]);
                }
            }
        }
    }
}
