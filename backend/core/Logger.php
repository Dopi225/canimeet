<?php

require_once __DIR__ . '/SecurityService.php';

class Logger {
    private static $logDir = __DIR__ . '/../logs';
    private static $enabled = true;

    public static function init() {
        // 🔥 FIX PROD : Créer le dossier logs avec gestion d'erreur robuste
        if (!is_dir(self::$logDir)) {
            // Essayer de créer le dossier avec différentes permissions selon l'environnement
            $permissions = 0755;
            if (is_writable(dirname(self::$logDir))) {
                @mkdir(self::$logDir, $permissions, true);
            } else {
                // Si on ne peut pas créer, essayer avec les permissions par défaut du système
                @mkdir(self::$logDir, 0777, true);
            }
            
            // Vérifier que le dossier a été créé et est accessible
            if (!is_dir(self::$logDir)) {
                // Si on ne peut toujours pas créer, utiliser un dossier temporaire ou désactiver les logs
                // En production, on peut utiliser error_log() comme fallback
                self::$enabled = false;
                if (function_exists('error_log')) {
                    error_log('Logger: Impossible de créer le dossier logs: ' . self::$logDir);
                }
            } else {
                // S'assurer que le dossier est accessible en écriture
                if (!is_writable(self::$logDir)) {
                    @chmod(self::$logDir, 0777);
                }
            }
        } else {
            // Vérifier que le dossier existant est accessible en écriture
            if (!is_writable(self::$logDir)) {
                @chmod(self::$logDir, 0777);
            }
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
        
        // Sanitizer le contexte pour la sécurité
        $context = self::sanitizeContext($context);
        
        // Créer un log structuré en JSON pour faciliter l'analyse
        $logEntry = [
            'timestamp' => date('c'), // ISO 8601
            'level' => $level,
            'message' => $message,
            'context' => $context,
            'environment' => $_ENV['APP_ENV'] ?? 'production',
        ];
        
        // Envoyer à Sentry pour les erreurs critiques
        if (($level === 'ERROR' || $level === 'CRITICAL') && class_exists('SentryIntegration')) {
            try {
                SentryIntegration::captureMessage($message, strtolower($level), $context);
            } catch (\Exception $e) {
                // Ne pas faire échouer le logging si Sentry échoue
            }
        }
        
        // Utiliser AsyncLogger pour les logs non critiques (non bloquant)
        // Pour les erreurs critiques, on peut toujours utiliser l'ancien système
        if (class_exists('AsyncLogger')) {
            try {
                AsyncLogger::log($level, $message, $context);
            } catch (\Exception $e) {
                // Si AsyncLogger échoue, fallback vers l'ancien système
                self::writeToFile($level, $logEntry, $message, $context);
            } catch (\Error $e) {
                // Si AsyncLogger échoue, fallback vers l'ancien système
                self::writeToFile($level, $logEntry, $message, $context);
            }
        } else {
            // Fallback vers l'ancien système si AsyncLogger n'est pas disponible
            self::writeToFile($level, $logEntry, $message, $context);
        }
    }
    
    /**
     * 🔥 FIX PROD : Écriture des logs dans les fichiers avec gestion d'erreur robuste
     */
    private static function writeToFile($level, $logEntry, $message, $context) {
        // Vérifier que le dossier logs existe et est accessible
        if (!is_dir(self::$logDir) || !is_writable(self::$logDir)) {
            // Si on ne peut pas écrire dans le dossier logs, utiliser error_log() comme fallback
            if (function_exists('error_log')) {
                $contextStr = !empty($context) ? ' ' . json_encode($context) : '';
                error_log("[$level] $message$contextStr");
            }
            return;
        }
        
        $timestamp = date('Y-m-d H:i:s');
        $logFile = self::$logDir . '/' . date('Y-m-d') . '.log';
        
        // Format JSON structuré pour faciliter l'analyse
        $jsonLogFile = self::$logDir . '/' . date('Y-m-d') . '.json.log';
        $jsonLogMessage = json_encode($logEntry, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . PHP_EOL;
        @file_put_contents($jsonLogFile, $jsonLogMessage, FILE_APPEND | LOCK_EX);
        
        // Format texte lisible (rétrocompatibilité)
        $contextStr = !empty($context) ? ' ' . json_encode($context) : '';
        $logMessage = "[$timestamp] [$level] $message$contextStr" . PHP_EOL;
        @file_put_contents($logFile, $logMessage, FILE_APPEND | LOCK_EX);
    }
}

