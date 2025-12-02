<?php

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/BehaviorDetectionService.php';
require_once __DIR__ . '/../core/CaptchaService.php';
require_once __DIR__ . '/../core/DeviceSessionService.php';
require_once __DIR__ . '/../services/ConsentService.php';

class AuthController {
    private $db;
    private $jwt;
    private $deviceSessionService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->jwt = new JWT();
        $this->deviceSessionService = new DeviceSessionService();
    }

    public function register($params = []) {
        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }
        
        // Sanitization des données
        $data = Validator::sanitizeInput($data);
        
        $validator = new Validator();

        if (!$validator->validate($data, [
            'email' => 'required|email|max:255',
            'password' => 'required|min:6|max:255',
            'first_name' => 'required|max:100',
            'last_name' => 'required|max:100',
            'phone_number' => 'max:20',
            'city' => 'max:100',
            'user_type' => 'in:owner,breeder,veterinarian'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }

        // Vérifier les consentements obligatoires
        if (empty($data['consents']) || !is_array($data['consents'])) {
            Response::error('Les consentements sont obligatoires', 400);
        }

        $consents = $data['consents'];
        if (empty($consents['cgu']) || empty($consents['privacy'])) {
            Response::error('Vous devez accepter les CGU et la Politique de Confidentialité', 400);
        }

        // Vérifier si l'email existe déjà
        $existing = $this->db->fetchOne(
            "SELECT id FROM users WHERE email = ?",
            [strtolower(trim($data['email']))]
        );

        if ($existing) {
            Response::error('Cet email est déjà utilisé', 409);
        }

        // Créer l'utilisateur
        $passwordHash = password_hash($data['password'], PASSWORD_DEFAULT);
        $this->db->query(
            "INSERT INTO users (email, password_hash, first_name, last_name, phone_number, city, user_type, last_activity_at) 
             VALUES (?, ?, ?, ?, ?, ?, ?, NOW())",
            [
                strtolower(trim($data['email'])),
                $passwordHash,
                trim($data['first_name']),
                trim($data['last_name']),
                !empty($data['phone_number']) ? trim($data['phone_number']) : null,
                !empty($data['city']) ? trim($data['city']) : null,
                in_array($data['user_type'] ?? 'owner', ['owner', 'breeder', 'veterinarian']) ? ($data['user_type'] ?? 'owner') : 'owner'
            ]
        );

        $userId = $this->db->lastInsertId();

        // Créer les paramètres par défaut
        $this->db->query(
            "INSERT INTO user_settings (user_id) VALUES (?)",
            [$userId]
        );

        // Enregistrer les consentements RGPD
        $consentService = new ConsentService();
        $ipAddress = $_SERVER['REMOTE_ADDR'] ?? null;
        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? null;
        
        if (!$consentService->recordConsents($userId, $consents, $ipAddress, $userAgent)) {
            Logger::warning('Failed to record consents during registration', ['user_id' => $userId]);
            // Ne pas bloquer l'inscription mais logger l'erreur
        }

        // Générer le token
        $token = $this->jwt->encode(['user_id' => $userId, 'email' => $data['email']]);

        // Récupérer l'utilisateur créé
        $user = $this->db->fetchOne("SELECT id, email, first_name, last_name, city, profile_picture_url, user_type FROM users WHERE id = ?", [$userId]);

        Response::success([
            'user' => $user,
            'token' => $token
        ], 'Inscription réussie', 201);
    }

    public function login($params = []) {
        try {
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? 'unknown';
            
            // Initialiser les services avec protection
            $behaviorService = null;
            $captchaService = null;
            
            try {
                $behaviorService = new BehaviorDetectionService();
            } catch (Exception $e) {
                Logger::warning('AuthController::login - BehaviorDetectionService unavailable', [
                    'error' => $e->getMessage()
                ]);
            } catch (Error $e) {
                Logger::warning('AuthController::login - BehaviorDetectionService class not found');
            }
            
            try {
                $captchaService = new CaptchaService();
            } catch (Exception $e) {
                Logger::warning('AuthController::login - CaptchaService unavailable', [
                    'error' => $e->getMessage()
                ]);
            } catch (Error $e) {
                Logger::warning('AuthController::login - CaptchaService class not found');
            }
            
            // Vérifier si l'IP est bloquée (si service disponible)
            if ($behaviorService) {
                try {
                    if ($behaviorService->isBlocked($ipAddress, 'login')) {
                        Response::error('Trop de tentatives. Veuillez réessayer plus tard.', 429);
                    }
                } catch (Exception $e) {
                    Logger::warning('AuthController::login - Error checking IP block', [
                        'error' => $e->getMessage()
                    ]);
                    // Continuer même si la vérification échoue
                }
            }
            
            $rawInput = file_get_contents('php://input');
            $data = json_decode($rawInput, true);
            
            if (!$data || !is_array($data)) {
                Logger::error('AuthController::login - Invalid request data', [
                    'ip' => $ipAddress
                ]);
                Response::error('Invalid request data', 400);
            }
            
            // Sanitization des données
            $data = Validator::sanitizeInput($data);
            
            // Détecter les tentatives d'injection
            if (SecurityService::detectSqlInjection($data['email'] ?? '') || 
                SecurityService::detectXss($data['email'] ?? '')) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt(null, 'suspicious_login', $ipAddress, false);
                    } catch (Exception $e) {
                        Logger::warning('AuthController::login - Error recording suspicious attempt', [
                            'error' => $e->getMessage()
                        ]);
                    }
                }
                Response::error('Requête invalide', 400);
            }
            
            // Vérifier le captcha si nécessaire (si service disponible)
            if ($captchaService) {
                try {
                    $requiresCaptcha = $captchaService->requiresCaptcha(null, $ipAddress, 'login');
                    if ($requiresCaptcha) {
                        if (empty($data['captcha_challenge']) || !$captchaService->verifyChallenge($data['captcha_challenge'], null, $ipAddress)) {
                            if ($behaviorService) {
                                try {
                                    $behaviorService->recordAttempt(null, 'login', $ipAddress, false);
                                } catch (Exception $e) {
                                    // Ignorer l'erreur de logging
                                }
                            }
                            Response::error('Vérification de sécurité requise', 403);
                        }
                    }
                } catch (Exception $e) {
                    Logger::warning('AuthController::login - Error checking captcha', [
                        'error' => $e->getMessage()
                    ]);
                    // Continuer sans captcha en cas d'erreur
                }
            }
            
            $validator = new Validator();

            if (!$validator->validate($data, [
                'email' => 'required|email|max:255',
                'password' => 'required|max:255'
            ])) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt(null, 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Response::error('Validation failed', 400, $validator->getErrors());
            }

            $email = strtolower(trim($data['email']));
            
            // Détecter brute force avant la requête DB (si service disponible)
            if ($behaviorService) {
                try {
                    if ($behaviorService->detectBruteForce($email, 'login', 15, 5)) {
                        Response::error('Trop de tentatives. Veuillez réessayer dans 15 minutes.', 429);
                    }
                } catch (Exception $e) {
                    Logger::warning('AuthController::login - Error detecting brute force', [
                        'error' => $e->getMessage()
                    ]);
                    // Continuer même si la détection échoue
                }
            }
            
            $user = $this->db->fetchOne(
                "SELECT id, email, password_hash, first_name, last_name, city, profile_picture_url, user_type, is_active 
                 FROM users WHERE email = ?",
                [$email]
            );

            if (!$user) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt(null, 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Logger::warning('AuthController::login - User not found', ['ip' => $ipAddress]);
                Response::error('Email ou mot de passe incorrect', 401);
            }

            if (!password_verify($data['password'], $user['password_hash'])) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Logger::warning('AuthController::login - Invalid password', ['user_id' => $user['id']]);
                Response::error('Email ou mot de passe incorrect', 401);
            }

            if (!$user['is_active']) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Logger::warning('AuthController::login - Account disabled', ['user_id' => $user['id']]);
                Response::error('Compte désactivé', 403);
            }

            // Mettre à jour last_login_at et last_activity_at
            $this->db->query("UPDATE users SET last_login_at = NOW(), last_activity_at = NOW() WHERE id = ?", [$user['id']]);

            // ============================================
            // SINGLE DEVICE LOGIN - INVALIDER TOUTES LES AUTRES SESSIONS
            // ============================================
            // Cette opération invalide automatiquement toutes les sessions existantes
            // et crée une nouvelle session pour cet appareil
            try {
                $this->deviceSessionService->invalidateUserSessions($user['id']);
            } catch (Exception $e) {
                Logger::warning('AuthController::login - Error invalidating sessions', [
                    'error' => $e->getMessage(),
                    'user_id' => $user['id']
                ]);
                // Continuer même si l'invalidation échoue
            }

            // Générer le refresh token
            $refreshToken = bin2hex(random_bytes(64));
            
            // Créer la nouvelle session d'appareil (invalide automatiquement les anciennes)
            $deviceSession = null;
            try {
                $deviceSession = $this->deviceSessionService->createDeviceSession(
                    $user['id'],
                    $refreshToken,
                    $ipAddress,
                    $userAgent
                );
            } catch (Exception $e) {
                Logger::warning('AuthController::login - Error creating device session', [
                    'error' => $e->getMessage(),
                    'user_id' => $user['id']
                ]);
                // Créer une session fallback
                $config = require __DIR__ . '/../config/config.php';
                $refreshExpiration = $config['jwt']['refresh_expiration'] ?? 604800;
                $deviceSession = [
                    'device_id' => 'fallback',
                    'expires_at' => date('Y-m-d H:i:s', time() + $refreshExpiration)
                ];
            }

            // Générer le token JWT (expiration courte - 15 minutes)
            $token = $this->jwt->encode(['user_id' => $user['id'], 'email' => $user['email']]);

            unset($user['password_hash']);

            // Enregistrer la réussite (si service disponible)
            if ($behaviorService) {
                try {
                    $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, true);
                } catch (Exception $e) {
                    Logger::warning('AuthController::login - Error recording success', [
                        'error' => $e->getMessage()
                    ]);
                }
                
                try {
                    $behaviorService->updateTrustScore($user['id']);
                } catch (Exception $e) {
                    Logger::warning('AuthController::login - Error updating trust score', [
                        'error' => $e->getMessage()
                    ]);
                }
            }

            Logger::info('AuthController::login - Login successful', [
                'user_id' => $user['id'],
                'device_id' => $deviceSession['device_id'] ?? 'unknown'
            ]);

            // Définir le refresh token en cookie HTTP-only sécurisé
            $isHttps = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on';
            $cookieExpires = strtotime($deviceSession['expires_at']);
            setcookie(
                'refresh_token',
                $refreshToken,
                [
                    'expires' => $cookieExpires,
                    'path' => '/',
                    'domain' => '',
                    'secure' => $isHttps, // HTTPS seulement en production
                    'httponly' => true, // HTTP-only pour sécurité
                    'samesite' => 'Strict' // Protection CSRF
                ]
            );

            // Ne PAS renvoyer le refresh_token dans la réponse JSON (sécurité)
            Response::success([
                'user' => $user,
                'token' => $token
            ], 'Connexion réussie');
        } catch (Exception $e) {
            Logger::error('AuthController::login - Exception', [
                'message' => $e->getMessage(),
                'ip' => $_SERVER['REMOTE_ADDR'] ?? 'unknown',
                'trace' => $e->getTraceAsString()
            ]);
            Response::exception($e, 500);
        }
    }
    
    /**
     * Rafraîchit un token JWT avec un refresh token
     * Le refresh token doit être fourni via cookie HTTP-only
     * Implémente la rotation des refresh tokens
     */
    public function refresh($params = []) {
        try {
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? 'unknown';
            
            // Récupérer le refresh token depuis le cookie HTTP-only
            $refreshToken = $_COOKIE['refresh_token'] ?? null;
            
            if (empty($refreshToken)) {
                Logger::warning('AuthController::refresh - No refresh token in cookie', [
                    'ip' => $ipAddress,
                    'cookies' => array_keys($_COOKIE)
                ]);
                Response::error('Refresh token requis', 401, null, 'REFRESH_TOKEN_MISSING');
            }
            
            // Vérifier la session d'appareil
            $session = $this->deviceSessionService->verifyDeviceSession($refreshToken, $ipAddress, $userAgent);
            
            if (!$session) {
                Logger::warning('AuthController::refresh - Invalid or expired device session', [
                    'ip' => $ipAddress
                ]);
                // Supprimer le cookie invalide
                setcookie('refresh_token', '', [
                    'expires' => time() - 3600,
                    'path' => '/',
                    'domain' => '',
                    'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on',
                    'httponly' => true,
                    'samesite' => 'Strict'
                ]);
                Response::error('Session invalide ou expirée', 401, null, 'DEVICE_SESSION_INVALIDATED');
            }
            
            $userId = $session['user_id'];
            
            // Vérifier que l'utilisateur existe et est actif
            $user = $this->db->fetchOne(
                "SELECT id, email FROM users WHERE id = ? AND is_active = 1",
                [$userId]
            );
            
            if (!$user) {
                Logger::warning('AuthController::refresh - User not found or inactive', [
                    'user_id' => $userId
                ]);
                // Invalider la session
                $this->deviceSessionService->invalidateDeviceSession($userId, $session['device_id']);
                Response::error('Utilisateur introuvable', 401, null, 'USER_NOT_FOUND');
            }
            
            // ROTATION DU REFRESH TOKEN (sécurité)
            $newRefreshToken = bin2hex(random_bytes(64));
            $rotatedSession = $this->deviceSessionService->rotateRefreshToken($refreshToken, $newRefreshToken);
            
            if (!$rotatedSession) {
                Logger::error('AuthController::refresh - Failed to rotate refresh token', [
                    'user_id' => $userId
                ]);
                Response::error('Erreur lors de la rotation du token', 500, null, 'ROTATION_FAILED');
            }
            
            // Générer un nouveau token JWT (15 minutes)
            $token = $this->jwt->encode(['user_id' => $user['id'], 'email' => $user['email']]);
            
            // Définir le nouveau refresh token en cookie HTTP-only
            $isHttps = isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on';
            $cookieExpires = strtotime($rotatedSession['expires_at']);
            setcookie(
                'refresh_token',
                $newRefreshToken,
                [
                    'expires' => $cookieExpires,
                    'path' => '/',
                    'domain' => '',
                    'secure' => $isHttps,
                    'httponly' => true,
                    'samesite' => 'Strict'
                ]
            );
            
            Logger::info('AuthController::refresh - Token refreshed successfully', [
                'user_id' => $user['id'],
                'device_id' => $rotatedSession['device_id']
            ]);
            
            // Ne PAS renvoyer le refresh_token dans la réponse JSON
            Response::success([
                'token' => $token
            ], 'Token rafraîchi');
        } catch (Exception $e) {
            Logger::error('AuthController::refresh - Exception', [
                'message' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::exception($e, 500);
        }
    }

    public function logout($params = []) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            
            if ($userId) {
                // Invalider toutes les sessions de l'utilisateur
                $this->deviceSessionService->invalidateUserSessions($userId);
                
                // Révoquer le token JWT actuel si présent
                $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
                if (preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
                    $this->jwt->revoke($matches[1]);
                }
                
                Logger::info('AuthController::logout - User logged out', ['user_id' => $userId]);
            }
            
            // Supprimer le cookie refresh_token
            setcookie('refresh_token', '', [
                'expires' => time() - 3600,
                'path' => '/',
                'domain' => '',
                'secure' => isset($_SERVER['HTTPS']) && $_SERVER['HTTPS'] === 'on',
                'httponly' => true,
                'samesite' => 'Strict'
            ]);
            
            Response::success(null, 'Déconnexion réussie');
        } catch (Exception $e) {
            Logger::error('AuthController::logout - Exception', [
                'message' => $e->getMessage()
            ]);
            Response::exception($e, 500);
        }
    }

    public function me($params = []) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $user = $this->db->fetchOne(
            "SELECT id, email, first_name, last_name, phone_number, city, profile_picture_url, 
                    user_type, is_verified, created_at, last_login_at 
             FROM users WHERE id = ?",
            [$userId]
        );

        if (!$user) {
            Response::error('User not found', 404);
        }

        Response::success($user);
    }
}
