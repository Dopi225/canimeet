<?php
/**
 * Service de sécurité centralisé
 * Gère : CSRF, chiffrement, validation renforcée, détection d'anomalies
 */

class SecurityService {
    private static $csrfTokens = [];
    
    /**
     * Génère un token CSRF
     */
    public static function generateCsrfToken() {
        $token = bin2hex(random_bytes(32));
        $_SESSION['csrf_token'] = $token;
        $_SESSION['csrf_token_time'] = time();
        return $token;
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
        
        if (!$isValid && class_exists('Logger')) {
            Logger::warning('CSRF token validation failed: token mismatch', [
                'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                'expected_length' => strlen($_SESSION['csrf_token'] ?? ''),
                'provided_length' => strlen($token)
            ]);
        }
        
        return $isValid;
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

