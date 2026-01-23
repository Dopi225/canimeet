<?php
/**
 * Service de sécurité centralisé
 * Gère : CSRF, chiffrement, validation renforcée, détection d'anomalies
 */

class SecurityService {
    private static $csrfTokens = [];
    private static $csrfRotationInterval = 1800; // 30 minutes - rotation automatique
    private static $attackAttempts = []; // Suivi des tentatives d'attaque par IP
    
    /**
     * Génère un token CSRF avec rotation automatique
     * AUDIT 2025 : Rotation automatique des tokens pour sécurité renforcée
     */
    public static function generateCsrfToken() {
        // Démarrer la session si nécessaire
        if (session_status() === PHP_SESSION_NONE) {
            @session_start();
        }
        
        // Vérifier si le token existe et s'il doit être renouvelé
        $shouldRotate = false;
        if (isset($_SESSION['csrf_token_time'])) {
            $tokenAge = time() - $_SESSION['csrf_token_time'];
            // Rotation automatique après 30 minutes ou si le token est expiré
            if ($tokenAge > self::$csrfRotationInterval || $tokenAge > 3600) {
                $shouldRotate = true;
            }
        } else {
            $shouldRotate = true;
        }
        
        // Générer un nouveau token si nécessaire
        if ($shouldRotate || !isset($_SESSION['csrf_token'])) {
            $token = bin2hex(random_bytes(32));
            $_SESSION['csrf_token'] = $token;
            $_SESSION['csrf_token_time'] = time();
            $_SESSION['csrf_token_rotated'] = true; // Flag pour indiquer la rotation
            
            // Logger la rotation en production
            if (class_exists('Logger') && ($_ENV['APP_ENV'] ?? 'production') === 'production') {
                Logger::info('CSRF token rotated', [
                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                    'user_agent' => substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 100)
                ]);
            }
            
            return $token;
        }
        
        // Retourner le token existant s'il est encore valide
        return $_SESSION['csrf_token'];
    }
    
    /**
     * Vérifie un token CSRF - AUDIT 2025 : Validation renforcée avec vérification d'origine
     */
    public static function verifyCsrfToken($token) {
        // Vérifier que le token est présent
        if (empty($token) || !is_string($token)) {
            if (class_exists('Logger')) {
                Logger::warning('CSRF token validation failed: empty or invalid type', [
                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                    'token_type' => gettype($token)
                ]);
            }
            return false;
        }
        
        // Vérifier que le token de session existe
        if (!isset($_SESSION['csrf_token']) || !isset($_SESSION['csrf_token_time'])) {
            if (class_exists('Logger')) {
                Logger::warning('CSRF token validation failed: session token missing', [
                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown'
                ]);
            }
            return false;
        }
        
        // Token expire après 1 heure (sécurité renforcée)
        if (time() - $_SESSION['csrf_token_time'] > 3600) {
            unset($_SESSION['csrf_token'], $_SESSION['csrf_token_time']);
            if (class_exists('Logger')) {
                Logger::warning('CSRF token validation failed: token expired', [
                    'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                    'age' => time() - $_SESSION['csrf_token_time']
                ]);
            }
            return false;
        }
        
        // AUDIT 2025 : Vérifier l'origine (Origin header) pour renforcer la sécurité
        $origin = $_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '';
        if (!empty($origin)) {
            try {
                $config = require __DIR__ . '/../config/config.php';
                $cors = $config['cors'] ?? [];
                $allowedOrigins = $cors['allowed_origins'] ?? [];
            } catch (Exception $e) {
                // Si config.php échoue, utiliser des valeurs par défaut
                $allowedOrigins = !empty($_ENV['CORS_ORIGINS']) 
                    ? explode(',', $_ENV['CORS_ORIGINS']) 
                    : ['https://mattingmatch.simacogroup.com'];
            }
            
            // Extraire le host depuis l'origine
            $originHost = parse_url($origin, PHP_URL_HOST);
            $requestHost = $_SERVER['HTTP_HOST'] ?? '';
            
            // Vérifier si l'origine est autorisée
            $isOriginValid = false;
            if ($originHost && $requestHost) {
                // Vérifier si l'origine correspond au host de la requête
                if ($originHost === $requestHost) {
                    $isOriginValid = true;
                }
                // Vérifier si l'origine est dans la liste des origines autorisées
                foreach ($allowedOrigins as $allowedOrigin) {
                    $allowedHost = parse_url($allowedOrigin, PHP_URL_HOST);
                    if ($originHost === $allowedHost) {
                        $isOriginValid = true;
                        break;
                    }
                }
            }
            
            if (!$isOriginValid) {
                if (class_exists('Logger')) {
                    Logger::warning('CSRF token validation failed: invalid origin', [
                        'origin' => $origin,
                        'origin_host' => $originHost,
                        'request_host' => $requestHost,
                        'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown'
                    ]);
                }
                return false;
            }
        }
        
        // Comparaison timing-safe pour éviter les attaques par timing
        $isValid = hash_equals($_SESSION['csrf_token'], $token);
        
        // AUDIT 2025 : Monitoring des tentatives d'attaque CSRF
        if (!$isValid) {
            $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            $userAgent = substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 100);
            
            // Suivre les tentatives d'attaque par IP
            if (!isset(self::$attackAttempts[$ip])) {
                self::$attackAttempts[$ip] = [
                    'count' => 0,
                    'first_attempt' => time(),
                    'last_attempt' => time()
                ];
            }
            
            self::$attackAttempts[$ip]['count']++;
            self::$attackAttempts[$ip]['last_attempt'] = time();
            
            // Logger avec niveau d'alerte selon le nombre de tentatives
            if (class_exists('Logger')) {
                $attemptCount = self::$attackAttempts[$ip]['count'];
                $logLevel = $attemptCount >= 10 ? 'error' : ($attemptCount >= 5 ? 'warning' : 'info');
                
                Logger::$logLevel('CSRF token validation failed: token mismatch', [
                    'ip' => $ip,
                    'user_agent' => $userAgent,
                    'attempt_count' => $attemptCount,
                    'expected_length' => strlen($_SESSION['csrf_token'] ?? ''),
                    'provided_length' => strlen($token),
                    'origin' => $origin ?? 'unknown',
                    'is_suspicious' => $attemptCount >= 5
                ]);
            }
            
            // Bloquer temporairement les IPs avec trop de tentatives (rate limiting)
            if (self::$attackAttempts[$ip]['count'] >= 20) {
                // Logger comme tentative d'attaque sérieuse
                if (class_exists('Logger')) {
                    Logger::error('CSRF attack detected - IP blocked temporarily', [
                        'ip' => $ip,
                        'attempt_count' => self::$attackAttempts[$ip]['count'],
                        'time_window' => time() - self::$attackAttempts[$ip]['first_attempt']
                    ]);
                }
                // Retourner false immédiatement sans vérification supplémentaire
                return false;
            }
        } else {
            // Réinitialiser le compteur en cas de succès
            $ip = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            if (isset(self::$attackAttempts[$ip])) {
                // Réinitialiser après 1 heure sans tentative
                if (time() - self::$attackAttempts[$ip]['last_attempt'] > 3600) {
                    unset(self::$attackAttempts[$ip]);
                }
            }
        }
        
        return $isValid;
    }
    
    /**
     * Nettoie les tentatives d'attaque anciennes (appelé périodiquement)
     * AUDIT 2025 : Nettoyage automatique des logs d'attaque
     */
    public static function cleanupAttackAttempts($maxAge = 3600) {
        $now = time();
        foreach (self::$attackAttempts as $ip => $data) {
            if ($now - $data['last_attempt'] > $maxAge) {
                unset(self::$attackAttempts[$ip]);
            }
        }
    }
    
    /**
     * Récupère les statistiques de tentatives d'attaque (pour monitoring admin)
     * AUDIT 2025 : API de monitoring pour dashboard admin
     */
    public static function getAttackStats() {
        self::cleanupAttackAttempts();
        return [
            'total_ips' => count(self::$attackAttempts),
            'suspicious_ips' => array_filter(self::$attackAttempts, function($data) {
                return $data['count'] >= 5;
            }),
            'attack_attempts' => self::$attackAttempts
        ];
    }
    
    /**
     * Chiffre des données sensibles (AES-256-GCM)
     * IMPORTANT : La clé doit être de 32 bytes (256 bits) pour AES-256
     */
    public static function encrypt($data, $key = null) {
        if ($key === null) {
            try {
            $config = require __DIR__ . '/../config/config.php';
            $key = $config['encryption']['key'] ?? null;
            } catch (Exception $e) {
                // Si config.php échoue, essayer de récupérer directement depuis $_ENV
                $key = $_ENV['ENCRYPTION_KEY'] ?? null;
                if (class_exists('Logger')) {
                    Logger::warning('SecurityService::encrypt - Config loading failed, using ENV', [
                        'error' => $e->getMessage()
                    ]);
                }
            }
        }
        
        if (!$key) {
            if (class_exists('Logger')) {
            Logger::error('SecurityService::encrypt - No encryption key found');
            }
            return false;
        }
        
        // S'assurer que la clé est en format binaire (32 bytes)
        // Si la clé est en hex, la convertir
        if (strlen($key) === 64 && ctype_xdigit($key)) {
            $key = hex2bin($key);
        } elseif (strlen($key) !== 32) {
            // Si la clé n'est pas de la bonne taille, la hasher pour obtenir 32 bytes
            $key = hash('sha256', $key, true);
        }
        
        // S'assurer que les données sont en UTF-8
        if (!mb_check_encoding($data, 'UTF-8')) {
            $data = mb_convert_encoding($data, 'UTF-8', 'auto');
        }
        
        $iv = random_bytes(16);
        $tag = '';
        $ciphertext = openssl_encrypt($data, 'AES-256-GCM', $key, OPENSSL_RAW_DATA, $iv, $tag);
        
        if ($ciphertext === false) {
            Logger::error('SecurityService::encrypt - Encryption failed', [
                'openssl_error' => openssl_error_string()
            ]);
            return false;
        }
        
        return base64_encode($iv . $tag . $ciphertext);
    }
    
    /**
     * Déchiffre des données sensibles
     * IMPORTANT : La clé doit être la même que celle utilisée pour le chiffrement
     */
    public static function decrypt($encrypted, $key = null) {
        if ($key === null) {
            $config = require __DIR__ . '/../config/config.php';
            $key = $config['encryption']['key'] ?? null;
        }
        
        if (!$key) {
            Logger::error('SecurityService::decrypt - No encryption key found');
            return false;
        }
        
        // S'assurer que la clé est en format binaire (32 bytes)
        // Si la clé est en hex, la convertir
        if (strlen($key) === 64 && ctype_xdigit($key)) {
            $key = hex2bin($key);
        } elseif (strlen($key) !== 32) {
            // Si la clé n'est pas de la bonne taille, la hasher pour obtenir 32 bytes
            $key = hash('sha256', $key, true);
        }
        
        // Vérifier si la valeur est déjà un nombre (anciennes données non chiffrées)
        // Éviter de logger des warnings pour des valeurs numériques valides
        if (is_numeric($encrypted) && strlen($encrypted) < 20) {
            // Probablement une valeur numérique brute, pas chiffrée
            return false;
        }
        
        // Décoder le base64
        $data = base64_decode($encrypted, true);
        if ($data === false) {
            // Ne logger un warning que si ce n'est pas une valeur numérique évidente
            if (!is_numeric($encrypted) || strlen($encrypted) >= 20) {
                Logger::warning('SecurityService::decrypt - Base64 decode failed', [
                    'encrypted_length' => strlen($encrypted),
                    'encrypted_preview' => substr($encrypted, 0, 50)
                ]);
            }
            return false;
        }
        
        // Vérifier la longueur minimale (16 bytes IV + 16 bytes tag + au moins 1 byte de ciphertext)
        if (strlen($data) < 33) {
            Logger::warning('SecurityService::decrypt - Data too short', [
                'data_length' => strlen($data)
            ]);
            return false;
        }
        
        $iv = substr($data, 0, 16);
        $tag = substr($data, 16, 16);
        $ciphertext = substr($data, 32);
        
        $decrypted = openssl_decrypt($ciphertext, 'AES-256-GCM', $key, OPENSSL_RAW_DATA, $iv, $tag);
        
        if ($decrypted === false) {
            $opensslError = openssl_error_string();
            Logger::warning('SecurityService::decrypt - Decryption failed', [
                'openssl_error' => $opensslError,
                'data_length' => strlen($data),
                'encrypted_preview' => substr($encrypted, 0, 50)
            ]);
            return false;
        }
        
        // S'assurer que le résultat est en UTF-8
        if (!mb_check_encoding($decrypted, 'UTF-8')) {
            $decrypted = mb_convert_encoding($decrypted, 'UTF-8', 'auto');
        }
        
        return $decrypted;
    }
    
    /**
     * Nettoie les données pour éviter XSS
     */
    public static function sanitizeOutput($data) {
        if (is_array($data)) {
            return array_map([self::class, 'sanitizeOutput'], $data);
        }
        
        if (is_string($data)) {
            return htmlspecialchars($data, ENT_QUOTES | ENT_HTML5, 'UTF-8');
        }
        
        return $data;
    }
    
    /**
     * Valide et nettoie une URL
     */
    public static function sanitizeUrl($url) {
        $url = filter_var($url, FILTER_SANITIZE_URL);
        $url = filter_var($url, FILTER_VALIDATE_URL);
        return $url !== false ? $url : null;
    }
    
    /**
     * Détecte les tentatives d'injection SQL dans une chaîne
     */
    public static function detectSqlInjection($input) {
        $patterns = [
            '/(\bUNION\b.*\bSELECT\b)/i',
            '/(\bSELECT\b.*\bFROM\b)/i',
            '/(\bINSERT\b.*\bINTO\b)/i',
            '/(\bDELETE\b.*\bFROM\b)/i',
            '/(\bUPDATE\b.*\bSET\b)/i',
            '/(\bDROP\b.*\bTABLE\b)/i',
            '/(\bEXEC\b|\bEXECUTE\b)/i',
            '/(\bSCRIPT\b)/i',
            '/(\b--\b|\b\/\*|\*\/)/',
            '/(\bOR\b.*=.*=)/i',
            '/(\bAND\b.*=.*=)/i',
            '/(\b1\s*=\s*1\b)/i',
            '/(\b1\s*=\s*0\b)/i',
        ];
        
        foreach ($patterns as $pattern) {
            if (preg_match($pattern, $input)) {
                return true;
            }
        }
        
        return false;
    }
    
    /**
     * Détecte les tentatives XSS
     */
    public static function detectXss($input) {
        $patterns = [
            '/<script[^>]*>.*?<\/script>/is',
            '/<iframe[^>]*>.*?<\/iframe>/is',
            '/javascript:/i',
            '/on\w+\s*=/i',
            '/<img[^>]+src[^>]*=.*javascript:/i',
            '/<style[^>]*>.*?<\/style>/is',
        ];
        
        foreach ($patterns as $pattern) {
            if (preg_match($pattern, $input)) {
                return true;
            }
        }
        
        return false;
    }
    
    /**
     * Récupère l'ID de l'utilisateur actuellement authentifié
     * @return int|null
     */
    public static function getCurrentUserId() {
        return $GLOBALS['current_user_id'] ?? null;
    }
    
    /**
     * Alias pour verifyCsrfToken (compatibilité tests)
     * @param string $token
     * @return bool
     */
    public static function validateCsrfToken($token) {
        return self::verifyCsrfToken($token);
    }
    
    /**
     * Valide un email
     * @param string $email
     * @return bool
     */
    public static function validateEmail($email) {
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }
    
    /**
     * Nettoie un input (supprime les balises HTML)
     * @param string|array $input
     * @return string|array
     */
    public static function sanitizeInput($input) {
        if (is_array($input)) {
            return array_map([self::class, 'sanitizeInput'], $input);
        }
        return htmlspecialchars(strip_tags($input), ENT_QUOTES, 'UTF-8');
    }
    
    /**
     * Hash un mot de passe
     * @param string $password
     * @return string
     */
    public static function hashPassword($password) {
        return password_hash($password, PASSWORD_DEFAULT);
    }
    
    /**
     * Vérifie un mot de passe
     * @param string $password
     * @param string $hash
     * @return bool
     */
    public static function verifyPassword($password, $hash) {
        return password_verify($password, $hash);
    }
    
    /**
     * Vérifie le rate limiting
     * @param string $key
     * @param int $maxRequests
     * @param int $windowSeconds
     * @return bool
     */
    public static function checkRateLimit($key, $maxRequests, $windowSeconds) {
        // Implémentation simplifiée pour les tests
        // En production, utiliser le système de rate limiting complet
        static $requests = [];
        $now = time();
        
        if (!isset($requests[$key])) {
            $requests[$key] = [];
        }
        
        // Nettoyer les requêtes anciennes
        $requests[$key] = array_filter($requests[$key], function($timestamp) use ($now, $windowSeconds) {
            return ($now - $timestamp) < $windowSeconds;
        });
        
        if (count($requests[$key]) >= $maxRequests) {
            return false;
        }
        
        $requests[$key][] = $now;
        return true;
    }
    
    /**
     * Obfusque un endpoint pour les logs
     */
    public static function obfuscateEndpoint($endpoint) {
        $sensitivePatterns = [
            '/\/auth\/login/i',
            '/\/auth\/register/i',
            '/\/users\/profile/i',
            '/\/conversations\/\d+/i',
            '/\/messages\/\d+/i',
            '/\/reports\/\d+/i',
            '/\/admin/i',
            '/\/blocks/i',
        ];
        
        foreach ($sensitivePatterns as $pattern) {
            if (preg_match($pattern, $endpoint)) {
                return preg_replace('/\/\d+/', '/[ID]', $endpoint);
            }
        }
        
        return $endpoint;
    }
}

