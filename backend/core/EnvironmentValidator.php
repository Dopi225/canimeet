<?php
/**
 * Validateur d'environnement - Vérifie que toutes les variables d'environnement requises sont présentes
 * S'exécute au démarrage de l'application
 */

// Les dépendances seront chargées via index.php
// Ne pas require ici pour éviter les problèmes de chargement circulaire

class EnvironmentValidator {
    private static $errors = [];
    private static $warnings = [];
    private static $validated = false; // Flag pour éviter les validations répétées
    private static $cacheFile = null; // Fichier de cache pour persister entre requêtes
    
    /**
     * Initialise le fichier de cache
     */
    private static function initCache() {
        if (self::$cacheFile === null) {
            $cacheDir = __DIR__ . '/../cache';
            if (!is_dir($cacheDir)) {
                @mkdir($cacheDir, 0755, true);
            }
            self::$cacheFile = $cacheDir . '/env_validated.flag';
        }
    }
    
    /**
     * Vérifie si la validation a déjà été effectuée (via fichier de cache)
     */
    private static function isCached() {
        self::initCache();
        // Vérifier si le fichier existe et a moins de 1 heure
        if (file_exists(self::$cacheFile)) {
            $mtime = filemtime(self::$cacheFile);
            // Si le fichier a moins de 1 heure, considérer comme validé
            if ($mtime && (time() - $mtime) < 3600) {
                return true;
            }
        }
        return false;
    }
    
    /**
     * Marque la validation comme effectuée (via fichier de cache)
     */
    private static function markAsValidated() {
        self::initCache();
        @file_put_contents(self::$cacheFile, time());
    }
    
    /**
     * Log un message si Logger est disponible
     */
    private static function log($level, $message, $context = []) {
        if (class_exists('Logger')) {
            Logger::$level($message, $context);
        }
    }
    
    /**
     * Valide toutes les variables d'environnement requises
     * @param bool $force Forcer la validation même si déjà effectuée
     * @return bool True si toutes les variables sont présentes, false sinon
     */
    public static function validate($force = false) {
        // Ne valider qu'une seule fois (sauf si forcé)
        // Vérifier d'abord le cache fichier (persiste entre requêtes)
        if (!self::$validated && self::isCached() && !$force) {
            self::$validated = true;
            return true; // Considérer comme valide si cache existe
        }
        
        if (self::$validated && !$force) {
            return empty(self::$errors);
        }
        
        // Réinitialiser seulement si on force ou si pas encore validé
        if ($force || !self::$validated) {
            self::$errors = [];
            self::$warnings = [];
        }
        
        // Charger la config pour vérifier les valeurs par défaut
        $config = require __DIR__ . '/../config/config.php';
        
        // Variables critiques (erreur si manquantes ET pas de valeur par défaut dans config)
        $required = [
            'DB_HOST' => ['env' => 'DB_HOST', 'config' => $config['database']['host'] ?? null, 'desc' => 'Hôte de la base de données'],
            'DB_NAME' => ['env' => 'DB_NAME', 'config' => $config['database']['dbname'] ?? null, 'desc' => 'Nom de la base de données'],
            'DB_USER' => ['env' => 'DB_USER', 'config' => $config['database']['username'] ?? null, 'desc' => 'Utilisateur de la base de données'],
            'DB_PASS' => ['env' => 'DB_PASS', 'config' => $config['database']['password'] ?? null, 'desc' => 'Mot de passe de la base de données'],
            'JWT_SECRET' => ['env' => 'JWT_SECRET', 'config' => $config['jwt']['secret'] ?? null, 'desc' => 'Secret JWT (minimum 32 caractères)']
        ];
        
        foreach ($required as $key => $info) {
            $value = $_ENV[$info['env']] ?? $info['config'];
            if (empty($value)) {
                self::$errors[] = "Variable d'environnement manquante: {$info['env']} ({$info['desc']})";
            }
        }
        
        // Vérifier la longueur du JWT_SECRET
        $jwtSecret = $_ENV['JWT_SECRET'] ?? $config['jwt']['secret'] ?? null;
        if (!empty($jwtSecret) && strlen($jwtSecret) < 32) {
            self::$warnings[] = "JWT_SECRET est trop court (minimum 32 caractères recommandé)";
        }
        
        // Variables optionnelles (avertissement si manquantes ET pas de valeur par défaut)
        $optional = [
            'APP_ENV' => ['env' => 'APP_ENV', 'config' => $config['environment'] ?? null, 'desc' => 'Environnement de l\'application (production/development)'],
            'ENCRYPTION_KEY' => ['env' => 'ENCRYPTION_KEY', 'config' => $config['encryption']['key'] ?? null, 'desc' => 'Clé de chiffrement']
        ];
        
        foreach ($optional as $key => $info) {
            $value = $_ENV[$info['env']] ?? $info['config'];
            if (empty($value)) {
                self::$warnings[] = "Variable d'environnement optionnelle manquante: {$info['env']} ({$info['desc']})";
            }
        }
        
        // Logger les erreurs et avertissements UNE SEULE FOIS (seulement si pas encore validé)
        if (!self::$validated) {
            if (!empty(self::$errors)) {
                foreach (self::$errors as $error) {
                    self::log('error', 'EnvironmentValidator: ' . $error);
                }
            }
            
            if (!empty(self::$warnings)) {
                foreach (self::$warnings as $warning) {
                    self::log('warning', 'EnvironmentValidator: ' . $warning);
                }
            }
        }
        
        // Marquer comme validé et créer le cache
        if (empty(self::$errors)) {
            self::$validated = true;
            self::markAsValidated();
        }
        
        return empty(self::$errors);
    }
    
    /**
     * Vérifie la connexion à la base de données
     * @return bool True si la connexion fonctionne, false sinon
     */
    public static function validateDatabase() {
        try {
            $db = Database::getInstance();
            $db->query("SELECT 1");
            return true;
        } catch (Exception $e) {
            self::log('error', 'EnvironmentValidator: Database connection failed', [
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Vérifie que les extensions PHP requises sont chargées
     * @return bool True si toutes les extensions sont présentes, false sinon
     */
    public static function validateExtensions() {
        $required = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'];
        $missing = [];
        
        foreach ($required as $ext) {
            if (!extension_loaded($ext)) {
                $missing[] = $ext;
            }
        }
        
        if (!empty($missing)) {
            foreach ($missing as $ext) {
                self::log('error', "EnvironmentValidator: Extension PHP manquante: $ext");
            }
            return false;
        }
        
        return true;
    }
    
    /**
     * Vérifie les permissions sur les dossiers critiques
     * @return bool True si les permissions sont correctes, false sinon
     */
    public static function validatePermissions() {
        $dirs = [
            __DIR__ . '/../logs' => 'Dossier de logs',
            __DIR__ . '/../cache' => 'Dossier de cache',
            __DIR__ . '/../public/uploads' => 'Dossier d\'uploads'
        ];
        
        $errors = [];
        
        foreach ($dirs as $dir => $description) {
            if (!is_dir($dir)) {
                try {
                    mkdir($dir, 0755, true);
                } catch (Exception $e) {
                    $errors[] = "Impossible de créer le dossier: $description ($dir)";
                }
            }
            
            if (is_dir($dir) && !is_writable($dir)) {
                $errors[] = "Dossier non accessible en écriture: $description ($dir)";
            }
        }
        
        if (!empty($errors)) {
            foreach ($errors as $error) {
                self::log('error', 'EnvironmentValidator: ' . $error);
            }
            return false;
        }
        
        return true;
    }
    
    /**
     * Retourne les erreurs détectées
     * @return array
     */
    public static function getErrors() {
        return self::$errors;
    }
    
    /**
     * Retourne les avertissements détectés
     * @return array
     */
    public static function getWarnings() {
        return self::$warnings;
    }
    
    /**
     * Exécute toutes les validations
     * @param bool $force Forcer la validation même si déjà effectuée
     * @return bool True si tout est OK, false sinon
     */
    public static function validateAll($force = false) {
        // Ne valider qu'une seule fois (sauf si forcé)
        // Vérifier d'abord le cache fichier (persiste entre requêtes)
        if (!self::$validated && self::isCached() && !$force) {
            self::$validated = true;
            return true; // Considérer comme valide si cache existe
        }
        
        if (self::$validated && !$force) {
            return empty(self::$errors);
        }
        
        $valid = true;
        
        $valid = self::validate($force) && $valid;
        
        // Valider extensions et permissions seulement si pas encore validé
        if (!self::$validated || $force) {
            $valid = self::validateExtensions() && $valid;
            $valid = self::validatePermissions() && $valid;
            
            // La validation DB peut échouer temporairement, on ne bloque pas le démarrage
            self::validateDatabase();
        }
        
        // Marquer comme validé
        self::$validated = true;
        if ($valid) {
            self::markAsValidated();
        }
        
        return $valid;
    }
}

