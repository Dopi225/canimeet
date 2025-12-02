<?php
/**
 * Service de gestion des refresh tokens
 * Permet la rotation des tokens et la sécurité renforcée
 */

class RefreshTokenService {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Crée un refresh token pour un utilisateur
     */
    public function createRefreshToken($userId) {
        $token = bin2hex(random_bytes(64));
        $config = require __DIR__ . '/../config/config.php';
        $refreshExpiration = $config['jwt']['refresh_expiration'] ?? 604800; // 7 jours par défaut
        $expiresAt = date('Y-m-d H:i:s', time() + $refreshExpiration);
        
        // Supprimer les anciens refresh tokens de l'utilisateur (garder seulement le plus récent)
        $this->db->query(
            "DELETE FROM refresh_tokens WHERE user_id = ? OR expires_at < NOW()",
            [$userId]
        );
        
        // Créer le nouveau token
        $this->db->query(
            "INSERT INTO refresh_tokens (user_id, token, expires_at, created_at) VALUES (?, ?, ?, NOW())",
            [$userId, password_hash($token, PASSWORD_DEFAULT), $expiresAt]
        );
        
        return [
            'token' => $token,
            'expires_at' => $expiresAt
        ];
    }
    
    /**
     * Vérifie et utilise un refresh token (rotation)
     * Retourne un tableau avec user_id et new_refresh_token, ou null si invalide
     */
    public function verifyAndRotateRefreshToken($token) {
        if (empty($token)) {
            Logger::warning('RefreshTokenService::verifyAndRotateRefreshToken - Empty token');
            return null;
        }
        
        // Récupérer tous les tokens non expirés pour cet utilisateur
        $tokens = $this->db->fetchAll(
            "SELECT id, user_id, token, expires_at FROM refresh_tokens WHERE expires_at > NOW() ORDER BY created_at DESC"
        );
        
        foreach ($tokens as $storedToken) {
            if (password_verify($token, $storedToken['token'])) {
                $userId = $storedToken['user_id'];
                
                // Vérifier que l'utilisateur existe et est actif
                $user = $this->db->fetchOne(
                    "SELECT id FROM users WHERE id = ? AND is_active = 1",
                    [$userId]
                );
                
                if (!$user) {
                    Logger::warning('RefreshTokenService::verifyAndRotateRefreshToken - User not found or inactive', [
                        'user_id' => $userId
                    ]);
                    // Supprimer le token invalide
                    $this->db->query("DELETE FROM refresh_tokens WHERE id = ?", [$storedToken['id']]);
                    return null;
                }
                
                // Supprimer l'ancien token (rotation)
                $this->db->query("DELETE FROM refresh_tokens WHERE id = ?", [$storedToken['id']]);
                
                // Créer un nouveau token
                $newTokenData = $this->createRefreshToken($userId);
                
                Logger::info('RefreshTokenService::verifyAndRotateRefreshToken - Token rotated successfully', [
                    'user_id' => $userId
                ]);
                
                return [
                    'user_id' => $userId,
                    'new_refresh_token' => $newTokenData['token'],
                    'expires_at' => $newTokenData['expires_at']
                ];
            }
        }
        
        Logger::warning('RefreshTokenService::verifyAndRotateRefreshToken - Token not found or invalid');
        return null;
    }
    
    /**
     * Révoque tous les refresh tokens d'un utilisateur
     */
    public function revokeUserTokens($userId) {
        $this->db->query("DELETE FROM refresh_tokens WHERE user_id = ?", [$userId]);
    }
    
    /**
     * Nettoie les tokens expirés
     */
    public function cleanupExpiredTokens() {
        $this->db->query("DELETE FROM refresh_tokens WHERE expires_at < NOW()");
    }
}

