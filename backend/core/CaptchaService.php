<?php
/**
 * Service de gestion du captcha invisible
 * Utilise un système de scoring basé sur le comportement
 */

// Les dépendances seront chargées via l'autoloader ou index.php
// Ne pas require ici pour éviter les problèmes de chargement circulaire

class CaptchaService {
    private $db;
    private static $circuitBreakerEnabled = true;
    
    public function __construct() {
        try {
            $this->db = Database::getInstance();
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::__construct - Database connection failed', [
                    'error' => $e->getMessage()
                ]);
            }
            // En mode dégradé, on continue sans DB (fallback)
            $this->db = null;
        } catch (Error $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::__construct - Fatal error', [
                    'error' => $e->getMessage()
                ]);
            }
            // En mode dégradé, on continue sans DB (fallback)
            $this->db = null;
        }
    }
    
    /**
     * Génère un challenge captcha invisible
     */
    public function generateChallenge($userId = null, $ipAddress = null) {
        try {
            // Utiliser circuit breaker si disponible
            if (self::$circuitBreakerEnabled && class_exists('CircuitBreaker')) {
                try {
                    return CircuitBreaker::execute(
                        'captcha',
                        function() use ($userId, $ipAddress) {
                            return $this->doGenerateChallenge($userId, $ipAddress);
                        },
                        bin2hex(random_bytes(16)), // Fallback : challenge simple
                        ['failureThreshold' => 3, 'timeout' => 30]
                    );
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('CaptchaService::generateChallenge - CircuitBreaker error, using direct call', [
                            'error' => $e->getMessage()
                        ]);
                    }
                    // Continuer sans circuit breaker
                } catch (Error $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('CaptchaService::generateChallenge - CircuitBreaker fatal error, using direct call', [
                            'error' => $e->getMessage()
                        ]);
                    }
                    // Continuer sans circuit breaker
                }
            }
            
            return $this->doGenerateChallenge($userId, $ipAddress);
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::generateChallenge - Unexpected error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            // Retourner quand même un challenge pour ne pas bloquer l'application
            return bin2hex(random_bytes(16));
        } catch (Error $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::generateChallenge - Fatal error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            // Retourner quand même un challenge pour ne pas bloquer l'application
            return bin2hex(random_bytes(16));
        }
    }
    
    private function doGenerateChallenge($userId = null, $ipAddress = null) {
        $challenge = bin2hex(random_bytes(16));
        
        // Si DB disponible, stocker le challenge
        if ($this->db) {
            try {
                $expiresAt = time() + 300; // 5 minutes
                $this->db->query(
                    "INSERT INTO captcha_challenges (challenge, user_id, ip_address, expires_at, created_at) 
                     VALUES (?, ?, ?, FROM_UNIXTIME(?), NOW())",
                    [$challenge, $userId, $ipAddress, $expiresAt]
                );
            } catch (PDOException $e) {
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::generateChallenge - Database error (fallback mode)', [
                        'error' => $e->getMessage(),
                        'hint' => 'La table captcha_challenges n\'existe peut-être pas. Mode dégradé activé.'
                    ]);
                }
                // Ne pas propager l'erreur, continuer en mode dégradé sans DB
                // Le challenge sera quand même retourné mais ne sera pas vérifiable
            } catch (Exception $e) {
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::generateChallenge - Unexpected database error (fallback mode)', [
                        'error' => $e->getMessage()
                    ]);
                }
                // Continuer en mode dégradé
            }
        }
        
        return $challenge;
    }
    
    /**
     * Vérifie un challenge captcha
     */
    public function verifyChallenge($challenge, $userId = null, $ipAddress = null) {
        try {
            // Si DB non disponible, accepter le challenge (mode dégradé)
            if (!$this->db) {
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::verifyChallenge - Database unavailable, accepting challenge (degraded mode)');
                }
                return true;
            }
            
            // Vérifier que le challenge existe et n'est pas expiré
            $stored = $this->db->fetchOne(
                "SELECT id, user_id, ip_address FROM captcha_challenges 
                 WHERE challenge = ? AND expires_at > NOW()",
                [$challenge]
            );
            
            if (!$stored) {
                return false;
            }
            
            // Vérifier que l'IP correspond (sécurité supplémentaire)
            if ($ipAddress && $stored['ip_address'] !== $ipAddress) {
                return false;
            }
            
            // Supprimer le challenge utilisé
            $this->db->query("DELETE FROM captcha_challenges WHERE id = ?", [$stored['id']]);
            
            return true;
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::verifyChallenge - Error', [
                    'error' => $e->getMessage()
                ]);
            }
            // En cas d'erreur, refuser le challenge par sécurité
            return false;
        }
    }
    
    /**
     * Calcule un score de risque pour une action
     * Retourne true si l'action nécessite un captcha
     */
    public function requiresCaptcha($userId, $ipAddress, $action) {
        try {
            // Si DB non disponible, mode dégradé : pas de captcha requis
            if (!$this->db) {
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::requiresCaptcha - Database unavailable, skipping captcha (degraded mode)');
                }
                return false;
            }
            
            // Si l'utilisateur est authentifié et a un bon score de confiance
            if ($userId) {
                try {
                    $user = $this->db->fetchOne(
                        "SELECT trust_score FROM users WHERE id = ?",
                        [$userId]
                    );
                    
                    if ($user && ($user['trust_score'] ?? 50) > 70) {
                        return false; // Utilisateur fiable, pas besoin de captcha
                    }
                } catch (PDOException $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('CaptchaService::requiresCaptcha - Error checking user trust score', [
                            'error' => $e->getMessage()
                        ]);
                    }
                    // Continuer avec les autres vérifications
                }
            }
            
            // Vérifier les tentatives récentes depuis cette IP
            try {
                $recentAttempts = $this->db->fetchOne(
                    "SELECT COUNT(*) as count FROM behavior_logs 
                     WHERE ip_address = ? AND action = ? AND created_at > DATE_SUB(NOW(), INTERVAL 1 HOUR)",
                    [$ipAddress, $action]
                );
                
                if (($recentAttempts['count'] ?? 0) > 10) {
                    return true; // Trop de tentatives, captcha requis
                }
            } catch (PDOException $e) {
                // Si la table behavior_logs n'existe pas, ignorer
                Logger::warning('CaptchaService::requiresCaptcha - behavior_logs table not found', [
                    'error' => $e->getMessage()
                ]);
            }
            
            // Vérifier si l'IP est suspecte
            try {
                // Vérifier si la classe existe avant de l'instancier
                if (class_exists('BehaviorDetectionService')) {
                    $behaviorService = new BehaviorDetectionService();
                    if ($behaviorService->detectSuspiciousIp($ipAddress)) {
                        return true;
                    }
                }
            } catch (Exception $e) {
                // Si BehaviorDetectionService échoue, ignorer
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::requiresCaptcha - BehaviorDetectionService error', [
                        'error' => $e->getMessage()
                    ]);
                }
            } catch (Error $e) {
                // Si la classe n'existe pas, ignorer
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaService::requiresCaptcha - BehaviorDetectionService class not found', [
                        'error' => $e->getMessage()
                    ]);
                }
            }
            
            return false;
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaService::requiresCaptcha - Unexpected error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            // En cas d'erreur, ne pas bloquer - retourner false (pas de captcha requis)
            return false;
        }
    }
    
    /**
     * Nettoie les challenges expirés
     */
    public function cleanupExpiredChallenges() {
        try {
            if (!$this->db) {
                return; // DB non disponible
            }
            $this->db->query("DELETE FROM captcha_challenges WHERE expires_at < NOW()");
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::warning('CaptchaService::cleanupExpiredChallenges - Error', [
                    'error' => $e->getMessage()
                ]);
            }
        }
    }
}

