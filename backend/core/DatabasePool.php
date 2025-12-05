<?php
/**
 * Pool de connexions à la base de données
 * Permet de gérer plusieurs connexions simultanées pour améliorer les performances
 * sous charge élevée (100+ utilisateurs simultanés)
 * 
 * @package Core
 */

class DatabasePool {
    private static $pool = [];
    private static $maxConnections = 10;
    private static $currentConnections = 0;
    private static $config = null;
    private static $lockFile = null;
    
    /**
     * Initialise le pool de connexions
     */
    private static function init() {
        if (self::$config === null) {
            // Utiliser ConfigLoader si disponible, sinon charger directement
            if (class_exists('ConfigLoader')) {
                self::$config = ConfigLoader::load();
            } else {
                try {
                    self::$config = require __DIR__ . '/../config/config.php';
                } catch (Exception $e) {
                    // Si le chargement de config échoue, utiliser une config minimale
                    if (function_exists('error_log')) {
                        error_log("DatabasePool::init - Failed to load config: " . $e->getMessage());
                    }
                    // Config minimale pour éviter les erreurs fatales
                    // CRITIQUE : En production, ne JAMAIS utiliser de valeurs par défaut pour les secrets
                    $isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';
                    
                    // CRITIQUE : Valider les secrets requis en production
                    if ($isProduction && empty($_ENV['DB_PASS'])) {
                        throw new Exception('DB_PASS requis en production. Configurez la variable d\'environnement.');
                    }
                    
                    self::$config = [
                        'database' => [
                            'host' => $_ENV['DB_HOST'] ?? 'localhost',
                            'dbname' => $_ENV['DB_NAME'] ?? ($isProduction ? null : 'u403742144_mattingmatch'),
                            'username' => $_ENV['DB_USER'] ?? ($isProduction ? null : 'u403742144_dev'),
                            // CRITIQUE : Pas de valeur par défaut pour le mot de passe
                            'password' => $_ENV['DB_PASS'] ?? null,
                            'charset' => 'utf8mb4'
                        ]
                    ];
                }
            }
            self::$lockFile = sys_get_temp_dir() . '/db_pool_lock';
            
            // Nettoyer les connexions inactives au démarrage
            self::cleanupInactiveConnections();
        }
    }
    
    /**
     * Crée une nouvelle connexion PDO
     */
    private static function createConnection() {
        self::init();
        $db = self::$config['database'];
        
        try {
            $dsn = "mysql:host={$db['host']};dbname={$db['dbname']};charset={$db['charset']}";
            $pdo = new PDO($dsn, $db['username'], $db['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_PERSISTENT => false, // Pas de connexion persistante pour éviter les problèmes
                PDO::ATTR_TIMEOUT => 5 // Timeout de 5 secondes
            ]);
            
            // Forcer UTF-8 sur la connexion
            $pdo->exec("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");
            $pdo->exec("SET CHARACTER SET utf8mb4");
            $pdo->exec("SET character_set_connection=utf8mb4");
            
            return $pdo;
        } catch (PDOException $e) {
            // Logger peut ne pas être disponible, utiliser error_log en fallback
            if (class_exists('Logger')) {
                Logger::error("DatabasePool::createConnection - Failed", [
                    'error' => $e->getMessage(),
                    'host' => $db['host']
                ]);
            } else {
                error_log("DatabasePool::createConnection - Failed: " . $e->getMessage());
            }
            throw $e;
        }
    }
    
    /**
     * Récupère une connexion du pool
     * Réutilise une connexion disponible ou en crée une nouvelle si nécessaire
     * 
     * @return PDO Connexion PDO
     */
    public static function getConnection() {
        self::init();
        
        // Nettoyer les connexions inactives périodiquement
        if (rand(1, 100) === 1) { // 1% de chance à chaque appel
            self::cleanupInactiveConnections();
        }
        
        // Chercher une connexion disponible dans le pool
        foreach (self::$pool as $key => &$conn) {
            if (!$conn['in_use'] && self::isConnectionAlive($conn['pdo'])) {
                $conn['in_use'] = true;
                $conn['last_used'] = time();
                return $conn['pdo'];
            } elseif (!$conn['in_use']) {
                // Connexion morte, la supprimer
                unset(self::$pool[$key]);
                self::$currentConnections--;
            }
        }
        
        // Aucune connexion disponible, créer une nouvelle si possible
        if (self::$currentConnections < self::$maxConnections) {
            try {
                $pdo = self::createConnection();
                self::$pool[] = [
                    'pdo' => $pdo,
                    'in_use' => true,
                    'created_at' => time(),
                    'last_used' => time()
                ];
                self::$currentConnections++;
                return $pdo;
            } catch (PDOException $e) {
                // Logger peut ne pas être disponible, utiliser error_log en fallback
                if (class_exists('Logger')) {
                    Logger::error("DatabasePool::getConnection - Failed to create connection", [
                        'error' => $e->getMessage()
                    ]);
                } else {
                    error_log("DatabasePool::getConnection - Failed: " . $e->getMessage());
                }
                throw $e;
            }
        }
        
        // Pool plein, attendre qu'une connexion se libère (avec timeout)
        return self::waitForConnection();
    }
    
    /**
     * Attend qu'une connexion se libère (avec timeout de 5 secondes)
     */
    private static function waitForConnection() {
        $timeout = 5; // 5 secondes
        $start = time();
        
        while ((time() - $start) < $timeout) {
            // Chercher une connexion libérée
            foreach (self::$pool as &$conn) {
                if (!$conn['in_use'] && self::isConnectionAlive($conn['pdo'])) {
                    $conn['in_use'] = true;
                    $conn['last_used'] = time();
                    return $conn['pdo'];
                }
            }
            
            // Attendre 100ms avant de réessayer
            usleep(100000);
        }
        
        // Timeout atteint, créer une connexion temporaire (dépassement du pool)
        if (class_exists('Logger')) {
            Logger::warning("DatabasePool::waitForConnection - Timeout, creating temporary connection", [
                'pool_size' => self::$currentConnections,
                'max_connections' => self::$maxConnections
            ]);
        } else {
            error_log("DatabasePool::waitForConnection - Timeout, pool_size: " . self::$currentConnections);
        }
        
        try {
            return self::createConnection();
        } catch (PDOException $e) {
            if (class_exists('Logger')) {
                Logger::error("DatabasePool::waitForConnection - Failed to create temporary connection", [
                    'error' => $e->getMessage()
                ]);
            } else {
                error_log("DatabasePool::waitForConnection - Failed: " . $e->getMessage());
            }
            throw new Exception("Impossible d'obtenir une connexion à la base de données");
        }
    }
    
    /**
     * Libère une connexion du pool
     * 
     * @param PDO $pdo Connexion à libérer
     */
    public static function releaseConnection($pdo) {
        foreach (self::$pool as &$conn) {
            if ($conn['pdo'] === $pdo) {
                $conn['in_use'] = false;
                $conn['last_used'] = time();
                return;
            }
        }
        
        // Connexion non trouvée dans le pool (connexion temporaire), la fermer
        $pdo = null;
    }
    
    /**
     * Vérifie si une connexion est toujours vivante
     * 
     * @param PDO $pdo Connexion à vérifier
     * @return bool True si la connexion est vivante
     */
    private static function isConnectionAlive($pdo) {
        try {
            $pdo->query("SELECT 1");
            return true;
        } catch (PDOException $e) {
            return false;
        }
    }
    
    /**
     * Nettoie les connexions inactives (plus de 5 minutes d'inactivité)
     */
    private static function cleanupInactiveConnections() {
        $maxIdleTime = 300; // 5 minutes
        $now = time();
        
        foreach (self::$pool as $key => &$conn) {
            if (!$conn['in_use'] && ($now - $conn['last_used']) > $maxIdleTime) {
                // Fermer la connexion
                $conn['pdo'] = null;
                unset(self::$pool[$key]);
                self::$currentConnections--;
            }
        }
        
        // Réindexer le tableau
        self::$pool = array_values(self::$pool);
    }
    
    /**
     * Ferme toutes les connexions du pool
     */
    public static function closeAll() {
        foreach (self::$pool as &$conn) {
            $conn['pdo'] = null;
        }
        self::$pool = [];
        self::$currentConnections = 0;
    }
    
    /**
     * Retourne les statistiques du pool
     * 
     * @return array Statistiques du pool
     */
    public static function getStats() {
        self::init();
        return [
            'total_connections' => self::$currentConnections,
            'max_connections' => self::$maxConnections,
            'available_connections' => count(array_filter(self::$pool, function($conn) {
                return !$conn['in_use'];
            })),
            'in_use_connections' => count(array_filter(self::$pool, function($conn) {
                return $conn['in_use'];
            }))
        ];
    }
}

