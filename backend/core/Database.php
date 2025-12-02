<?php

class Database {
    private static $instance = null;
    private $connection;
    private $config;

    private function __construct() {
        $this->config = require __DIR__ . '/../config/config.php';
        $db = $this->config['database'];
        
        try {
            $dsn = "mysql:host={$db['host']};dbname={$db['dbname']};charset={$db['charset']}";
            $this->connection = new PDO($dsn, $db['username'], $db['password'], [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                PDO::ATTR_EMULATE_PREPARES => false
            ]);
            
            // Forcer UTF-8 sur la connexion
            $this->connection->exec("SET NAMES 'utf8mb4' COLLATE 'utf8mb4_unicode_ci'");
            $this->connection->exec("SET CHARACTER SET utf8mb4");
            $this->connection->exec("SET character_set_connection=utf8mb4");
        } catch (PDOException $e) {
            http_response_code(500);
            echo json_encode(['error' => 'Database connection failed']);
            exit;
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
            $stmt = $this->connection->prepare($sql);
            $stmt->execute($params);
            return $stmt;
        } catch (PDOException $e) {
            Logger::error("Database error: " . $e->getMessage(), ['sql' => $sql, 'params' => $params]);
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

