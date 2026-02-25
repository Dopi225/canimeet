<?php

require_once __DIR__ . '/SecurityService.php';
require_once __DIR__ . '/BehaviorDetectionService.php';

class Middleware {
    /**
     * Détection HTTPS robuste (Hostinger/LiteSpeed, reverse proxy, Cloudflare).
     * - $_SERVER['HTTPS'] peut être vide derrière certains proxies.
     * - X-Forwarded-Proto / CF-Visitor peuvent indiquer le schéma réel.
     */
    private static function isHttpsRequest(): bool {
        // Standard Apache/PHP
        if (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') {
            return true;
        }

        // Port
        if (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) {
            return true;
        }

        // Reverse proxy
        $xfp = $_SERVER['HTTP_X_FORWARDED_PROTO'] ?? $_SERVER['X_FORWARDED_PROTO'] ?? null;
        if (!empty($xfp) && strtolower((string)$xfp) === 'https') {
            return true;
        }

        // Cloudflare
        $cfVisitor = $_SERVER['HTTP_CF_VISITOR'] ?? null;
        if (!empty($cfVisitor) && is_string($cfVisitor)) {
            $decoded = json_decode($cfVisitor, true);
            if (is_array($decoded) && ($decoded['scheme'] ?? null) === 'https') {
                return true;
            }
        }

        // REQUEST_SCHEME (selon serveur)
        $scheme = $_SERVER['REQUEST_SCHEME'] ?? null;
        if (!empty($scheme) && strtolower((string)$scheme) === 'https') {
            return true;
        }

        return false;
    }

    public static function cors() {
        try {
            $config = require __DIR__ . '/../config/config.php';
            $cors = $config['cors'] ?? [];
        } catch (Exception $e) {
            // Si config.php échoue, utiliser des valeurs par défaut
            $cors = [
                'allowed_origins' => !empty($_ENV['CORS_ORIGINS']) 
                    ? explode(',', $_ENV['CORS_ORIGINS']) 
                    : ['https://www.inwoof.app'],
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
        
        // Récupérer le token depuis l'en-tête Authorization.
        // Sécurité P0 : ne plus accepter de token en query string en production.
        // En dev local uniquement, fallback autorisé pour /realtime/events (debug EventSource).
        $token = null;
        
        // Essayer d'abord depuis l'en-tête Authorization
        if (!empty($authHeader) && preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
            $token = $matches[1];
        }
        // Sinon, fallback conditionnel depuis query string (dev local + SSE seulement).
        else {
            $appEnv = strtolower((string)($_ENV['APP_ENV'] ?? 'production'));
            $isDev = $appEnv !== 'production';
            $isRealtimeStream = (strpos($requestPath, '/realtime/events') !== false);

            if ($isDev && $isRealtimeStream) {
                if (isset($_GET['token']) && !empty($_GET['token'])) {
                    $token = $_GET['token'];
                } else {
                    $queryString = $_SERVER['QUERY_STRING'] ?? '';
                    if (empty($queryString) && strpos($requestPath, '?') !== false) {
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

                if (!empty($token)) {
                    Logger::warning('Middleware::auth - Query token fallback used (dev only)', [
                        'path' => $requestPath,
                        'ip' => $ipAddress
                    ]);
                }
            }
        }
        
        // Vérifier si le token est présent
        if (empty($token)) {
            $safeQueryString = $_SERVER['QUERY_STRING'] ?? 'none';
            if ($safeQueryString !== 'none') {
                $safeQueryString = preg_replace('/(^|&)(token)=([^&]*)/i', '$1$2=[REDACTED]', $safeQueryString);
            }
            Logger::warning('Middleware::auth - No token provided', [
                'path' => $requestPath,
                'ip' => $ipAddress,
                'has_auth_header' => !empty($authHeader),
                'has_get_token' => isset($_GET['token']),
                'query_string' => $safeQueryString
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
            $errorMessage = $e->getMessage();
            // Erreur de configuration JWT => service indisponible
            if (strpos($errorMessage, 'JWT_CONFIG_ERROR') === 0) {
                Logger::error('Middleware::auth - JWT config error', [
                    'path' => $requestPath,
                    'ip' => $ipAddress,
                    'error' => $errorMessage
                ]);
                http_response_code(503);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Service temporairement indisponible',
                    'error_code' => 'AUTH_CONFIG_ERROR'
                ]);
                exit;
            }

            Logger::warning('Middleware::auth - Token decode failed', [
                'path' => $requestPath,
                'ip' => $ipAddress,
                'error' => $errorMessage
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
                'user_id' => $payload['user_id'] ?? null,
                'error' => $e->getMessage()
            ]);
            // CRITIQUE : En cas d'erreur DB critique, refuser l'accès pour sécurité
            // Ne pas continuer si on ne peut pas vérifier l'utilisateur
            http_response_code(503);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Service temporairement indisponible',
                'error_code' => 'SERVICE_UNAVAILABLE'
            ]);
            exit;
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

    /**
     * Vérifie les prérequis du flow Matching/Chat/Activities :
     * - Auth valide
     * - Animal actif (is_matching_active = 1)
     * - Localisation valide (ville + coords)
     */
    public static function requireMatchingReady() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            http_response_code(401);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Unauthorized',
                'error_code' => 'UNAUTHORIZED'
            ]);
            exit;
        }

        try {
            $db = Database::getInstance();

            // Animal actif requis
            $activePet = $db->fetchOne(
                "SELECT id FROM pets 
                 WHERE user_id = ? AND is_active = 1 AND COALESCE(is_matching_active, 0) = 1
                 ORDER BY created_at ASC 
                 LIMIT 1",
                [$userId]
            );

            if (!$activePet || empty($activePet['id'])) {
                http_response_code(409);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Aucun animal actif. Activez un profil animal avant de continuer.',
                    'error_code' => 'ACTIVE_PET_REQUIRED',
                    'action' => 'select_active_pet',
                    'action_label' => 'Choisir un animal actif',
                    'action_url' => '/pets'
                ]);
                exit;
            }

            // Localisation valide requise
            $location = $db->fetchOne(
                "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
                [$userId]
            );

            $city = isset($location['city']) ? trim((string)$location['city']) : '';
            $lat = null;
            $lng = null;

            $decLat = SecurityService::decrypt($location['latitude'] ?? null);
            $decLng = SecurityService::decrypt($location['longitude'] ?? null);

            if ($decLat !== false && is_numeric($decLat)) {
                $lat = (float)$decLat;
            } elseif (isset($location['latitude']) && is_numeric($location['latitude'])) {
                $lat = (float)$location['latitude'];
            }

            if ($decLng !== false && is_numeric($decLng)) {
                $lng = (float)$decLng;
            } elseif (isset($location['longitude']) && is_numeric($location['longitude'])) {
                $lng = (float)$location['longitude'];
            }

            if (!$location || $city === '' || $lat === null || $lng === null) {
                http_response_code(409);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Localisation requise. Définissez votre ville pour continuer.',
                    'error_code' => 'LOCATION_REQUIRED',
                    'action' => 'set_location',
                    'action_label' => 'Définir ma localisation',
                    'action_url' => '/location'
                ]);
                exit;
            }

            // Exposer au reste de la requête pour éviter les re-queries
            $GLOBALS['current_active_pet_id'] = (int)$activePet['id'];
            $GLOBALS['current_user_location'] = [
                'city' => $city,
                'latitude' => $lat,
                'longitude' => $lng
            ];

            return true;
        } catch (PDOException $e) {
            Logger::error('Middleware::requireMatchingReady - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
            http_response_code(503);
            header('Content-Type: application/json');
            echo json_encode([
                'success' => false,
                'error' => 'Service temporairement indisponible',
                'error_code' => 'SERVICE_UNAVAILABLE'
            ]);
            exit;
        }
    }

    /**
     * Détermine le type d'action pour le rate limiting
     * HOTFIX 2025-12-11: Séparation des buckets par type d'action
     */
    private static function getActionType($path, $method) {
        if (!$path) return 'read';
        
        $pathLower = strtolower($path);
        $methodUpper = strtoupper($method);
        
        // Login: 5/minute per IP / 10/minute per user
        if (strpos($pathLower, '/auth/login') !== false) {
            return 'login';
        }
        
        // Refresh token: 10/minute
        if (strpos($pathLower, '/auth/refresh') !== false) {
            return 'refresh';
        }
        
        // Messages (send): 60/minute per user
        if (strpos($pathLower, '/conversations') !== false && 
            ($methodUpper === 'POST' || strpos($pathLower, '/messages') !== false)) {
            return 'messages';
        }
        
        // Likes/Pass: 30/minute per user
        if (strpos($pathLower, '/likes') !== false && $methodUpper === 'POST') {
            return 'write';
        }
        
        // Write operations (POST, PUT, PATCH, DELETE)
        if (in_array($methodUpper, ['POST', 'PUT', 'PATCH', 'DELETE'])) {
            return 'write';
        }
        
        // Read operations (GET) - exempt or très large limit
        return 'read';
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
                'excluded_paths' => ['/uploads/', '/realtime/events', '/realtime/setup']
            ];
        }
        
        if (!($rateLimitConfig['enabled'] ?? true)) {
            return true;
        }

        // HOTFIX 2025-12-11: Vérifier si la route est exclue du rate limiting
        if ($path) {
            $excludedPaths = $rateLimitConfig['excluded_paths'] ?? [];
            foreach ($excludedPaths as $excludedPath) {
                if (strpos($path, $excludedPath) !== false) {
                    return true; // Route exclue, pas de rate limiting
                }
            }
            // HOTFIX 2025-12-11: Exclure explicitement les endpoints GET critiques (trop de refetch parallèles)
            $pathLower = strtolower($path);
            $methodUpper = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
            
            // 🔥 FIX : Exclure /realtime/setup du rate limiting (endpoint critique pour SSE, nécessite auth)
            if (strpos($pathLower, '/realtime/setup') !== false) {
                return true; // Exempt de rate limiting - endpoint critique pour connexion SSE
            }
            
            if ($methodUpper === 'GET' && (
                strpos($pathLower, '/matches/potential') !== false ||
                strpos($pathLower, '/conversations') !== false ||
                strpos($pathLower, '/matches') !== false ||
                strpos($pathLower, '/pets') !== false ||
                strpos($pathLower, '/notifications') !== false
            )) {
                return true; // Exempt de rate limiting
            }
        }

        // Déterminer si l'utilisateur est authentifié
        $isAuthenticated = isset($GLOBALS['current_user_id']);
        
        // HOTFIX 2025-12-11: Déterminer le type d'action pour bucket séparé
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        $actionType = self::getActionType($path, $method);
        
        // HOTFIX 2025-12-11: Limites par type d'action (buckets séparés)
        $actionLimits = [
            'login' => [
                'per_ip' => ['limit' => 5, 'window' => 60], // 5/minute per IP
                'per_user' => ['limit' => 10, 'window' => 60] // 10/minute per user (si authentifié)
            ],
            'refresh' => [
                'per_user' => ['limit' => 10, 'window' => 60] // 10/minute
            ],
            'write' => [
                'per_user' => ['limit' => 30, 'window' => 60] // 30/minute per user (likes/pass)
            ],
            'messages' => [
                'per_user' => ['limit' => 60, 'window' => 60] // 60/minute per user
            ],
            'read' => [
                'per_user' => ['limit' => 10000, 'window' => 60], // HOTFIX: Très large limit pour read/GET (exempt de facto)
                'per_ip' => ['limit' => 10000, 'window' => 60] // HOTFIX: Même limite élevée pour IP (non authentifié)
            ]
        ];
        
        // Récupérer les limites pour ce type d'action
        $limits = $actionLimits[$actionType] ?? $actionLimits['read'];
        
        // Identifier l'utilisateur (IP ou user_id si authentifié)
        $identifier = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
        $ipAddress = $identifier;
        $userId = $isAuthenticated ? $GLOBALS['current_user_id'] : null;
        
        // Pour login: utiliser IP ET user si authentifié
        if ($actionType === 'login' && $userId) {
            // Vérifier limite per user
            $userLimit = $limits['per_user'] ?? $limits['per_ip'];
            $maxRequests = $userLimit['limit'];
            $window = $userLimit['window'];
            $identifier = 'user_' . $userId;
        } elseif ($actionType === 'login') {
            // Vérifier limite per IP
            $ipLimit = $limits['per_ip'];
            $maxRequests = $ipLimit['limit'];
            $window = $ipLimit['window'];
            $identifier = 'ip_' . $ipAddress;
        } else {
            // Pour les autres actions: utiliser per_user si authentifié, sinon per_ip
            if ($userId && isset($limits['per_user'])) {
                $userLimit = $limits['per_user'];
                $maxRequests = $userLimit['limit'];
                $window = $userLimit['window'];
                $identifier = 'user_' . $userId;
            } else {
                // HOTFIX 2025-12-11: Fallback sur per_ip avec limite adaptée selon actionType
                // Pour 'read', utiliser la limite élevée même pour IP
                if ($actionType === 'read' && isset($limits['per_ip'])) {
                    $ipLimit = $limits['per_ip'];
                } else {
                    $ipLimit = $limits['per_ip'] ?? ['limit' => 100, 'window' => 60];
                }
                $maxRequests = $ipLimit['limit'];
                $window = $ipLimit['window'];
                $identifier = 'ip_' . $ipAddress;
            }
        }
        
        // HOTFIX 2025-12-11: Burst limit adaptatif selon le type d'action
        // Pour 'read', burst beaucoup plus élevé pour gérer les refetch parallèles
        if ($actionType === 'read') {
            $burstLimit = min($maxRequests / 10, 500); // Burst = 1/10 de la limite, max 500 pour read
        } else {
            $burstLimit = min($maxRequests / 3, 10); // Burst = 1/3 de la limite, max 10 pour write
        }
        $burstWindow = 60; // 1 minute pour le burst
        
        // Vérifier si l'IP est bloquée
        try {
            $behaviorService = new BehaviorDetectionService();
            if ($behaviorService->isBlocked($ipAddress, $path)) {
                http_response_code(429);
                echo json_encode([
                    'error' => 'rate_limit_exceeded',
                    'message' => 'Votre adresse IP est temporairement bloquée pour cause d\'activité suspecte.'
                ]);
                exit;
            }
        } catch (Exception $e) {
            // Service non disponible, continuer
        }
        
        // HOTFIX 2025-12-11: Utiliser un bucket séparé par type d'action
        // Pour 'read', ignorer le path pour éviter les buckets multiples (même bucket pour tous les GET)
        $pathForBucket = ($actionType === 'read') ? 'read' : ($path ?? 'global');
        $bucketKey = md5($identifier . '_' . $actionType . '_' . $pathForBucket);
        $cacheFile = sys_get_temp_dir() . '/ratelimit_' . $bucketKey . '.json';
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
            
            // HOTFIX 2025-12-11: Logger les 429 séparément et tracker dans analytics (exclure des métriques "fonctions les plus utilisées")
            try {
                Logger::warning('Rate limit exceeded', [
                    'action_type' => $actionType,
                    'path' => $path,
                    'user_id' => $userId,
                    'ip' => $ipAddress,
                    'limit' => $maxRequests,
                    'current' => $requestCount,
                    'burst_limit' => $burstLimit,
                    'burst_current' => $burstCount,
                    'exclude_from_metrics' => true // Flag pour exclure des métriques
                ]);
                
                // HOTFIX: Tracker les 429 dans analytics (asynchrone, non-bloquant)
                try {
                    require_once __DIR__ . '/../services/AnalyticsService.php';
                    $analytics = new AnalyticsService();
                    // Tracker avec action spéciale pour exclure des métriques normales
                    $analytics->trackAction($userId, 'rate_limit_429', [
                        'action_type' => $actionType,
                        'path' => $path,
                        'method' => $method
                    ]);
                } catch (Exception $e) {
                    // Ignorer silencieusement
                }
                
                // Enregistrer la tentative suspecte (sans inclure dans les métriques normales)
                $behaviorService = new BehaviorDetectionService();
                $behaviorService->recordAttempt(
                    $userId,
                    'rate_limit_exceeded',
                    $ipAddress,
                    false
                );
            } catch (Exception $e) {
                // Ignorer les erreurs de logging
            }
            
            http_response_code(429);
            header('Retry-After: ' . $retryAfter);
            header('X-RateLimit-Action-Type: ' . $actionType);
            echo json_encode([
                'error' => 'rate_limit_exceeded',
                'message' => $isBurstLimit
                    ? 'Trop de requêtes en peu de temps. Veuillez ralentir et réessayer dans quelques secondes.'
                    : ($isAuthenticated 
                        ? 'Vous avez dépassé la limite de requêtes. Veuillez réessayer dans quelques minutes.'
                        : 'Trop de requêtes. Veuillez vous connecter pour augmenter votre limite.'),
                'retry_after' => $retryAfter,
                'limit' => $isBurstLimit ? $burstLimit : $maxRequests,
                'current' => $isBurstLimit ? $burstCount : $requestCount,
                'authenticated' => $isAuthenticated,
                'action_type' => $actionType,
                'limit_type' => $isBurstLimit ? 'burst' : 'window'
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
        header('X-RateLimit-Action-Type: ' . $actionType);
        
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
        if (self::isHttpsRequest()) {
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

