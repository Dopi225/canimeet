<?php

class Database {
    private static $instance = null;
    private $connection;
    private $config;

    private function __construct() {
        try {
        $this->config = require __DIR__ . '/../config/config.php';
        } catch (Exception $e) {
            // Si config.php lance une exception, logger et continuer avec des valeurs par défaut
            if (class_exists('Logger')) {
                Logger::error('Database::__construct - Config loading failed', [
                    'error' => $e->getMessage()
                ]);
            }
            // Utiliser des valeurs par défaut pour éviter un crash complet
            $this->config = [
                'database' => [
                    'host' => $_ENV['DB_HOST'] ?? 'localhost',
                    'port' => $_ENV['DB_PORT'] ?? '3306',
                    'dbname' => $_ENV['DB_NAME'] ?? '',
                    'username' => $_ENV['DB_USER'] ?? '',
                    'password' => $_ENV['DB_PASS'] ?? '',
                    'charset' => 'utf8mb4'
                ],
                'environment' => $_ENV['APP_ENV'] ?? 'production'
            ];
        }
        
        $db = $this->config['database'];
        
        try {
            // Vérifier que les credentials sont présents
            if (empty($db['host']) || empty($db['dbname']) || empty($db['username'])) {
                throw new PDOException('Database configuration incomplete');
            }
            
            // Construire le DSN avec support du port
            $port = isset($db['port']) && !empty($db['port']) ? $db['port'] : 3306;
            $dsn = "mysql:host={$db['host']};port={$port};dbname={$db['dbname']};charset={$db['charset']}";
            $this->connection = new PDO($dsn, $db['username'], $db['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false,
                PDO::ATTR_TIMEOUT => 5, // Timeout de 5 secondes
                PDO::ATTR_PERSISTENT => false // Pas de connexion persistante pour éviter les problèmes
            ]);
            
            // Forcer UTF-8 sur la connexion
            $this->connection->exec("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");
            $this->connection->exec("SET CHARACTER SET utf8mb4");
            $this->connection->exec("SET character_set_connection=utf8mb4");
        } catch (PDOException $e) {
            // Logger l'erreur avant de répondre
            if (class_exists('Logger')) {
                Logger::error('Database::__construct - Connection failed', [
                    'error' => $e->getMessage(),
                    'host' => $db['host'] ?? 'unknown',
                    'dbname' => $db['dbname'] ?? 'unknown'
                ]);
            }
            
            // 🔥 FIX CLI : Détecter si on est en mode CLI pour ne pas envoyer de headers HTTP
            $isCli = php_sapi_name() === 'cli';
            
            // Utiliser Response si disponible et pas en CLI, sinon fallback
            if (class_exists('Response') && !$isCli) {
                Response::error('Database connection failed', 503);
            } else {
                // En mode CLI, ne pas envoyer de headers HTTP
                if (!$isCli) {
                    http_response_code(503);
                    header('Content-Type: application/json');
                }
                $isProduction = ($this->config['environment'] ?? 'production') === 'production';
                $errorMessage = $isProduction ? 'Service temporairement indisponible' : 'Database connection failed';
                
                if ($isCli) {
                    // En mode CLI, afficher l'erreur en texte brut
                    echo "❌ Erreur de connexion à la base de données: $errorMessage\n";
                } else {
                    // En mode HTTP, retourner JSON
                    echo json_encode([
                        'success' => false,
                        'error' => $errorMessage
                    ]);
                }
            }
            exit(1);
        }
    }

    public static function getInstance() {
        if (self::$instance === null) {
            self::$instance = new self();
        }
        return self::$instance;
    }

    public function getConnection() {
        return $this->connection;
    }

    public function query($sql, $params = []) {
        try {
            // Vérifier que la connexion est active
            if ($this->connection === null) {
                throw new PDOException('Database connection not initialized');
            }
            
            // PROTECTION SQL INJECTION RENFORCÉE - AUDIT 2025
            // CRITIQUE : Détecter TOUTES les tentatives de concaténation SQL dangereuse
            
            // 1. Détecter les variables PHP interpolées (${var}, $var)
            if (preg_match('/\$\{[^}]+\}|\$[a-zA-Z_][a-zA-Z0-9_]*/', $sql)) {
                if (class_exists('Logger')) {
                    Logger::error('SQL Injection risk detected: variable interpolation in SQL', [
                        'sql_preview' => substr($sql, 0, 200),
                        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown'
                    ]);
                }
                throw new PDOException('SQL injection risk: variable interpolation detected');
            }
            
            // 2. Détecter les concaténations avec . (point) dans le SQL
            if (preg_match('/["\']\s*\.\s*\$|\$\s*\.\s*["\']/', $sql)) {
                if (class_exists('Logger')) {
                    Logger::error('SQL Injection risk detected: string concatenation in SQL', [
                        'sql_preview' => substr($sql, 0, 200),
                        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown'
                    ]);
                }
                throw new PDOException('SQL injection risk: string concatenation detected');
            }
            
            // 3. Vérifier qu'il n'y a pas de requêtes multiples (séparées par ;)
            // Sauf si c'est une procédure stockée autorisée
            $sqlTrimmed = trim($sql);
            if (preg_match('/;\s*(SELECT|INSERT|UPDATE|DELETE|DROP|CREATE|ALTER|EXEC|EXECUTE)/i', $sqlTrimmed)) {
                if (class_exists('Logger')) {
                    Logger::error('SQL Injection risk detected: multiple statements', [
                        'sql_preview' => substr($sql, 0, 200),
                        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown'
                    ]);
                }
                throw new PDOException('SQL injection risk: multiple statements detected');
            }
            
            // 4. Détecter les requêtes qui utilisent des colonnes JSON connues
            // Ces colonnes contiennent toujours du JSON encodé par json_encode()
            $isRealtimeEventInsert = preg_match('/INSERT\s+INTO\s+realtime_events/i', $sql) && 
                                     preg_match('/event_data/i', $sql);
            $isEmbeddingUpdate = preg_match('/UPDATE\s+pets[\s\S]*SET[\s\S]*embedding_v2/i', $sql);
            $isPreferencesUpdate = preg_match('/UPDATE\s+pet_preferences[\s\S]*SET/i', $sql) && 
                                  (preg_match('/preferred_breeds/i', $sql) || preg_match('/preferred_activities/i', $sql));
            
            // 5. Vérifier les patterns SQL dangereux dans les paramètres
            foreach ($params as $index => $param) {
                if (is_string($param)) {
                    // CRITIQUE : Vérifier d'abord si c'est du JSON valide (priorité absolue)
                    // Si c'est du JSON valide, skip complètement la vérification d'échappement
                    $isValidJson = false;
                    if (strlen($param) > 0 && ($param[0] === '{' || $param[0] === '[')) {
                        $decoded = json_decode($param, true);
                        $isValidJson = (json_last_error() === JSON_ERROR_NONE);
                    }
                    
                    // Si c'est du JSON valide, skip la vérification d'échappement
                    if ($isValidJson) {
                        // Seulement vérifier les patterns SQL injection basiques (sans échappement)
                        if (SecurityService::detectSqlInjection($param)) {
                            if (class_exists('Logger')) {
                                Logger::error('SQL Injection attempt detected in JSON parameter', [
                                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                                    'param_index' => $index,
                                    'param_preview' => substr($param, 0, 100)
                                ]);
                            }
                            throw new PDOException('SQL injection attempt detected in parameter');
                        }
                        // Skip complètement la vérification d'échappement pour JSON valide
                        continue;
                    }
                    
                    // Pour les colonnes JSON connues, même si JSON invalide, on assume que c'est du JSON
                    // (car elles sont toujours encodées par json_encode() dans le code)
                    if ($isRealtimeEventInsert && $index === 2) {
                        // event_data est toujours JSON, même si invalide
                        continue;
                    }
                    
                    if ($isEmbeddingUpdate && $index === 0 && strlen($param) > 0 && $param[0] === '[') {
                        // embedding_v2 est toujours JSON array
                        continue;
                    }
                    
                    if ($isPreferencesUpdate) {
                        // preferred_breeds et preferred_activities sont toujours JSON
                        // Ils peuvent être aux index variables selon la requête
                        // On vérifie si le paramètre commence par [ ou { (JSON)
                        if (strlen($param) > 0 && ($param[0] === '{' || $param[0] === '[')) {
                            continue;
                        }
                    }
                    
                    // Pour les autres paramètres non-JSON, appliquer toutes les vérifications
                    // Détection SQL injection dans les paramètres
                    if (SecurityService::detectSqlInjection($param)) {
                        if (class_exists('Logger')) {
                            Logger::error('SQL Injection attempt detected in parameters', [
                                'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                                'param_index' => $index,
                                'param_preview' => substr($param, 0, 100)
                            ]);
                        }
                        throw new PDOException('SQL injection attempt detected in parameter');
                    }
                    
                    // Détection de tentatives d'échappement de guillemets
                    if (preg_match('/(\\\\[\'"]|[\'"]\s*OR\s*[\'"]|[\'"]\s*AND\s*[\'"])/i', $param)) {
                        if (class_exists('Logger')) {
                            Logger::error('SQL Injection risk: quote escaping attempt', [
                                'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                                'param_index' => $index
                            ]);
                        }
                        throw new PDOException('SQL injection risk: quote escaping detected');
                    }
                }
            }
            
            $stmt = $this->connection->prepare($sql);
            $stmt->execute($params);
            return $stmt;
        } catch (PDOException $e) {
            // Logger avec contexte mais sans exposer les paramètres sensibles
            $safeParams = $params;
            // Masquer les valeurs sensibles dans les logs
            if (isset($safeParams[0]) && is_string($safeParams[0]) && strlen($safeParams[0]) > 20) {
                $safeParams[0] = substr($safeParams[0], 0, 10) . '***';
            }
            
            if (class_exists('Logger')) {
                Logger::error("Database error: " . $e->getMessage(), [
                    'sql' => substr($sql, 0, 200), // Limiter la longueur
                    'params_count' => count($params),
                    'error_code' => $e->getCode()
                ]);
            }
            
            // Re-throw pour que les contrôleurs puissent gérer
            throw $e;
        }
    }

    public function fetchAll($sql, $params = []) {
        return $this->query($sql, $params)->fetchAll();
    }

    public function fetchOne($sql, $params = []) {
        return $this->query($sql, $params)->fetch();
    }

    public function lastInsertId() {
        return $this->connection->lastInsertId();
    }

    /**
     * Démarre une transaction
     */
    public function beginTransaction() {
        return $this->connection->beginTransaction();
    }

    /**
     * Valide une transaction
     */
    public function commit() {
        return $this->connection->commit();
    }

    /**
     * Annule une transaction
     */
    public function rollBack() {
        return $this->connection->rollBack();
    }

    /**
     * Vérifie si une colonne existe dans une table
     * @param string $table Nom de la table
     * @param string $column Nom de la colonne
     * @return bool True si la colonne existe, false sinon
     */
    public function columnExists($table, $column) {
        static $cache = [];
        $cacheKey = "{$table}.{$column}";
        
        if (isset($cache[$cacheKey])) {
            return $cache[$cacheKey];
        }
        
        try {
            $result = $this->fetchOne(
                "SELECT COUNT(*) as count 
                 FROM INFORMATION_SCHEMA.COLUMNS 
                 WHERE TABLE_SCHEMA = DATABASE() 
                 AND TABLE_NAME = ? 
                 AND COLUMN_NAME = ?",
                [$table, $column]
            );
            $exists = isset($result['count']) && $result['count'] > 0;
            $cache[$cacheKey] = $exists;
            return $exists;
        } catch (Exception $e) {
            // En cas d'erreur, supposer que la colonne n'existe pas
            $cache[$cacheKey] = false;
            return false;
        }
    }

    /**
     * Exécute une requête avec fallback si une colonne n'existe pas
     * @param string $sqlWithColumn Requête SQL avec la colonne optionnelle
     * @param string $sqlWithoutColumn Requête SQL sans la colonne optionnelle
     * @param array $params Paramètres pour la requête
     * @param string $table Nom de la table
     * @param string $column Nom de la colonne optionnelle
     * @return array Résultats de la requête
     */
    public function fetchAllSafe($sqlWithColumn, $sqlWithoutColumn, $params, $table, $column) {
        if ($this->columnExists($table, $column)) {
            try {
                return $this->fetchAll($sqlWithColumn, $params);
            } catch (Exception $e) {
                // Si erreur, utiliser la requête sans la colonne
                return $this->fetchAll($sqlWithoutColumn, $params);
            }
        }
        return $this->fetchAll($sqlWithoutColumn, $params);
    }

    /**
     * Exécute une requête avec fallback si une colonne n'existe pas (pour fetchOne)
     * @param string $sqlWithColumn Requête SQL avec la colonne optionnelle
     * @param string $sqlWithoutColumn Requête SQL sans la colonne optionnelle
     * @param array $params Paramètres pour la requête
     * @param string $table Nom de la table
     * @param string $column Nom de la colonne optionnelle
     * @return array|null Résultat de la requête
     */
    public function fetchOneSafe($sqlWithColumn, $sqlWithoutColumn, $params, $table, $column) {
        if ($this->columnExists($table, $column)) {
            try {
                return $this->fetchOne($sqlWithColumn, $params);
            } catch (Exception $e) {
                // Si erreur, utiliser la requête sans la colonne
                return $this->fetchOne($sqlWithoutColumn, $params);
            }
        }
        return $this->fetchOne($sqlWithoutColumn, $params);
    }
}

