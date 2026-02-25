<?php

class JWT {
    private $secret;
    private $algorithm;
    private $expiration;
    private $refreshExpiration;

    public function __construct() {
        try {
            $config = require __DIR__ . '/../config/config.php';
        } catch (Exception $e) {
            // Si config.php échoue, utiliser les valeurs depuis $_ENV directement
            $config = [
                'jwt' => [
                    'secret' => $_ENV['JWT_SECRET'] ?? '',
                    'algorithm' => 'HS256',
                    'expiration' => 900,
                    'refresh_expiration' => 604800
                ]
            ];
        }
        
        $jwtConfig = $config['jwt'] ?? [];
        $this->secret = $jwtConfig['secret'] ?? $_ENV['JWT_SECRET'] ?? '';
        $this->algorithm = $jwtConfig['algorithm'] ?? 'HS256';
        $this->expiration = $jwtConfig['expiration'] ?? 900; // 15 minutes par défaut (expiration courte)
        $this->refreshExpiration = $jwtConfig['refresh_expiration'] ?? 604800; // 7 jours par défaut (peut être étendu à 30 jours)
        
        // Vérifier que le secret n'est pas vide
        if (empty($this->secret)) {
            throw new Exception('JWT secret is required but not configured');
        }
    }

    /**
     * Encode un payload en JWT avec expiration courte
     */
    public function encode($payload) {
        $header = [
            'typ' => 'JWT',
            'alg' => $this->algorithm
        ];

        $payload['iat'] = time();
        $payload['exp'] = time() + $this->expiration;
        $payload['jti'] = bin2hex(random_bytes(16)); // JWT ID unique pour rotation

        $headerEncoded = $this->base64UrlEncode(json_encode($header));
        $payloadEncoded = $this->base64UrlEncode(json_encode($payload));
        $signature = $this->sign("$headerEncoded.$payloadEncoded");

        return "$headerEncoded.$payloadEncoded.$signature";
    }

    /**
     * Décode et vérifie un JWT (méthode statique pour compatibilité)
     */
    public static function decode($token) {
        try {
            $instance = new self();
            return $instance->decodeInstance($token);
        } catch (Exception $e) {
            // Si JWT_SECRET est manquant ou autre erreur de configuration
            Logger::error('JWT::decode - Failed to create JWT instance', [
                'error' => $e->getMessage()
            ]);
            // Remonter une erreur de configuration (pas une erreur d'auth)
            throw new Exception('JWT_CONFIG_ERROR: ' . $e->getMessage(), 0, $e);
        }
    }

    /**
     * Décode et vérifie un JWT (méthode d'instance)
     */
    public function decodeInstance($token) {
        $parts = explode('.', $token);
        if (count($parts) !== 3) {
            return null;
        }

        [$headerEncoded, $payloadEncoded, $signature] = $parts;

        // Vérifier la signature
        if ($this->sign("$headerEncoded.$payloadEncoded") !== $signature) {
            return null;
        }

        $payload = json_decode($this->base64UrlDecode($payloadEncoded), true);

        if (!$payload) {
            return null;
        }

        // Vérifier l'expiration
        if (isset($payload['exp']) && $payload['exp'] < time()) {
            return null;
        }

        // Vérifier que le token n'a pas été révoqué (blacklist)
        if ($this->isRevoked($payload['jti'] ?? null)) {
            return null;
        }

        return $payload;
    }

    /**
     * Vérifie si un token est révoqué
     * CRITIQUE : Gère l'absence de table jwt_blacklist de manière sécurisée
     */
    private function isRevoked($jti) {
        if (!$jti) {
            return false;
        }

        try {
            $db = Database::getInstance();
            
            // Vérifier d'abord si la table existe
            $tableExists = $db->fetchOne(
                "SELECT COUNT(*) as count 
                 FROM INFORMATION_SCHEMA.TABLES 
                 WHERE TABLE_SCHEMA = DATABASE() 
                 AND TABLE_NAME = 'jwt_blacklist'"
            );
            
            if (!isset($tableExists['count']) || $tableExists['count'] == 0) {
                // Table n'existe pas - logger et continuer (pas de blacklist)
                Logger::warning('JWT blacklist table does not exist - tokens cannot be revoked', [
                    'jti' => substr($jti, 0, 8) . '...'
                ]);
                return false;
            }
            
            $result = $db->fetchOne(
                "SELECT COUNT(*) as count FROM jwt_blacklist WHERE jti = ? AND expires_at > NOW()",
                [$jti]
            );
            return ($result['count'] ?? 0) > 0;
        } catch (PDOException $e) {
            // Erreur DB - logger et considérer comme non révoqué (fail-open pour disponibilité)
            Logger::error('JWT blacklist check failed', [
                'error' => $e->getMessage(),
                'jti' => substr($jti, 0, 8) . '...'
            ]);
            return false;
        } catch (Exception $e) {
            // Autre erreur - logger et continuer
            Logger::error('JWT blacklist check error', [
                'error' => $e->getMessage(),
                'jti' => substr($jti, 0, 8) . '...'
            ]);
            return false;
        }
    }

    /**
     * Révoque un token (ajoute à la blacklist)
     */
    public function revoke($token) {
        $payload = $this->decodeInstance($token);
        if (!$payload || !isset($payload['jti'])) {
            return false;
        }

        try {
            $db = Database::getInstance();
            $expiresAt = date('Y-m-d H:i:s', $payload['exp'] ?? time() + 3600);
            $db->query(
                "INSERT INTO jwt_blacklist (jti, expires_at, created_at) VALUES (?, ?, NOW()) 
                 ON DUPLICATE KEY UPDATE expires_at = ?",
                [$payload['jti'], $expiresAt, $expiresAt]
            );
            return true;
        } catch (Exception $e) {
            Logger::error('Failed to revoke JWT', ['error' => $e->getMessage()]);
            return false;
        }
    }

    private function sign($data) {
        return $this->base64UrlEncode(hash_hmac('sha256', $data, $this->secret, true));
    }

    private function base64UrlEncode($data) {
        return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
    }

    private function base64UrlDecode($data) {
        return base64_decode(strtr($data, '-_', '+/'));
    }
}

