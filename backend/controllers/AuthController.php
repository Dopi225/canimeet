<?php

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/BehaviorDetectionService.php';
require_once __DIR__ . '/../core/CaptchaService.php';
require_once __DIR__ . '/../core/DeviceSessionService.php';
require_once __DIR__ . '/../core/RefreshTokenService.php';
require_once __DIR__ . '/../services/ConsentService.php';
require_once __DIR__ . '/../services/AuditService.php';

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
        try {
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
                'birth_date' => 'required|date',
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

            // Vérifier la majorité (18+)
            if (empty($data['is_major'])) {
                Response::error('Confirmation de majorité requise', 400);
            }

            $birthDate = $data['birth_date'] ?? null;
            $birthDateObj = $birthDate ? DateTime::createFromFormat('Y-m-d', $birthDate) : null;
            if (!$birthDateObj || $birthDateObj->format('Y-m-d') !== $birthDate) {
                Response::error('Date de naissance invalide', 400);
            }

            $today = new DateTime();
            $age = $today->diff($birthDateObj)->y;
            if ($age < 18) {
                Response::error('Vous devez être majeur pour créer un compte', 400);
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
            $firstName = isset($data['first_name']) ? trim($data['first_name']) : '';
            $lastName = isset($data['last_name']) ? trim($data['last_name']) : '';
            $this->db->query(
                "INSERT INTO users (email, password_hash, first_name, last_name, phone_number, city, user_type, birth_date, is_major, last_activity_at) 
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())",
                [
                    strtolower(trim($data['email'])),
                    $passwordHash,
                    $firstName,
                    $lastName,
                    !empty($data['phone_number']) ? trim($data['phone_number']) : null,
                    !empty($data['city']) ? trim($data['city']) : null,
                    in_array($data['user_type'] ?? 'owner', ['owner', 'breeder', 'veterinarian']) ? ($data['user_type'] ?? 'owner') : 'owner',
                    $birthDate,
                    1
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
            $user = $this->db->fetchOne("SELECT id, email, first_name, last_name, city, profile_picture_url, user_type, role FROM users WHERE id = ?", [$userId]);

            try {
                (new AuditService())->log('register', ['user_id' => $userId], $userId);
            } catch (Exception $e) {
                // Ne pas faire échouer l'inscription
            }

            Response::success([
                'user' => $user,
                'token' => $token
            ], 'Inscription réussie', 201);
        } catch (PDOException $e) {
            Logger::error('AuthController::register - Database error', [
                'error' => $e->getMessage(),
                'code' => $e->getCode()
            ]);
            Response::error('Erreur lors de l\'inscription', 500);
        } catch (Exception $e) {
            Logger::error('AuthController::register - Exception', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::exception($e, 500);
        }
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
                "SELECT id, email, password_hash, first_name, last_name, city, profile_picture_url, user_type, role, is_active, 
                        is_banned, is_suspended, suspended_until, suspension_reason, ban_reason, is_verified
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

            // Vérifier le mot de passe AVANT de vérifier le statut du compte
            // (pour éviter de révéler si le compte existe si le mot de passe est incorrect)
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

            // Maintenant que le mot de passe est correct, vérifier le statut du compte
            // Vérifier si le compte est banni
            if ($user['is_banned'] == 1) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Logger::warning('AuthController::login - Account banned', ['user_id' => $user['id']]);
                $banReason = !empty($user['ban_reason']) ? $user['ban_reason'] : 'Votre compte a été banni.';
                Response::error([
                    'message' => 'Votre compte a été banni.',
                    'reason' => $banReason,
                    'contact_admin' => 'Pour toute question, veuillez contacter l\'administrateur.'
                ], 403);
            }

            // Vérifier si le compte est suspendu
            if ($user['is_suspended'] == 1) {
                $suspendedUntil = $user['suspended_until'];
                $isStillSuspended = false;
                
                if ($suspendedUntil && strtotime($suspendedUntil) > time()) {
                    $isStillSuspended = true;
                } else if ($suspendedUntil) {
                    // La suspension a expiré, réactiver le compte
                    $this->db->query(
                        "UPDATE users SET is_suspended = 0, suspended_until = NULL, suspension_reason = NULL WHERE id = ?",
                        [$user['id']]
                    );
                    Logger::info('AuthController::login - Suspension expired, account reactivated', ['user_id' => $user['id']]);
                }

                if ($isStillSuspended) {
                    if ($behaviorService) {
                        try {
                            $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, false);
                        } catch (Exception $e) {
                            // Ignorer l'erreur de logging
                        }
                    }
                    Logger::warning('AuthController::login - Account suspended', [
                        'user_id' => $user['id'],
                        'suspended_until' => $suspendedUntil
                    ]);
                    $suspensionReason = !empty($user['suspension_reason']) ? $user['suspension_reason'] : 'Votre compte a été suspendu.';
                    $suspendedUntilFormatted = date('d/m/Y à H:i', strtotime($suspendedUntil));
                    Response::error([
                        'message' => 'Votre compte est suspendu.',
                        'reason' => $suspensionReason,
                        'suspended_until' => $suspendedUntil,
                        'suspended_until_formatted' => $suspendedUntilFormatted,
                        'contact_admin' => 'Pour toute question, veuillez contacter l\'administrateur.'
                    ], 403);
                }
            }

            // Vérifier si le compte est désactivé
            if (!$user['is_active']) {
                if ($behaviorService) {
                    try {
                        $behaviorService->recordAttempt($user['id'], 'login', $ipAddress, false);
                    } catch (Exception $e) {
                        // Ignorer l'erreur de logging
                    }
                }
                Logger::warning('AuthController::login - Account disabled', ['user_id' => $user['id']]);
                Response::error([
                    'message' => 'Votre compte a été désactivé.',
                    'contact_admin' => 'Pour toute question, veuillez contacter l\'administrateur.'
                ], 403);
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
            // Erreur critique si la table/device session n'est pas disponible
            try {
                $deviceSession = $this->deviceSessionService->createDeviceSession(
                    $user['id'],
                    $refreshToken,
                    $ipAddress,
                    $userAgent
                );
            } catch (Exception $e) {
                Logger::error('AuthController::login - Device session unavailable', [
                    'error' => $e->getMessage(),
                    'user_id' => $user['id']
                ]);
                Response::error('Service d\'authentification indisponible', 503, null, 'DEVICE_SESSION_UNAVAILABLE');
            }

            // Générer le token JWT (expiration courte - 15 minutes)
            $token = $this->jwt->encode(['user_id' => $user['id'], 'email' => $user['email']]);

            // Ne plus envoyer l'email de vérification à la connexion : envoi uniquement sur demande depuis le profil (sendVerificationEmail).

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
            // Hostinger/proxy: $_SERVER['HTTPS'] n'est pas toujours fiable
            $isHttps = (
                (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
                (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) ||
                (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ||
                (strtolower((string)($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https')
            );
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

            try {
                (new AuditService())->log('login', ['ip' => $_SERVER['REMOTE_ADDR'] ?? null], $user['id']);
            } catch (Exception $e) {
                // Ne pas faire échouer la connexion
            }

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
            try {
                $session = $this->deviceSessionService->verifyDeviceSession($refreshToken, $ipAddress, $userAgent);
            } catch (Exception $e) {
                Logger::error('AuthController::refresh - Device session check failed', [
                    'error' => $e->getMessage(),
                    'ip' => $ipAddress
                ]);
                Response::error('Service d\'authentification indisponible', 503, null, 'DEVICE_SESSION_UNAVAILABLE');
            }
            
            if (!$session) {
                Logger::warning('AuthController::refresh - Invalid or expired device session', [
                    'ip' => $ipAddress
                ]);
                // Supprimer le cookie invalide
                setcookie('refresh_token', '', [
                    'expires' => time() - 3600,
                    'path' => '/',
                    'domain' => '',
                    'secure' => (
                        (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
                        (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) ||
                        (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ||
                        (strtolower((string)($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https')
                    ),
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
            $isHttps = (
                (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
                (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) ||
                (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ||
                (strtolower((string)($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https')
            );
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
                'secure' => (
                    (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
                    (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443) ||
                    (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ||
                    (strtolower((string)($_SERVER['REQUEST_SCHEME'] ?? '')) === 'https')
                ),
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
        try {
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
        } catch (PDOException $e) {
            Logger::error('AuthController::me - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération du profil', 500);
        } catch (Exception $e) {
            Logger::error('AuthController::me - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Demande de réinitialisation de mot de passe
     * POST /api/auth/forgot-password
     */
    public function forgotPassword($params = []) {
        try {
            $data = json_decode(file_get_contents('php://input'), true);
            
            if (!$data || !isset($data['email'])) {
                Response::error('Email requis', 400);
            }

            $email = strtolower(trim($data['email']));
            
            // Vérifier si l'utilisateur existe
            $user = $this->db->fetchOne(
                "SELECT id, email, first_name, last_name FROM users WHERE email = ?",
                [$email]
            );

            // Ne pas révéler si l'email existe ou non (sécurité)
            // Toujours retourner un succès même si l'email n'existe pas
            if ($user) {
                // Générer un token sécurisé
                $token = bin2hex(random_bytes(32));
                $expiresAt = date('Y-m-d H:i:s', time() + 3600); // 1 heure

                // Supprimer les anciens tokens non utilisés pour cet utilisateur
                $this->db->query(
                    "DELETE FROM password_reset_tokens 
                     WHERE user_id = ? AND (used_at IS NULL OR expires_at < NOW())",
                    [$user['id']]
                );

                // Créer le nouveau token
                $this->db->query(
                    "INSERT INTO password_reset_tokens (user_id, token, expires_at) 
                     VALUES (?, ?, ?)",
                    [$user['id'], password_hash($token, PASSWORD_DEFAULT), $expiresAt]
                );

                // Construire l'URL de réinitialisation
                $config = require __DIR__ . '/../config/config.php';
                $frontendUrl = $config['frontend_url'] ?? 'https://inwoof.com';
                $resetUrl = $frontendUrl . '/reset-password?token=' . urlencode($token) . '&email=' . urlencode($email);

                // Envoyer l'email
                try {
                    require_once __DIR__ . '/../core/EmailService.php';
                    $emailService = new EmailService();
                    $userName = trim($user['first_name'] . ' ' . $user['last_name']);
                    $emailSent = $emailService->sendPasswordResetEmail($user['email'], $userName, $token, $resetUrl);

                    if (!$emailSent) {
                        Logger::warning('Failed to send password reset email', ['user_id' => $user['id']]);
                        // Ne pas révéler l'erreur à l'utilisateur pour la sécurité
                    }
                } catch (Exception $e) {
                    Logger::error('Error sending password reset email', [
                        'user_id' => $user['id'],
                        'error' => $e->getMessage()
                    ]);
                }

                Logger::info('Password reset requested', ['user_id' => $user['id']]);
            }

            // Toujours retourner un succès pour ne pas révéler si l'email existe
            Response::success(null, 'Si cet email existe, vous recevrez un lien de réinitialisation.');
        } catch (PDOException $e) {
            Logger::error('AuthController::forgotPassword - Database error', [
                'error' => $e->getMessage()
            ]);
            // Toujours retourner un succès pour ne pas révéler si l'email existe
            Response::success(null, 'Si cet email existe, vous recevrez un lien de réinitialisation.');
        } catch (Exception $e) {
            Logger::error('AuthController::forgotPassword - Exception', [
                'error' => $e->getMessage()
            ]);
            // Toujours retourner un succès pour ne pas révéler si l'email existe
            Response::success(null, 'Si cet email existe, vous recevrez un lien de réinitialisation.');
        }
    }

    /**
     * Vérifie l'email d'un compte
     * GET /api/auth/verify-email?token=...&email=...
     */
    public function verifyEmail($params = []) {
        $acceptHeader = $_SERVER['HTTP_ACCEPT'] ?? '';
        $wantsHtml = (strpos($acceptHeader, 'text/html') !== false);

        $config = require __DIR__ . '/../config/config.php';
        $frontendUrl = $config['frontend_url'] ?? null;

        $respond = function($ok, $message, $statusCode = 200) use ($wantsHtml, $frontendUrl) {
            if ($wantsHtml && !empty($frontendUrl)) {
                $status = $ok ? 'success' : 'error';
                $redirectUrl = rtrim($frontendUrl, '/') . '/verify-email?status=' . urlencode($status);
                header('Location: ' . $redirectUrl, true, 302);
                exit;
            }

            if ($wantsHtml) {
                http_response_code($statusCode);
                header('Content-Type: text/html; charset=utf-8');
                $title = $ok ? 'Vérification réussie' : 'Vérification impossible';
                $status = $ok ? '✅' : '⚠️';
                echo '<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>'
                    . htmlspecialchars($title)
                    . '</title></head><body style="font-family: Arial, sans-serif; padding: 24px; color:#212121;">'
                    . '<h1>' . $status . ' ' . htmlspecialchars($title) . '</h1>'
                    . '<p>' . htmlspecialchars($message) . '</p>'
                    . '</body></html>';
                exit;
            }

            if ($ok) {
                Response::success(null, $message, $statusCode);
            } else {
                Response::error($message, $statusCode);
            }
        };

        try {
            $token = trim($_GET['token'] ?? '');
            $email = strtolower(trim($_GET['email'] ?? ''));

            if (empty($token) || empty($email)) {
                $respond(false, 'Token et email requis', 400);
            }

            $user = $this->db->fetchOne(
                "SELECT id, email, is_verified FROM users WHERE email = ?",
                [$email]
            );

            if (!$user) {
                $respond(false, 'Lien de vérification invalide ou expiré', 400);
            }

            if (!empty($user['is_verified']) && (int)$user['is_verified'] === 1) {
                $respond(true, 'Votre compte est déjà vérifié.', 200);
            }

            $tokens = $this->db->fetchAll(
                "SELECT id, token 
                 FROM email_verification_tokens 
                 WHERE user_id = ? AND used_at IS NULL AND expires_at > NOW()",
                [$user['id']]
            );

            if (!$tokens) {
                $respond(false, 'Lien de vérification invalide ou expiré', 400);
            }

            $matchedTokenId = null;
            foreach ($tokens as $row) {
                if (!empty($row['token']) && password_verify($token, $row['token'])) {
                    $matchedTokenId = $row['id'];
                    break;
                }
            }

            if (!$matchedTokenId) {
                $respond(false, 'Lien de vérification invalide ou expiré', 400);
            }

            $this->db->query("UPDATE users SET is_verified = 1 WHERE id = ?", [$user['id']]);
            $this->db->query("UPDATE email_verification_tokens SET used_at = NOW() WHERE id = ?", [$matchedTokenId]);
            $this->db->query("DELETE FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL", [$user['id']]);

            $respond(true, 'Votre compte est maintenant vérifié.', 200);
        } catch (Exception $e) {
            Logger::error('AuthController::verifyEmail - Exception', [
                'message' => $e->getMessage(),
                'email' => $email ?? null
            ]);
            $respond(false, 'Une erreur est survenue. Veuillez réessayer plus tard.', 500);
        }
    }

    /**
     * Envoie l'email de vérification sur demande (depuis le profil).
     * POST /api/auth/send-verification-email
     * Requiert une session authentifiée. N'envoie rien si le compte est déjà vérifié.
     */
    public function sendVerificationEmail($params = []) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $user = $this->db->fetchOne(
                "SELECT id, email, first_name, last_name, is_verified FROM users WHERE id = ?",
                [$userId]
            );
            if (!$user) {
                Response::error('Utilisateur introuvable', 404);
            }
            if (!empty($user['is_verified']) && (int)$user['is_verified'] === 1) {
                Response::success(null, 'Votre compte est déjà vérifié.');
            }

            $this->db->query(
                "DELETE FROM email_verification_tokens 
                 WHERE user_id = ? AND (used_at IS NOT NULL OR expires_at < NOW())",
                [$userId]
            );
            $recentToken = $this->db->fetchOne(
                "SELECT created_at FROM email_verification_tokens 
                 WHERE user_id = ? AND used_at IS NULL AND expires_at > NOW() ORDER BY created_at DESC LIMIT 1",
                [$userId]
            );
            $cooldownSeconds = 600;
            if ($recentToken && !empty($recentToken['created_at'])) {
                $ageSeconds = time() - strtotime($recentToken['created_at']);
                if ($ageSeconds < $cooldownSeconds) {
                    Response::success(null, 'Un email a déjà été envoyé. Vérifiez votre boîte de réception ou réessayez dans ' . ceil(($cooldownSeconds - $ageSeconds) / 60) . ' minutes.');
                }
            }

            $verificationToken = bin2hex(random_bytes(32));
            $expiresAt = date('Y-m-d H:i:s', time() + 86400);
            $this->db->query("DELETE FROM email_verification_tokens WHERE user_id = ? AND used_at IS NULL", [$userId]);
            $this->db->query(
                "INSERT INTO email_verification_tokens (user_id, token, expires_at) VALUES (?, ?, ?)",
                [$userId, password_hash($verificationToken, PASSWORD_DEFAULT), $expiresAt]
            );

            $config = require __DIR__ . '/../config/config.php';
            $frontendUrl = $config['frontend_url'] ?? null;
            $verifyUrl = null;
            if (!empty($frontendUrl)) {
                $verifyUrl = rtrim($frontendUrl, '/') . '/verify-email?token=' . urlencode($verificationToken) . '&email=' . urlencode($user['email']);
            } else {
                $scheme = (
                    (strtolower((string)($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https') ||
                    (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
                    (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443)
                ) ? 'https' : 'http';
                $host = $_SERVER['HTTP_HOST'] ?? '';
                $baseUrl = $host ? ($scheme . '://' . $host) : '';
                $verifyUrl = $baseUrl . '/verify-email?token=' . urlencode($verificationToken) . '&email=' . urlencode($user['email']);
            }

            if (empty($verifyUrl)) {
                Response::error('Configuration serveur manquante', 500);
            }

            require_once __DIR__ . '/../core/EmailService.php';
            $emailService = new EmailService();
            $userName = trim(($user['first_name'] ?? '') . ' ' . ($user['last_name'] ?? ''));
            $emailSent = $emailService->sendEmailVerification($user['email'], $userName, $verifyUrl);

            if (!$emailSent) {
                Logger::warning('AuthController::sendVerificationEmail - Failed to send', ['user_id' => $userId]);
                Response::error('Impossible d\'envoyer l\'email pour le moment. Réessayez plus tard.', 503);
            }

            Response::success(null, 'Un email de vérification a été envoyé à votre adresse. Consultez votre boîte de réception.');
        } catch (Exception $e) {
            Logger::error('AuthController::sendVerificationEmail - Exception', ['message' => $e->getMessage()]);
            Response::error('Une erreur est survenue.', 500);
        }
    }

    /**
     * Réinitialise le mot de passe avec un token
     * POST /api/auth/reset-password
     */
    public function resetPassword($params = []) {
        try {
            $data = json_decode(file_get_contents('php://input'), true);
            
            if (!$data || !isset($data['token']) || !isset($data['email']) || !isset($data['password'])) {
                Response::error('Token, email et nouveau mot de passe requis', 400);
            }

            $token = trim($data['token']);
            $email = strtolower(trim($data['email']));
            $password = $data['password'];

            // Valider le mot de passe
            if (strlen($password) < 8) {
                Response::error('Le mot de passe doit contenir au moins 8 caractères', 400);
            }
            if (!preg_match('/[A-Z]/', $password) || !preg_match('/[a-z]/', $password) || !preg_match('/[0-9]/', $password)) {
                Response::error('Le mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre', 400);
            }

            // Récupérer l'utilisateur
            $user = $this->db->fetchOne(
                "SELECT id FROM users WHERE email = ?",
                [$email]
            );

            if (!$user) {
                Response::error('Token invalide ou expiré', 400);
            }

            // Récupérer tous les tokens non expirés pour cet utilisateur
            $tokens = $this->db->fetchAll(
                "SELECT id, token, expires_at, used_at 
                 FROM password_reset_tokens 
                 WHERE user_id = ? AND expires_at > NOW() AND used_at IS NULL
                 ORDER BY created_at DESC",
                [$user['id']]
            );

            $validToken = null;
            foreach ($tokens as $storedToken) {
                if (password_verify($token, $storedToken['token'])) {
                    $validToken = $storedToken;
                    break;
                }
            }

            if (!$validToken) {
                Response::error('Token invalide ou expiré', 400);
            }

            // Mettre à jour le mot de passe
            $passwordHash = password_hash($password, PASSWORD_DEFAULT);
            $this->db->query(
                "UPDATE users SET password_hash = ? WHERE id = ?",
                [$passwordHash, $user['id']]
            );

            // Marquer le token comme utilisé
            $this->db->query(
                "UPDATE password_reset_tokens SET used_at = NOW() WHERE id = ?",
                [$validToken['id']]
            );

            // Supprimer tous les autres tokens de cet utilisateur
            $this->db->query(
                "DELETE FROM password_reset_tokens WHERE user_id = ? AND id != ?",
                [$user['id'], $validToken['id']]
            );

            Logger::info('Password reset successful', ['user_id' => $user['id']]);

            Response::success(null, 'Mot de passe réinitialisé avec succès');
        } catch (PDOException $e) {
            Logger::error('AuthController::resetPassword - Database error', [
                'error' => $e->getMessage()
            ]);
            Response::error('Erreur lors de la réinitialisation du mot de passe', 500);
        } catch (Exception $e) {
            Logger::error('AuthController::resetPassword - Exception', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Modifie le mot de passe (utilisateur connecté)
     * POST /api/auth/change-password
     * HOTFIX 2025-12-11: Valider oldPassword, révoquer refresh tokens, code d'erreur INVALID_CREDENTIALS
     */
    public function changePassword($params = []) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $data = json_decode(file_get_contents('php://input'), true);
            
            // HOTFIX: Accepter oldPassword (nouveau) et current_password (compatibilité)
            $oldPassword = trim($data['oldPassword'] ?? $data['current_password'] ?? '');
            $newPassword = trim($data['new_password'] ?? '');
            
            if (empty($oldPassword) || empty($newPassword)) {
                Response::error('Mot de passe actuel et nouveau mot de passe requis', 400);
            }

            // Valider le nouveau mot de passe
            if (strlen($newPassword) < 8) {
                Response::error('Le nouveau mot de passe doit contenir au moins 8 caractères', 400);
            }
            if (!preg_match('/[A-Z]/', $newPassword) || !preg_match('/[a-z]/', $newPassword) || !preg_match('/[0-9]/', $newPassword)) {
                Response::error('Le nouveau mot de passe doit contenir au moins une majuscule, une minuscule et un chiffre', 400);
            }

            // Récupérer l'utilisateur avec son mot de passe
            $user = $this->db->fetchOne(
                "SELECT id, password_hash FROM users WHERE id = ?",
                [$userId]
            );

            if (!$user) {
                Logger::error('Password change failed: User not found', ['user_id' => $userId]);
                Response::error('Utilisateur non trouvé', 404);
            }

            // HOTFIX: Vérifier que password_hash existe et n'est pas vide
            if (empty($user['password_hash'])) {
                Logger::error('Password change failed: No password hash in database', ['user_id' => $userId]);
                Response::error('Erreur: aucun mot de passe enregistré. Veuillez utiliser la réinitialisation de mot de passe.', 500);
            }

            // HOTFIX: Valider oldPassword côté serveur avec le hash en DB
            $passwordVerified = password_verify($oldPassword, $user['password_hash']);
            if (!$passwordVerified) {
                Logger::warning('Password change failed: Incorrect old password', ['user_id' => $userId]);
                // HOTFIX: Si mismatch → 400 INVALID_CREDENTIALS avec message clair
                Response::error('Mot de passe actuel incorrect', 400, null, 'INVALID_CREDENTIALS');
            }

            // Vérifier que le nouveau mot de passe est différent
            if (password_verify($newPassword, $user['password_hash'])) {
                Response::error('Le nouveau mot de passe doit être différent de l\'ancien', 400);
            }

            // HOTFIX: Mettre à jour le mot de passe dans une transaction
            $this->db->getConnection()->beginTransaction();
            
            try {
                // Mettre à jour le mot de passe
                $newPasswordHash = password_hash($newPassword, PASSWORD_DEFAULT);
                
                if (empty($newPasswordHash)) {
                    throw new Exception('Hash generation failed');
                }
                
                $this->db->query(
                    "UPDATE users SET password_hash = ? WHERE id = ?",
                    [$newPasswordHash, $userId]
                );
                
                // HOTFIX: Révoquer tous les refresh tokens associés (les deux systèmes)
                // 1. Révoquer les refresh tokens de la table refresh_tokens
                $refreshTokenService = new RefreshTokenService();
                $refreshTokenService->revokeUserTokens($userId);
                
                // 2. Révoquer les device sessions (qui contiennent aussi des refresh tokens)
                $this->deviceSessionService->invalidateUserSessions($userId);
                
                // 3. Révoquer tous les JWT tokens en ajoutant à la blacklist
                // Note: On ne peut pas révoquer tous les JWT sans connaître leurs jti,
                // mais les refresh tokens étant révoqués, les nouveaux tokens ne pourront plus être générés
                
                // Vérifier que la mise à jour a réussi
                $updatedUser = $this->db->fetchOne(
                    "SELECT password_hash FROM users WHERE id = ?",
                    [$userId]
                );
                
                if (!$updatedUser || !password_verify($newPassword, $updatedUser['password_hash'])) {
                    throw new Exception('Update verification failed');
                }
                
                $this->db->getConnection()->commit();
                
                Logger::info('Password changed successfully - all tokens revoked', [
                    'user_id' => $userId
                ]);

                // HOTFIX: Retourner 200 { success:true }
                Response::success(['success' => true], 'Mot de passe modifié avec succès. Veuillez vous reconnecter.');
                
            } catch (Exception $e) {
                $this->db->getConnection()->rollBack();
                throw $e;
            }
            
        } catch (PDOException $e) {
            Logger::error('AuthController::changePassword - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la modification du mot de passe', 500);
        } catch (Exception $e) {
            Logger::error('AuthController::changePassword - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }
}
