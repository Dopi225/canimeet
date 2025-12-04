<?php

require_once __DIR__ . '/SecurityService.php';

class Logger {
    private static $logDir = __DIR__ . '/../logs';
    private static $enabled = true;

    public static function init() {
        if (!is_dir(self::$logDir)) {
            mkdir(self::$logDir, 0755, true);
        }
    }

    public static function info($message, $context = []) {
        self::log('INFO', $message, $context);
    }

    public static function warning($message, $context = []) {
        self::log('WARNING', $message, $context);
    }

    public static function error($message, $context = []) {
        self::log('ERROR', $message, $context);
    }

    public static function debug($message, $context = []) {
        self::log('DEBUG', $message, $context);
    }

    public static function api($method, $endpoint, $statusCode, $userId = null, $duration = null) {
        // Obfusquer les endpoints sensibles
        $obfuscatedEndpoint = SecurityService::obfuscateEndpoint($endpoint);
        
        $context = [
            'method' => $method,
            'endpoint' => $obfuscatedEndpoint,
            'status_code' => $statusCode,
            'user_id' => $userId, // ID seulement, pas d'email ou données personnelles
            'ip' => self::anonymizeIp($_SERVER['REMOTE_ADDR'] ?? 'unknown'),
            'user_agent' => self::sanitizeUserAgent($_SERVER['HTTP_USER_AGENT'] ?? 'unknown')
        ];
        
        if ($duration !== null) {
            $context['duration_ms'] = round($duration * 1000, 2);
        }
        
        $level = $statusCode >= 400 ? 'ERROR' : 'INFO';
        self::log($level, "API Request: $method $obfuscatedEndpoint", $context);
    }
    
    /**
     * Anonymise une adresse IP (RGPD)
     */
    private static function anonymizeIp($ip) {
        if (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV4)) {
            // IPv4: masquer le dernier octet
            $parts = explode('.', $ip);
            if (count($parts) === 4) {
                return $parts[0] . '.' . $parts[1] . '.' . $parts[2] . '.0';
            }
        } elseif (filter_var($ip, FILTER_VALIDATE_IP, FILTER_FLAG_IPV6)) {
            // IPv6: masquer les 4 derniers groupes
            $parts = explode(':', $ip);
            if (count($parts) > 4) {
                return implode(':', array_slice($parts, 0, -4)) . ':0000:0000:0000:0000';
            }
        }
        return 'unknown';
    }
    
    /**
     * Nettoie le user agent (enlever données personnelles)
     */
    private static function sanitizeUserAgent($userAgent) {
        // Garder seulement le navigateur et l'OS, enlever les détails
        $patterns = [
            '/\([^)]*\)/', // Enlever les détails entre parenthèses
        ];
        
        $sanitized = $userAgent;
        foreach ($patterns as $pattern) {
            $sanitized = preg_replace($pattern, '', $sanitized);
        }
        
        return trim($sanitized) ?: 'unknown';
    }
    
    /**
     * Nettoie les données personnelles d'un contexte avant logging
     */
    public static function sanitizeContext($context) {
        $sensitiveFields = [
            'email', 'password', 'phone_number', 'address', 'city', 'postal_code',
            'token', 'access_token', 'refresh_token', 'api_key', 'secret',
            'credit_card', 'cvv', 'ssn', 'iban', 'bic',
            'first_name', 'last_name', 'full_name', 'name'
        ];
        
        // Masquer partiellement certains champs sensibles
        $partialMaskFields = ['email' => 3, 'phone_number' => 4];
        
        foreach ($context as $key => $value) {
            $lowerKey = strtolower($key);
            
            // Supprimer complètement les champs très sensibles
            if (in_array($lowerKey, ['password', 'token', 'access_token', 'refresh_token', 'api_key', 'secret', 'credit_card', 'cvv', 'ssn'])) {
                unset($context[$key]);
                continue;
            }
            
            // Masquer partiellement certains champs
            if (isset($partialMaskFields[$lowerKey]) && is_string($value) && strlen($value) > $partialMaskFields[$lowerKey]) {
                $visibleChars = $partialMaskFields[$lowerKey];
                $context[$key] = substr($value, 0, $visibleChars) . '***';
                continue;
            }
            
            // Supprimer les autres champs sensibles
            if (in_array($lowerKey, $sensitiveFields)) {
                unset($context[$key]);
                continue;
            }
            
            // Nettoyer les tableaux imbriqués
            if (is_array($value)) {
                $context[$key] = self::sanitizeContext($value);
            }
        }
        
        return $context;
    }
    
    public static function log($level, $message, $context = []) {
        if (!self::$enabled) {
            return;
        }

        self::init();
        
        // Utiliser AsyncLogger pour les logs non critiques (non bloquant)
        // Pour les erreurs critiques, on peut toujours utiliser l'ancien système
        if (class_exists('AsyncLogger')) {
            AsyncLogger::log($level, $message, $context);
        } else {
            // Fallback vers l'ancien système si AsyncLogger n'est pas disponible
            $context = self::sanitizeContext($context);
            $timestamp = date('Y-m-d H:i:s');
            $logFile = self::$logDir . '/' . date('Y-m-d') . '.log';
            $contextStr = !empty($context) ? ' ' . json_encode($context) : '';
            $logMessage = "[$timestamp] [$level] $message$contextStr" . PHP_EOL;
            
            // Utiliser @ pour éviter de bloquer si le fichier est verrouillé
            @file_put_contents($logFile, $logMessage, FILE_APPEND | LOCK_EX);
        }
    }
}

