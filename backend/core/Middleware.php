<?php

require_once __DIR__ . '/SecurityService.php';
require_once __DIR__ . '/BehaviorDetectionService.php';

class Middleware {
    public static function cors() {
        try {
            $config = require __DIR__ . '/../config/config.php';
            $cors = $config['cors'] ?? [];
        } catch (Exception $e) {
            // Si config.php échoue, utiliser des valeurs par défaut
            $cors = [
                'allowed_origins' => !empty($_ENV['CORS_ORIGINS']) 
                    ? explode(',', $_ENV['CORS_ORIGINS']) 
                    : ['https://mattingmatch.simacogroup.com'],
                'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
                'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
                'credentials' => true
            ];
        }
        
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '*';
        if (in_array($origin, $cors['allowed_origins'] ?? [])) {
            header("Access-Control-Allow-Origin: $origin");
        }
        
        header('Access-Control-Allow-Methods: ' . implode(', ', $cors['allowed_methods'] ?? ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']));
        header('Access-Control-Allow-Headers: ' . implode(', ', $cors['allowed_headers'] ?? ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token']));
        header('Access-Control-Allow-Credentials: true');

        if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
            http_response_code(200);
            exit;
        }
        
        return true;
    }

    public static function auth() {
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        $requestPath = $_SERVER['REQUEST_URI'] ?? 'unknown';
        $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
        
        // Récupérer le token depuis l'en-tête Authorization ou depuis la query string (pour SSE)
        $token = null;
        
        // Essayer d'abord depuis l'en-tête Authorization
        if (!empty($authHeader) && preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
            $token = $matches[1];
        }
        // Sinon, essayer depuis la query string (pour EventSource/SSE qui ne supporte pas les headers personnalisés)
        else {
            // Essayer depuis $_GET d'abord
            if (isset($_GET['token']) && !empty($_GET['token'])) {
                $token = $_GET['token'];
            }
            // Sinon, extraire directement depuis REQUEST_URI ou QUERY_STRING
            else {
                $queryString = $_SERVER['QUERY_STRING'] ?? '';
                if (empty($queryString) && strpos($requestPath, '?') !== false) {
                    // Extraire la query string depuis REQUEST_URI si QUERY_STRING n'est pas disponible
                    $parts = explode('?', $requestPath, 2);
                    $queryString = $parts[1] ?? '';
                }
                
                if (!empty($queryString)) {
                    parse_str($queryString, $queryParams);
                    if (isset($queryParams['token']) && !empty($queryParams['token'])) {
                        $token = $queryParams['token'];
                    }
                }
            }
        }
        
        // Vérifier si le token est présent
        if (empty($token)) {
            Logger::warning('Middleware::auth - No token provided', [
                'path' => $requestPath,
                'ip' => $ipAddress,
                'has_auth_header' => !empty($authHeader),
                'has_get_token' => isset($_GET['token']),
                'query_string' => $_SERVER['QUERY_STRING'] ?? 'none'
            ]);
            http_response_code(401);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Token manquant',
                'error_code' => 'TOKEN_MISSING'
            ]);
            exit;
        }
        
        // Vérifier d'abord si le token est expiré (sans vérifier la signature)
        // Cela permet de distinguer EXPIRED_TOKEN de INVALID_TOKEN
        $parts = explode('.', $token);
        if (count($parts) === 3) {
            try {
                $payloadEncoded = $parts[1];
                $decodedPayload = json_decode(base64_decode(strtr($payloadEncoded, '-_', '+/')), true);
                if ($decodedPayload && isset($decodedPayload['exp']) && $decodedPayload['exp'] < time()) {
                    Logger::warning('Middleware::auth - Token expired', [
                        'path' => $requestPath,
                        'ip' => $ipAddress,
                        'exp' => $decodedPayload['exp'],
                        'now' => time()
                    ]);
                    http_response_code(401);
                    header('Content-Type: application/json');
                    echo json_encode([
                        'success' => false,
                        'error' => 'Token expiré',
                        'error_code' => 'EXPIRED_TOKEN'
                    ]);
                    exit;
                }
            } catch (Exception $e) {
                // Si le décodage échoue, continuer pour vérifier la signature
                Logger::warning('Middleware::auth - Failed to decode payload for expiration check', [
                    'path' => $requestPath,
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        // Décoder et vérifier la validité complète du token (signature, etc.)
        try {
            $payload = JWT::decode($token);
        } catch (Exception $e) {
            Logger::warning('Middleware::auth - Token decode failed', [
                'path' => $requestPath,
                'ip' => $ipAddress,
                'error' => $e->getMessage()
            ]);
            http_response_code(401);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Token invalide',
                'error_code' => 'INVALID_TOKEN'
            ]);
            exit;
        }

        // Vérifier la validité complète du token
        if (!$payload || !isset($payload['user_id'])) {
            Logger::warning('Middleware::auth - Invalid token', [
                'path' => $requestPath,
                'ip' => $ipAddress,
                'has_payload' => !empty($payload),
                'has_user_id' => isset($payload['user_id']) ? true : false
            ]);
            http_response_code(401);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Token invalide',
                'error_code' => 'INVALID_TOKEN'
            ]);
            exit;
        }

        // Vérifier que l'utilisateur existe et est actif
        try {
            $db = Database::getInstance();
            // Utiliser fetchOneSafe pour gérer les colonnes optionnelles (ban_reason, suspension_reason)
            $user = $db->fetchOneSafe(
                "SELECT id, is_active, is_suspended, is_banned, suspended_until, ban_reason, suspension_reason FROM users WHERE id = ?",
                "SELECT id, is_active, is_suspended, is_banned, suspended_until FROM users WHERE id = ?",
                [$payload['user_id']],
                'users',
                'ban_reason'
            );
            
            if (!$user) {
                Logger::warning('Middleware::auth - User not found', [
                    'user_id' => $payload['user_id'],
                    'path' => $requestPath
                ]);
                http_response_code(401);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Utilisateur introuvable',
                    'error_code' => 'USER_NOT_FOUND'
                ]);
                exit;
            }

            // Vérifier si le compte est banni
            if ($user['is_banned'] == 1) {
                Logger::warning('Middleware::auth - Account banned', [
                    'user_id' => $payload['user_id'],
                    'path' => $requestPath
                ]);
                http_response_code(403);
                header('Content-Type: application/json');
                $banReason = !empty($user['ban_reason']) ? $user['ban_reason'] : 'Votre compte a été banni.';
                echo json_encode([
                    'success' => false,
                    'error' => 'Votre compte a été banni.',
                    'reason' => $banReason,
                    'contact_admin' => 'Pour toute question, veuillez contacter l\'administrateur.',
                    'error_code' => 'ACCOUNT_BANNED'
                ]);
                exit;
            }

            // Vérifier si le compte est suspendu
            if ($user['is_suspended'] == 1) {
                $suspendedUntil = $user['suspended_until'] ?? null;
                $isStillSuspended = true;
                
                if ($suspendedUntil) {
                    $suspendedUntilTimestamp = strtotime($suspendedUntil);
                    $isStillSuspended = $suspendedUntilTimestamp > time();
                }

                if ($isStillSuspended) {
                    Logger::warning('Middleware::auth - Account suspended', [
                        'user_id' => $payload['user_id'],
                        'path' => $requestPath,
                        'suspended_until' => $suspendedUntil
                    ]);
                    http_response_code(403);
                    header('Content-Type: application/json');
                    $suspensionReason = !empty($user['suspension_reason']) ? $user['suspension_reason'] : 'Votre compte a été suspendu.';
                    $suspendedUntilFormatted = $suspendedUntil ? date('d/m/Y à H:i', strtotime($suspendedUntil)) : null;
                    echo json_encode([
                        'success' => false,
                        'error' => 'Votre compte est suspendu.',
                        'reason' => $suspensionReason,
                        'suspended_until' => $suspendedUntil,
                        'suspended_until_formatted' => $suspendedUntilFormatted,
                        'contact_admin' => 'Pour toute question, veuillez contacter l\'administrateur.',
                        'error_code' => 'ACCOUNT_SUSPENDED'
                    ]);
                    exit;
                }
            }

            // Vérifier si le compte est actif
            if (!$user['is_active']) {
                Logger::warning('Middleware::auth - User inactive', [
                    'user_id' => $payload['user_id'],
                    'path' => $requestPath
                ]);
                http_response_code(401);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Utilisateur désactivé',
                    'error_code' => 'USER_INACTIVE'
                ]);
                exit;
            }
        } catch (Exception $e) {
            Logger::error('Middleware::auth - Failed to verify user', [
                'user_id' => $payload['user_id'],
                'error' => $e->getMessage()
            ]);
            // En cas d'erreur DB, on continue quand même (ne pas bloquer)
        }

        // Stocker l'utilisateur dans une variable globale accessible
        $GLOBALS['current_user_id'] = $payload['user_id'];
        
        // Mettre à jour last_activity_at pour la rétention des données
        try {
            $db = Database::getInstance();
            $db->query(
                "UPDATE users SET last_activity_at = NOW() WHERE id = ?",
                [$payload['user_id']]
            );
        } catch (Exception $e) {
            // Ne pas bloquer la requête si la mise à jour échoue
            Logger::warning('Failed to update last_activity_at', [
                'user_id' => $payload['user_id'],
                'error' => $e->getMessage()
            ]);
        }
        
        return true;
    }

    public static function rateLimit($path = null) {
        try {
            $config = require __DIR__ . '/../config/config.php';
            $rateLimitConfig = $config['rate_limit'] ?? [];
        } catch (Exception $e) {
            // Si config.php échoue, utiliser des valeurs par défaut
            $rateLimitConfig = [
                'enabled' => true,
                'authenticated' => ['max_requests' => 2000, 'window' => 3600, 'burst' => 100],
                'unauthenticated' => ['max_requests' => 100, 'window' => 3600, 'burst' => 10],
                'excluded_paths' => ['/uploads/', '/realtime/events']
            ];
        }
        
        if (!($rateLimitConfig['enabled'] ?? true)) {
            return true;
        }

        // Vérifier si la route est exclue du rate limiting
        if ($path) {
            $excludedPaths = $rateLimitConfig['excluded_paths'] ?? [];
            foreach ($excludedPaths as $excludedPath) {
                if (strpos($path, $excludedPath) !== false) {
                    return true; // Route exclue, pas de rate limiting
                }
            }
        }

        // Déterminer si l'utilisateur est authentifié
        $isAuthenticated = isset($GLOBALS['current_user_id']);
        
        // AUDIT 2025 : Limites granulaire par endpoint pour meilleure sécurité
        // Définir les limites par défaut selon l'endpoint
        $defaultLimits = [
            '/auth/login' => ['limit' => 5, 'window' => 900, 'burst' => 3], // 5 tentatives / 15 min
            '/auth/register' => ['limit' => 3, 'window' => 3600, 'burst' => 2], // 3 tentatives / heure
            '/api/matching' => ['limit' => 100, 'window' => 60, 'burst' => 20], // 100 requêtes / minute
            '/api/likes' => ['limit' => 50, 'window' => 60, 'burst' => 10], // 50 requêtes / minute
            'default' => ['limit' => 200, 'window' => 60, 'burst' => 30], // 200 requêtes / minute par défaut
        ];
        
        // Vérifier les limites spécifiques par route (depuis config)
        $routeLimits = $rateLimitConfig['route_limits'] ?? [];
        $routeLimit = null;
        
        if ($path) {
            // D'abord vérifier dans la config
            foreach ($routeLimits as $routePattern => $limits) {
                if (strpos($path, $routePattern) !== false) {
                    $routeLimit = $limits;
                    break;
                }
            }
            
            // Sinon, utiliser les limites par défaut selon l'endpoint
            if (!$routeLimit) {
                foreach ($defaultLimits as $endpoint => $limits) {
                    if ($endpoint !== 'default' && strpos($path, $endpoint) !== false) {
                        $routeLimit = $limits;
                        break;
                    }
                }
            }
        }
        
        // Utiliser les limites de route si disponibles, sinon les limites générales
        if ($routeLimit) {
            $maxRequests = $routeLimit['limit'] ?? $routeLimit['max_requests'] ?? 100;
            $window = $routeLimit['window'] ?? 3600;
            $burstLimit = $routeLimit['burst'] ?? 10;
        } else {
            // Utiliser les limites par défaut pour l'endpoint ou les limites générales
            $defaultLimit = $defaultLimits['default'];
            if ($isAuthenticated) {
                $limits = $rateLimitConfig['authenticated'] ?? ['max_requests' => 1000, 'window' => 3600, 'burst' => 50];
            } else {
                $limits = $rateLimitConfig['unauthenticated'] ?? ['max_requests' => 100, 'window' => 3600, 'burst' => 10];
            }
            $maxRequests = $limits['max_requests'] ?? $defaultLimit['limit'] ?? 100;
            $window = $limits['window'] ?? $defaultLimit['window'] ?? 3600;
            $burstLimit = $limits['burst'] ?? $defaultLimit['burst'] ?? 10;
        }
        
        $burstWindow = 60; // 1 minute pour le burst
        
        // Identifier l'utilisateur (IP ou user_id si authentifié)
        $identifier = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
        $ipAddress = $identifier;
        if ($isAuthenticated) {
            $identifier = 'user_' . $GLOBALS['current_user_id'];
        }
        
        // Vérifier si l'IP est bloquée
        try {
            $behaviorService = new BehaviorDetectionService();
            if ($behaviorService->isBlocked($ipAddress, $path)) {
                http_response_code(429);
                echo json_encode([
                    'error' => 'Temporarily blocked',
                    'message' => 'Votre adresse IP est temporairement bloquée pour cause d\'activité suspecte.'
                ]);
                exit;
            }
        } catch (Exception $e) {
            // Service non disponible, continuer
        }
        
        // Utiliser un identifiant unique pour cette route spécifique
        $cacheKey = md5($identifier . '_' . ($path ?? 'global'));
        $cacheFile = sys_get_temp_dir() . '/ratelimit_' . $cacheKey . '.json';
        $now = time();
        
        // Lire les données de rate limit
        $data = [];
        if (file_exists($cacheFile)) {
            $content = file_get_contents($cacheFile);
            $data = json_decode($content, true) ?: [];
        }
        
        // Nettoyer les requêtes anciennes (hors de la fenêtre)
        if (isset($data['requests'])) {
            $data['requests'] = array_filter($data['requests'], function($timestamp) use ($now, $window) {
                return ($now - $timestamp) < $window;
            });
        } else {
            $data['requests'] = [];
        }
        
        // Compter les requêtes dans la fenêtre principale
        $requestCount = count($data['requests']);
        
        // Vérifier aussi le burst (requêtes récentes sur 1 minute)
        $recentRequests = array_filter($data['requests'], function($timestamp) use ($now, $burstWindow) {
            return ($now - $timestamp) < $burstWindow;
        });
        $burstCount = count($recentRequests);
        
        // Bloquer si dépassement de la limite principale OU du burst
        if ($requestCount >= $maxRequests || $burstCount >= $burstLimit) {
            $isBurstLimit = $burstCount >= $burstLimit;
            $retryAfter = $isBurstLimit ? $burstWindow : $window;
            
            // Enregistrer la tentative suspecte
            try {
                $behaviorService = new BehaviorDetectionService();
                $behaviorService->recordAttempt(
                    $isAuthenticated ? $GLOBALS['current_user_id'] : null,
                    'rate_limit_exceeded',
                    $ipAddress,
                    false
                );
            } catch (Exception $e) {
                // Ignorer les erreurs
            }
            
            http_response_code(429);
            header('Retry-After: ' . $retryAfter);
            echo json_encode([
                'error' => 'Too many requests',
                'message' => $isBurstLimit
                    ? 'Trop de requêtes en peu de temps. Veuillez ralentir et réessayer dans quelques secondes.'
                    : ($isAuthenticated 
                        ? 'Vous avez dépassé la limite de requêtes. Veuillez réessayer dans quelques minutes.'
                        : 'Trop de requêtes. Veuillez vous connecter pour augmenter votre limite.'),
                'retry_after' => $retryAfter,
                'limit' => $isBurstLimit ? $burstLimit : $maxRequests,
                'current' => $isBurstLimit ? $burstCount : $requestCount,
                'authenticated' => $isAuthenticated,
                'limit_type' => $isBurstLimit ? 'burst' : 'hourly'
            ]);
            exit;
        }
        
        // Ajouter la requête actuelle
        $data['requests'][] = $now;
        $data['first_request'] = $data['first_request'] ?? $now;
        
        // Sauvegarder
        file_put_contents($cacheFile, json_encode($data));
        
        // Ajouter les headers de rate limit
        header('X-RateLimit-Limit: ' . $maxRequests);
        header('X-RateLimit-Remaining: ' . max(0, $maxRequests - $requestCount - 1));
        header('X-RateLimit-Reset: ' . ($data['first_request'] + $window));
        header('X-RateLimit-Type: ' . ($isAuthenticated ? 'authenticated' : 'unauthenticated'));
        
        return true;
    }
    
    /**
     * Middleware CSRF pour les requêtes POST/PUT/DELETE
     */
    public static function csrf() {
        if (!in_array($_SERVER['REQUEST_METHOD'], ['POST', 'PUT', 'PATCH', 'DELETE'])) {
            return true; // Pas besoin de CSRF pour GET/OPTIONS
        }
        
        // Démarrer la session si nécessaire
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }
        
        $token = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? null;
        
        if (!$token || !SecurityService::verifyCsrfToken($token)) {
            http_response_code(403);
            echo json_encode(['error' => 'Invalid CSRF token']);
            exit;
        }
        
        return true;
    }

    public static function json() {
        header('Content-Type: application/json; charset=utf-8');
        return true;
    }

    /**
     * Middleware pour vérifier que l'utilisateur est admin
     */
    public static function admin() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            http_response_code(401);
            echo json_encode(['error' => 'Unauthorized']);
            exit;
        }

        $db = Database::getInstance();
        $user = $db->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );

        if (!$user || $user['role'] !== 'admin') {
            http_response_code(403);
            echo json_encode(['error' => 'Forbidden: Admin access required']);
            exit;
        }

        return true;
    }

    /**
     * Ajouter les headers de sécurité
     */
    public static function securityHeaders() {
        try {
            $config = require __DIR__ . '/../config/config.php';
            $isProduction = ($config['environment'] ?? 'production') === 'production';
        } catch (Exception $e) {
            // Si config.php échoue, supposer production par sécurité
            $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
        }
        
        // Content Security Policy
        // Note: unsafe-inline pour styles est nécessaire pour Vite HMR en développement
        // En production, les scripts sont dans des fichiers séparés (pas inline)
        // unsafe-eval est retiré car non nécessaire (Vite ne l'utilise pas en production)
        if ($isProduction) {
            // CSP strict en production
            header("Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss: ws:; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; upgrade-insecure-requests;");
        } else {
            // CSP plus permissif en développement (pour Vite HMR)
            header("Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: https: blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https: wss: ws: http://localhost:*; frame-ancestors 'none'; base-uri 'self'; form-action 'self';");
        }
        
        // HSTS (Strict-Transport-Security) - seulement en HTTPS
        if (isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on') {
            header('Strict-Transport-Security: max-age=31536000; includeSubDomains; preload');
        }
        
        // X-Frame-Options
        header('X-Frame-Options: DENY');
        
        // X-Content-Type-Options
        header('X-Content-Type-Options: nosniff');
        
        // X-XSS-Protection (déprécié mais toujours utile pour les anciens navigateurs)
        header('X-XSS-Protection: 1; mode=block');
        
        // Referrer-Policy
        header('Referrer-Policy: strict-origin-when-cross-origin');
        
        // Permissions-Policy - Autoriser la géolocalisation pour l'application
        header('Permissions-Policy: geolocation=(self), microphone=(), camera=()');
        
        return true;
    }
}

