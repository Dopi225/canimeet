<?php
/**
 * Chargeur de configuration sécurisé
 * Évite les erreurs fatales si le .env est manquant ou mal configuré
 */

class ConfigLoader {
    private static $config = null;
    private static $loaded = false;
    
    /**
     * Charge la configuration de manière sécurisée
     * Retourne toujours une configuration valide, même si le .env est manquant
     * 
     * @return array Configuration
     */
    public static function load() {
        if (self::$loaded && self::$config !== null) {
            return self::$config;
        }
        
        try {
            // Utiliser require_once pour éviter les doubles chargements
            self::$config = require_once __DIR__ . '/../config/config.php';
            self::$loaded = true;
            return self::$config;
        } catch (Exception $e) {
            // Si le chargement échoue, utiliser une config minimale
            if (function_exists('error_log')) {
                error_log("ConfigLoader::load - Failed to load config: " . $e->getMessage());
            }
            
            // Config minimale pour éviter les erreurs fatales
            // CRITIQUE : En production, ne JAMAIS utiliser de valeurs par défaut pour les secrets
            $isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';
            
            // CRITIQUE : Valider les secrets requis en production
            if ($isProduction) {
                if (empty($_ENV['DB_PASS'])) {
                    throw new Exception('DB_PASS requis en production. Configurez la variable d\'environnement.');
                }
                if (empty($_ENV['JWT_SECRET'])) {
                    throw new Exception('JWT_SECRET requis en production. Configurez la variable d\'environnement.');
                }
                if (empty($_ENV['ENCRYPTION_KEY'])) {
                    throw new Exception('ENCRYPTION_KEY requis en production. Configurez la variable d\'environnement.');
                }
            }
            
            self::$config = [
                'database' => [
                    'host' => $_ENV['DB_HOST'] ?? 'localhost',
                    'dbname' => $_ENV['DB_NAME'] ?? ($isProduction ? null : 'u403742144_mattingmatch'),
                    'username' => $_ENV['DB_USER'] ?? ($isProduction ? null : 'u403742144_dev'),
                    // CRITIQUE : Pas de valeur par défaut pour le mot de passe
                    'password' => $_ENV['DB_PASS'] ?? null,
                    'charset' => 'utf8mb4'
                ],
                'jwt' => [
                    // CRITIQUE : Pas de valeur par défaut pour le secret JWT
                    'secret' => $_ENV['JWT_SECRET'] ?? null,
                    'algorithm' => 'HS256',
                    'expiration' => 900,
                    'refresh_expiration' => 604800
                ],
                'encryption' => [
                    // CRITIQUE : Pas de valeur par défaut pour la clé de chiffrement
                    'key' => $_ENV['ENCRYPTION_KEY'] ?? null
                ],
                'cors' => [
                    'allowed_origins' => !empty($_ENV['CORS_ORIGINS']) 
                        ? explode(',', $_ENV['CORS_ORIGINS']) 
                        : ['https://mattingmatch.simacogroup.com'],
                    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
                    'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With', 'X-CSRF-Token'],
                    'credentials' => true
                ],
                'upload' => [
                    'path' => __DIR__ . '/../public/uploads/',
                    'max_size' => 15728640,
                    'allowed_types' => ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
                ],
                'rate_limit' => [
                    'enabled' => true,
                    'authenticated' => ['max_requests' => 2000, 'window' => 3600, 'burst' => 100],
                    'unauthenticated' => ['max_requests' => 100, 'window' => 3600, 'burst' => 10],
                    'route_limits' => [],
                    'excluded_paths' => ['/uploads/', '/realtime/events']
                ],
                'cache' => [
                    'path' => __DIR__ . '/../cache',
                    'default_ttl' => 3600,
                    'enabled' => true
                ],
                'email' => [
                    'from_email' => $_ENV['EMAIL_FROM'] ?? 'noreply@canimeet.com',
                    'from_name' => $_ENV['EMAIL_FROM_NAME'] ?? 'CaniMeet'
                ],
                'frontend_url' => $_ENV['FRONTEND_URL'] ?? 'https://canimeet.com',
                'environment' => $_ENV['APP_ENV'] ?? 'production'
            ];
            
            self::$loaded = true;
            return self::$config;
        }
    }
    
    /**
     * Réinitialise le cache (pour tests)
     */
    public static function reset() {
        self::$config = null;
        self::$loaded = false;
    }
}

