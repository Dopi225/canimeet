<?php
/**
 * Service de gestion des sessions d'appareils (single device login)
 * Gère la création, vérification et invalidation des sessions d'appareils
 */

class DeviceSessionService {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Génère un device_id unique basé sur user_agent + salt
     */
    private function generateDeviceId($userAgent) {
        $salt = bin2hex(random_bytes(16));
        $hash = hash('sha256', $userAgent . $salt);
        return substr($hash, 0, 64); // 64 caractères
    }
    
    /**
     * Crée une nouvelle session d'appareil pour un utilisateur
     * INVALIDE toutes les autres sessions de cet utilisateur (single device login)
     * 
     * @param int $userId
     * @param string $refreshToken Le refresh token en clair (sera hashé)
     * @param string $ipAddress
     * @param string $userAgent
     * @return array ['device_id', 'expires_at']
     */
    public function createDeviceSession($userId, $refreshToken, $ipAddress, $userAgent) {
        try {
            // INVALIDER toutes les sessions existantes de cet utilisateur (single device login)
            $this->invalidateUserSessions($userId);
            
            // Générer device_id unique
            $deviceId = $this->generateDeviceId($userAgent);
            
            // Hasher le refresh token
            $refreshTokenHash = password_hash($refreshToken, PASSWORD_DEFAULT);
            
            // Calculer l'expiration (7 jours par défaut, peut être étendu à 30 jours)
            $config = require __DIR__ . '/../config/config.php';
            $refreshExpiration = $config['jwt']['refresh_expiration'] ?? 604800; // 7 jours
            $expiresAt = date('Y-m-d H:i:s', time() + $refreshExpiration);
            
            // Créer la nouvelle session
            $this->db->query(
                "INSERT INTO device_sessions (user_id, device_id, refresh_token_hash, ip_address, user_agent, expires_at, created_at, last_used_at) 
                 VALUES (?, ?, ?, ?, ?, ?, NOW(), NOW())",
                [$userId, $deviceId, $refreshTokenHash, $ipAddress, $userAgent, $expiresAt]
            );
            
            Logger::info('DeviceSessionService::createDeviceSession - New device session created', [
                'user_id' => $userId,
                'device_id' => $deviceId
            ]);
            
            return [
                'device_id' => $deviceId,
                'expires_at' => $expiresAt
            ];
        } catch (PDOException $e) {
            // Si la table n'existe pas encore, logger l'erreur et continuer sans device session
            // Cela permet au système de fonctionner même si la migration n'a pas été exécutée
            Logger::error('DeviceSessionService::createDeviceSession - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId,
                'hint' => 'La table device_sessions n\'existe peut-être pas. Exécutez database/add_device_sessions.sql'
            ]);
            
            // Retourner quand même une structure valide pour éviter de casser le login
            $config = require __DIR__ . '/../config/config.php';
            $refreshExpiration = $config['jwt']['refresh_expiration'] ?? 604800;
            return [
                'device_id' => 'fallback',
                'expires_at' => date('Y-m-d H:i:s', time() + $refreshExpiration)
            ];
        }
    }
    
    /**
     * Vérifie si un refresh token correspond à une session valide
     * Met à jour last_used_at si valide
     * 
     * @param string $refreshToken Le refresh token en clair
     * @param string $ipAddress
     * @param string $userAgent
     * @return array|null ['user_id', 'device_id', 'expires_at'] ou null si invalide
     */
    public function verifyDeviceSession($refreshToken, $ipAddress, $userAgent) {
        if (empty($refreshToken)) {
            Logger::warning('DeviceSessionService::verifyDeviceSession - Empty refresh token');
            return null;
        }
        
        try {
            // Récupérer toutes les sessions non expirées
            $sessions = $this->db->fetchAll(
                "SELECT id, user_id, device_id, refresh_token_hash, expires_at 
                 FROM device_sessions 
                 WHERE expires_at > NOW() 
                 ORDER BY last_used_at DESC"
            );
            
            foreach ($sessions as $session) {
                // Vérifier si le refresh token correspond
                if (password_verify($refreshToken, $session['refresh_token_hash'])) {
                    // Vérifier que l'utilisateur existe et est actif
                    $user = $this->db->fetchOne(
                        "SELECT id FROM users WHERE id = ? AND is_active = 1",
                        [$session['user_id']]
                    );
                    
                    if (!$user) {
                        Logger::warning('DeviceSessionService::verifyDeviceSession - User not found or inactive', [
                            'user_id' => $session['user_id']
                        ]);
                        // Supprimer la session invalide
                        $this->db->query("DELETE FROM device_sessions WHERE id = ?", [$session['id']]);
                        return null;
                    }
                    
                    // Mettre à jour last_used_at
                    $this->db->query(
                        "UPDATE device_sessions SET last_used_at = NOW() WHERE id = ?",
                        [$session['id']]
                    );
                    
                    Logger::info('DeviceSessionService::verifyDeviceSession - Session verified', [
                        'user_id' => $session['user_id'],
                        'device_id' => $session['device_id']
                    ]);
                    
                    return [
                        'user_id' => $session['user_id'],
                        'device_id' => $session['device_id'],
                        'expires_at' => $session['expires_at']
                    ];
                }
            }
            
            Logger::warning('DeviceSessionService::verifyDeviceSession - No matching session found');
            return null;
        } catch (PDOException $e) {
            // Si la table n'existe pas, logger et retourner null
            Logger::error('DeviceSessionService::verifyDeviceSession - Database error', [
                'error' => $e->getMessage(),
                'hint' => 'La table device_sessions n\'existe peut-être pas. Exécutez database/add_device_sessions.sql'
            ]);
            return null;
        }
    }
    
    /**
     * Met à jour le refresh token d'une session (rotation)
     * 
     * @param string $oldRefreshToken
     * @param string $newRefreshToken
     * @return array|null ['user_id', 'device_id', 'expires_at'] ou null si invalide
     */
    public function rotateRefreshToken($oldRefreshToken, $newRefreshToken) {
        if (empty($oldRefreshToken) || empty($newRefreshToken)) {
            return null;
        }
        
        // Trouver la session avec l'ancien token
        $sessions = $this->db->fetchAll(
            "SELECT id, user_id, device_id, refresh_token_hash, expires_at 
             FROM device_sessions 
             WHERE expires_at > NOW() 
             ORDER BY last_used_at DESC"
        );
        
        foreach ($sessions as $session) {
            if (password_verify($oldRefreshToken, $session['refresh_token_hash'])) {
                // Hasher le nouveau token
                $newRefreshTokenHash = password_hash($newRefreshToken, PASSWORD_DEFAULT);
                
                // Mettre à jour la session
                $this->db->query(
                    "UPDATE device_sessions 
                     SET refresh_token_hash = ?, last_used_at = NOW() 
                     WHERE id = ?",
                    [$newRefreshTokenHash, $session['id']]
                );
                
                Logger::info('DeviceSessionService::rotateRefreshToken - Token rotated', [
                    'user_id' => $session['user_id'],
                    'device_id' => $session['device_id']
                ]);
                
                return [
                    'user_id' => $session['user_id'],
                    'device_id' => $session['device_id'],
                    'expires_at' => $session['expires_at']
                ];
            }
        }
        
        Logger::warning('DeviceSessionService::rotateRefreshToken - No matching session found');
        return null;
    }
    
    /**
     * Invalide toutes les sessions d'un utilisateur (single device login)
     * 
     * @param int $userId
     * @return int Nombre de sessions invalidées
     */
    public function invalidateUserSessions($userId) {
        // Compter d'abord les sessions à supprimer
        $countResult = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM device_sessions WHERE user_id = ?",
            [$userId]
        );
        $count = $countResult['count'] ?? 0;
        
        // Supprimer les sessions
        $this->db->query(
            "DELETE FROM device_sessions WHERE user_id = ?",
            [$userId]
        );
        
        if ($count > 0) {
            Logger::info('DeviceSessionService::invalidateUserSessions - Sessions invalidated', [
                'user_id' => $userId,
                'count' => $count
            ]);
        }
        
        return $count;
    }
    
    /**
     * Invalide une session spécifique par device_id
     * 
     * @param int $userId
     * @param string $deviceId
     * @return bool
     */
    public function invalidateDeviceSession($userId, $deviceId) {
        $result = $this->db->query(
            "DELETE FROM device_sessions WHERE user_id = ? AND device_id = ?",
            [$userId, $deviceId]
        );
        
        if ($result) {
            Logger::info('DeviceSessionService::invalidateDeviceSession - Session invalidated', [
                'user_id' => $userId,
                'device_id' => $deviceId
            ]);
            return true;
        }
        
        return false;
    }
    
    /**
     * Vérifie si une session existe et est valide pour un utilisateur
     * 
     * @param int $userId
     * @param string $deviceId
     * @return bool
     */
    public function isSessionValid($userId, $deviceId) {
        $session = $this->db->fetchOne(
            "SELECT id FROM device_sessions 
             WHERE user_id = ? AND device_id = ? AND expires_at > NOW()",
            [$userId, $deviceId]
        );
        
        return !empty($session);
    }
    
    /**
     * Nettoie les sessions expirées
     * 
     * @return int Nombre de sessions supprimées
     */
    public function cleanupExpiredSessions() {
        // Compter d'abord les sessions à supprimer
        $countResult = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM device_sessions WHERE expires_at < NOW()"
        );
        $count = $countResult['count'] ?? 0;
        
        // Supprimer les sessions
        $this->db->query("DELETE FROM device_sessions WHERE expires_at < NOW()");
        
        if ($count > 0) {
            Logger::info('DeviceSessionService::cleanupExpiredSessions - Expired sessions cleaned', [
                'count' => $count
            ]);
        }
        
        return $count;
    }
}

