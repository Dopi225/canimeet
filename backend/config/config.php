<?php
// Configuration de l'application
// ⚠️ SÉCURITÉ : En production, TOUS les secrets doivent être dans $_ENV
// Ne JAMAIS mettre de valeurs par défaut sensibles en production

// Charger le fichier .env si disponible
require_once __DIR__ . '/load_env.php';

$isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';

// Fonction helper pour récupérer une variable d'environnement requise
// ⚠️ SÉCURITÉ : En production, les valeurs par défaut ne sont JAMAIS utilisées pour les secrets
// Protection contre la redéclaration si config.php est chargé plusieurs fois
if (!function_exists('getRequiredEnv')) {
function getRequiredEnv($key, $default = null) {
    $isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';
    
    // Toujours vérifier $_ENV d'abord
    $value = $_ENV[$key] ?? getenv($key);
    
    // Si la valeur existe et n'est pas vide, la retourner
    if (!empty($value)) {
        return $value;
    }
    
    // En production, ne JAMAIS utiliser de valeur par défaut pour les secrets
    if ($isProduction && $default !== null) {
        // En mode debug (si on est dans debug_env.php), ne pas lancer d'exception
        // mais retourner une valeur par défaut pour permettre le diagnostic
        if (defined('DEBUG_MODE') && DEBUG_MODE) {
            return $default;
        }
        // En production, logger l'erreur mais utiliser la valeur par défaut pour éviter les crashes
        // Cela permet à l'application de démarrer même si certaines variables manquent
        // L'erreur sera loggée et l'application pourra gérer l'erreur de manière plus gracieuse
        if (function_exists('error_log')) {
            error_log("Variable d'environnement requise manquante: {$key}");
        }
        // Retourner la valeur par défaut au lieu de null pour éviter les erreurs
        return $default;
    }
    
    // En développement, utiliser la valeur par défaut si disponible
    return $default;
}
} // Fin de la protection function_exists

return [
    'database' => [
        'host' => getRequiredEnv('DB_HOST', 'localhost'),
        'port' => getRequiredEnv('DB_PORT', '3306'),
        'dbname' => getRequiredEnv('DB_NAME', $isProduction ? null : 'u403742144_mattingmatch'),
        'username' => getRequiredEnv('DB_USER', $isProduction ? null : 'u403742144_dev'),
        'password' => getRequiredEnv('DB_PASS', $isProduction ? null : '@Maxence2025'),
        'charset' => 'utf8mb4'
    ],
    'jwt' => [
        'secret' => getRequiredEnv('JWT_SECRET', $isProduction ? null : 'DRLOPgUbbrungPdzNH5mgyQ172ltp0Tgx8OiKbq5bKg='),
        'algorithm' => 'HS256',
        'expiration' => 900, // 15 minutes (expiration courte pour sécurité)
        'refresh_expiration' => 604800 // 7 jours pour refresh token (peut être étendu à 30 jours si nécessaire)
    ],
    'encryption' => [
        // ⚠️ IMPORTANT : La clé doit être FIXE et identique entre toutes les requêtes
        // Si la clé change, les messages existants ne pourront plus être déchiffrés
        // Générer une clé avec : openssl rand -hex 32
        'key' => getRequiredEnv('ENCRYPTION_KEY', $isProduction ? null : 'CHANGEZ_CETTE_CLE_EN_PRODUCTION_GENEREZ_AVEC_OPENSSL_RAND_HEX_32')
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
        'max_size' => 5242880, // 5MB
        'allowed_types' => ['image/jpeg', 'image/png', 'image/gif', 'image/webp']
    ],
    'rate_limit' => [
        'enabled' => true,
        // Limites pour utilisateurs authentifiés (plus élevées)
        'authenticated' => [
            'max_requests' => 2000, // 2000 requêtes par heure (augmenté pour fluidité)
            'window' => 3600, // 1 heure
            'burst' => 100 // Permet jusqu'à 100 requêtes en rafale (sur 1 minute)
        ],
        // Limites pour utilisateurs non authentifiés (plus strictes)
        'unauthenticated' => [
            'max_requests' => 100, // 100 requêtes par heure (réduit pour sécurité)
            'window' => 3600, // 1 heure
            'burst' => 10 // Permet jusqu'à 10 requêtes en rafale (sur 1 minute)
        ],
        // Limites spécifiques par route (optimisées pour 1000+ utilisateurs et utilisation intensive)
        'route_limits' => [
            '/auth/login' => ['max_requests' => 5, 'window' => 900, 'burst' => 3], // 5 tentatives / 15 min
            '/auth/register' => ['max_requests' => 3, 'window' => 3600, 'burst' => 2], // 3 inscriptions / heure
            '/auth/refresh' => ['max_requests' => 60, 'window' => 3600, 'burst' => 10], // 60 refresh/heure (augmenté pour éviter les problèmes de rate limiting)
            '/conversations' => ['max_requests' => 1200, 'window' => 3600, 'burst' => 60], // 1200 requêtes/heure (augmenté pour fluidité)
            '/messages' => ['max_requests' => 1800, 'window' => 3600, 'burst' => 100], // 1800 requêtes/heure (augmenté pour fluidité)
            '/notifications' => ['max_requests' => 1200, 'window' => 3600, 'burst' => 60], // 1200 requêtes/heure (augmenté pour fluidité)
            '/notifications/unread-count' => ['max_requests' => 1800, 'window' => 3600, 'burst' => 100], // 1800 requêtes/heure (augmenté pour fluidité)
            '/likes' => ['max_requests' => 1000, 'window' => 3600, 'burst' => 100], // 1000 likes/heure (augmenté pour swiper intensivement)
            '/matches/potential' => ['max_requests' => 600, 'window' => 3600, 'burst' => 50], // 600 requêtes/heure (augmenté pour fluidité)
            '/matches' => ['max_requests' => 400, 'window' => 3600, 'burst' => 40], // 400 requêtes/heure (augmenté pour fluidité)
            '/pets' => ['max_requests' => 200, 'window' => 3600, 'burst' => 30], // 200 requêtes/heure (augmenté pour fluidité)
            '/location' => ['max_requests' => 100, 'window' => 3600, 'burst' => 20], // 100 requêtes/heure (augmenté pour fluidité)
            '/activities' => ['max_requests' => 200, 'window' => 3600, 'burst' => 30], // 200 activités/heure (augmenté pour fluidité)
        ],
        // Routes exclues du rate limiting (fichiers statiques, temps réel, etc.)
        'excluded_paths' => [
            '/uploads/',
            '/realtime/events', // SSE ne doit pas être limité
        ]
    ],
    'cache' => [
        'path' => __DIR__ . '/../cache',
        'default_ttl' => 3600, // 1 heure par défaut
        'enabled' => true
    ],
    'email' => [
        'from_email' => $_ENV['EMAIL_FROM'] ?? 'noreply@canimeet.com',
        'from_name' => $_ENV['EMAIL_FROM_NAME'] ?? 'CaniMeet'
    ],
    'frontend_url' => $_ENV['FRONTEND_URL'] ?? 'https://canimeet.com',
    'environment' => $_ENV['APP_ENV'] ?? 'production'
];

