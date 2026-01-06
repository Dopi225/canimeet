<?php
/**
 * 🎯 SERVICE FEATURE FLAGS & KILL SWITCHES - GOD MODE
 * 
 * Permet à l'admin de contrôler TOUTES les features en temps réel :
 * - Activer/désactiver des features
 * - Modes dégradés
 * - Kill switches d'urgence
 */

class FeatureFlagsService { 
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->ensureTableExists();
    }
    
    /**
     * Crée la table si elle n'existe pas
     */
    private function ensureTableExists() {
        try {
            $this->db->query("
                CREATE TABLE IF NOT EXISTS feature_flags (
                    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
                    flag_key VARCHAR(100) UNIQUE NOT NULL,
                    flag_value TEXT NOT NULL,
                    description TEXT NULL,
                    is_kill_switch BOOLEAN DEFAULT FALSE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_flag_key (flag_key),
                    INDEX idx_is_kill_switch (is_kill_switch)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
            ");
        } catch (Exception $e) {
            Logger::warning('FeatureFlagsService::ensureTableExists - ' . $e->getMessage());
        }
    }
    
    /**
     * Récupère la valeur d'un feature flag
     */
    public function getFlag($key, $default = false) {
        try {
            $result = $this->db->fetchOne(
                "SELECT flag_value FROM feature_flags WHERE flag_key = ?",
                [$key]
            );
            
            if ($result) {
                $value = json_decode($result['flag_value'], true);
                return $value !== null ? $value : $result['flag_value'];
            }
            
            return $default;
        } catch (Exception $e) {
            Logger::warning('FeatureFlagsService::getFlag - ' . $e->getMessage());
            return $default;
        }
    }
    
    /**
     * Définit un feature flag
     */
    public function setFlag($key, $value, $description = null, $isKillSwitch = false) {
        try {
            $valueJson = is_string($value) ? $value : json_encode($value, JSON_UNESCAPED_UNICODE);
            
            $this->db->query(
                "INSERT INTO feature_flags (flag_key, flag_value, description, is_kill_switch)
                 VALUES (?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE 
                 flag_value = VALUES(flag_value),
                 description = VALUES(description),
                 is_kill_switch = VALUES(is_kill_switch),
                 updated_at = CURRENT_TIMESTAMP",
                [$key, $valueJson, $description, $isKillSwitch ? 1 : 0]
            );
            
            return true;
        } catch (Exception $e) {
            Logger::error('FeatureFlagsService::setFlag - ' . $e->getMessage());
            return false;
        }
    }
    
    /**
     * Récupère tous les feature flags
     */
    public function getAllFlags() {
        try {
            $flags = $this->db->fetchAll(
                "SELECT flag_key, flag_value, description, is_kill_switch, updated_at
                 FROM feature_flags
                 ORDER BY is_kill_switch DESC, flag_key ASC"
            );
            
            foreach ($flags as &$flag) {
                $value = json_decode($flag['flag_value'], true);
                $flag['flag_value'] = $value !== null ? $value : $flag['flag_value'];
            }
            
            return $flags;
        } catch (Exception $e) {
            Logger::error('FeatureFlagsService::getAllFlags - ' . $e->getMessage());
            return [];
        }
    }
    
    /**
     * Supprime un feature flag
     */
    public function deleteFlag($key) {
        try {
            $this->db->query(
                "DELETE FROM feature_flags WHERE flag_key = ?",
                [$key]
            );
            return true;
        } catch (Exception $e) {
            Logger::error('FeatureFlagsService::deleteFlag - ' . $e->getMessage());
            return false;
        }
    }
    
    /**
     * Vérifie si une feature est activée
     */
    public function isEnabled($key, $default = false) {
        $value = $this->getFlag($key, $default);
        return filter_var($value, FILTER_VALIDATE_BOOLEAN);
    }
    
    /**
     * Récupère tous les kill switches
     */
    public function getKillSwitches() {
        try {
            $switches = $this->db->fetchAll(
                "SELECT flag_key, flag_value, description, updated_at
                 FROM feature_flags
                 WHERE is_kill_switch = 1
                 ORDER BY updated_at DESC"
            );
            
            foreach ($switches as &$switch) {
                $value = json_decode($switch['flag_value'], true);
                $switch['flag_value'] = $value !== null ? $value : $switch['flag_value'];
            }
            
            return $switches;
        } catch (Exception $e) {
            Logger::error('FeatureFlagsService::getKillSwitches - ' . $e->getMessage());
            return [];
        }
    }
}

