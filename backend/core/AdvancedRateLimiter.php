<?php
/**
 * Rate Limiter Avancé avec protection DDoS
 * Détecte les anomalies et bloque automatiquement les IPs suspectes
 * 
 * @package Core
 */

class AdvancedRateLimiter {
    private static $blacklist = [];
    private static $suspiciousIPs = [];
    private static $requestPatterns = [];
    private static $blacklistFile = null;
    
    /**
     * Initialise le rate limiter avancé
     */
    private static function init() {
        if (self::$blacklistFile === null) {
            self::$blacklistFile = sys_get_temp_dir() . '/ratelimit_blacklist.json';
            self::loadBlacklist();
        }
    }
    
    /**
     * Charge la blacklist depuis le fichier
     */
    private static function loadBlacklist() {
        if (file_exists(self::$blacklistFile)) {
            $data = json_decode(file_get_contents(self::$blacklistFile), true);
            if ($data) {
                self::$blacklist = $data['blacklist'] ?? [];
                self::$suspiciousIPs = $data['suspicious'] ?? [];
            }
        }
    }
    
    /**
     * Sauvegarde la blacklist dans le fichier
     */
    private static function saveBlacklist() {
        $data = [
            'blacklist' => self::$blacklist,
            'suspicious' => self::$suspiciousIPs,
            'updated_at' => time()
        ];
        file_put_contents(self::$blacklistFile, json_encode($data));
    }
    
    /**
     * Détecte les anomalies dans le pattern de requêtes
     * 
     * @param string $ip Adresse IP
     * @param string $endpoint Endpoint appelé
     * @return bool True si suspect
     */
    public static function detectAnomalies($ip, $endpoint) {
        self::init();
        
        // Ignorer les IPs locales
        if (in_array($ip, ['127.0.0.1', '::1', 'localhost'])) {
            return false;
        }
        
        $key = $ip;
        
        // Initialiser le pattern si nécessaire
        if (!isset(self::$requestPatterns[$key])) {
            self::$requestPatterns[$key] = [
                'requests' => [],
                'endpoints' => [],
                'user_agents' => [],
                'first_request' => time(),
                'last_request' => time()
            ];
        }
        
        $pattern = &self::$requestPatterns[$key];
        $now = time();
        
        // Ajouter la requête actuelle
        $pattern['requests'][] = $now;
        $pattern['endpoints'][] = $endpoint;
        $pattern['user_agents'][] = $_SERVER['HTTP_USER_AGENT'] ?? 'unknown';
        $pattern['last_request'] = $now;
        
        // Nettoyer les requêtes anciennes (plus de 5 minutes)
        $pattern['requests'] = array_filter($pattern['requests'], function($timestamp) use ($now) {
            return ($now - $timestamp) < 300;
        });
        $pattern['endpoints'] = array_slice($pattern['endpoints'], -100); // Garder les 100 derniers
        $pattern['user_agents'] = array_slice($pattern['user_agents'], -100);
        
        // Détecter les anomalies
        
        // 1. Trop de requêtes différentes en peu de temps (scanning)
        $uniqueEndpoints = count(array_unique($pattern['endpoints']));
        if ($uniqueEndpoints > 20 && count($pattern['requests']) > 30) {
            if (class_exists('Logger')) {
                Logger::warning('AdvancedRateLimiter::detectAnomalies - Scanning detected', [
                    'ip' => $ip,
                    'unique_endpoints' => $uniqueEndpoints,
                    'total_requests' => count($pattern['requests'])
                ]);
            }
            return true;
        }
        
        // 2. Requêtes trop rapides (plus de 10 req/s)
        $recentRequests = array_filter($pattern['requests'], function($timestamp) use ($now) {
            return ($now - $timestamp) < 1;
        });
        if (count($recentRequests) > 10) {
            if (class_exists('Logger')) {
                Logger::warning('AdvancedRateLimiter::detectAnomalies - Burst detected', [
                    'ip' => $ip,
                    'requests_per_second' => count($recentRequests)
                ]);
            }
            return true;
        }
        
        // 3. User-Agent suspect ou manquant
        $userAgents = array_count_values($pattern['user_agents']);
        $suspiciousUAs = ['curl', 'wget', 'python', 'scanner', 'bot', 'crawler'];
        foreach ($suspiciousUAs as $sua) {
            foreach ($userAgents as $ua => $count) {
                if (stripos($ua, $sua) !== false && $count > 5) {
                    if (class_exists('Logger')) {
                        Logger::warning('AdvancedRateLimiter::detectAnomalies - Suspicious User-Agent', [
                            'ip' => $ip,
                            'user_agent' => $ua
                        ]);
                    }
                    return true;
                }
            }
        }
        
        // 4. Tentatives répétées sur endpoints sensibles
        $sensitiveEndpoints = ['/auth/login', '/auth/register', '/admin'];
        $sensitiveCount = 0;
        foreach ($pattern['endpoints'] as $ep) {
            foreach ($sensitiveEndpoints as $se) {
                if (strpos($ep, $se) !== false) {
                    $sensitiveCount++;
                }
            }
        }
        if ($sensitiveCount > 10) {
            if (class_exists('Logger')) {
                Logger::warning('AdvancedRateLimiter::detectAnomalies - Sensitive endpoints abuse', [
                    'ip' => $ip,
                    'sensitive_attempts' => $sensitiveCount
                ]);
            }
            return true;
        }
        
        return false;
    }
    
    /**
     * Vérifie si une IP est blacklistée
     * 
     * @param string $ip Adresse IP
     * @return bool True si blacklistée
     */
    public static function isBlacklisted($ip) {
        self::init();
        
        if (!isset(self::$blacklist[$ip])) {
            return false;
        }
        
        // Vérifier si le blacklist a expiré
        if (self::$blacklist[$ip]['expires_at'] < time()) {
            unset(self::$blacklist[$ip]);
            self::saveBlacklist();
            return false;
        }
        
        return true;
    }
    
    /**
     * Blackliste une IP
     * 
     * @param string $ip Adresse IP
     * @param int $duration Durée en secondes (défaut: 1 heure)
     */
    public static function blacklistIP($ip, $duration = 3600) {
        self::init();
        
        self::$blacklist[$ip] = [
            'blocked_at' => time(),
            'expires_at' => time() + $duration,
            'reason' => 'Anomalies détectées'
        ];
        
        self::saveBlacklist();
        
        if (class_exists('Logger')) {
            Logger::warning('AdvancedRateLimiter::blacklistIP - IP blacklisted', [
                'ip' => $ip,
                'duration' => $duration,
                'expires_at' => date('Y-m-d H:i:s', self::$blacklist[$ip]['expires_at'])
            ]);
        }
    }
    
    /**
     * Marque une IP comme suspecte
     * 
     * @param string $ip Adresse IP
     */
    public static function markSuspicious($ip) {
        self::init();
        
        if (!isset(self::$suspiciousIPs[$ip])) {
            self::$suspiciousIPs[$ip] = [
                'first_detected' => time(),
                'count' => 0
            ];
        }
        
        self::$suspiciousIPs[$ip]['count']++;
        self::$suspiciousIPs[$ip]['last_detected'] = time();
        
        // Si trop d'anomalies, blacklister
        if (self::$suspiciousIPs[$ip]['count'] >= 3) {
            self::blacklistIP($ip, 3600); // 1 heure
        }
        
        self::saveBlacklist();
    }
    
    /**
     * Vérifie si une IP est suspecte
     * 
     * @param string $ip Adresse IP
     * @return bool True si suspecte
     */
    public static function isSuspicious($ip) {
        self::init();
        return isset(self::$suspiciousIPs[$ip]) && self::$suspiciousIPs[$ip]['count'] >= 2;
    }
    
    /**
     * Retourne les limites de rate limit adaptatives selon le niveau de suspicion
     * 
     * @param string $ip Adresse IP
     * @param array $defaultLimits Limites par défaut
     * @return array Limites adaptatives
     */
    public static function getAdaptiveLimits($ip, $defaultLimits) {
        self::init();
        
        if (self::isBlacklisted($ip)) {
            return ['max_requests' => 0, 'window' => 3600, 'burst' => 0];
        }
        
        if (self::isSuspicious($ip)) {
            return [
                'max_requests' => max(10, (int)($defaultLimits['max_requests'] * 0.1)),
                'window' => $defaultLimits['window'],
                'burst' => max(2, (int)($defaultLimits['burst'] * 0.2))
            ];
        }
        
        return $defaultLimits;
    }
    
    /**
     * Nettoie les données anciennes (appelé périodiquement)
     */
    public static function cleanup() {
        self::init();
        
        $now = time();
        
        // Nettoyer les blacklists expirées
        foreach (self::$blacklist as $ip => $data) {
            if ($data['expires_at'] < $now) {
                unset(self::$blacklist[$ip]);
            }
        }
        
        // Nettoyer les IPs suspectes anciennes (plus de 24h)
        foreach (self::$suspiciousIPs as $ip => $data) {
            if (($now - ($data['last_detected'] ?? $data['first_detected'])) > 86400) {
                unset(self::$suspiciousIPs[$ip]);
            }
        }
        
        // Nettoyer les patterns anciens (plus de 1 heure)
        foreach (self::$requestPatterns as $ip => $pattern) {
            if (($now - $pattern['last_request']) > 3600) {
                unset(self::$requestPatterns[$ip]);
            }
        }
        
        self::saveBlacklist();
    }
}

