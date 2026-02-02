<?php
// Configuration de l'application
// ⚠️ SÉCURITÉ : En production, TOUS les secrets doivent être dans $_ENV
// Ne JAMAIS mettre de valeurs par défaut sensibles en production

// Charger le fichier .env si disponible
require_once __DIR__ . '/load_env.php';

// 🔥 SÉCURITÉ PROD : Détecter l'environnement de manière sécurisée
// Vérifier HTTP_HOST pour éviter qu'un APP_ENV=development en .env.dev soit utilisé en prod
$httpHost = $_SERVER['HTTP_HOST'] ?? '';
$isLocalByHost = (
    $httpHost === 'localhost' ||
    strpos($httpHost, '127.0.0.1') !== false ||
    strpos($httpHost, 'localhost:') !== false ||
    strpos($httpHost, 'localhost') === 0
);

// Si HTTP_HOST indique production, forcer production même si APP_ENV dit autre chose
if (!$isLocalByHost) {
    $isProduction = true; // Forcer production si pas localhost
} else {
    // En local, respecter APP_ENV
    $isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';
}

/**
 * ============================================================
 * Feature flag GLOBAL (expérience locale)
 * ============================================================
 * NOTE PRODUIT (non-UI):
 * - On conserve le flag historique PHASE_1 (utilisé partout dans le backend)
 * - On ajoute un alias "LOCAL_EXPERIENCE" pour activer la même orchestration
 *   sans dépendre du libellé historique.
 *
 * Activation (au choix):
 * - LOCAL_EXPERIENCE=true
 * - PHASE_1=true (fallback rétro-compatible)
 *
 * Valeur par défaut: false (sécurité).
 */
if (!defined('PHASE_1')) {
    $localExperience = $_ENV['LOCAL_EXPERIENCE'] ?? getenv('LOCAL_EXPERIENCE') ?? null;
    $phase1 = $_ENV['PHASE_1'] ?? getenv('PHASE_1') ?? 'false';
    // filter_var gère "true", "false", "1", "0", etc.
    define('PHASE_1', filter_var($localExperience !== null ? $localExperience : $phase1, FILTER_VALIDATE_BOOLEAN));
}

// Fonction helper pour récupérer une variable d'environnement requise
// ⚠️ SÉCURITÉ CRITIQUE : En production, les valeurs par défaut ne sont JAMAIS utilisées pour les secrets
// Protection contre la redéclaration si config.php est chargé plusieurs fois
if (!function_exists('getRequiredEnv')) {
function getRequiredEnv($key, $default = null, $isSecret = false) {
    $isProduction = ($_ENV['APP_ENV'] ?? 'development') === 'production';
    
    // Toujours vérifier $_ENV d'abord
    $value = $_ENV[$key] ?? getenv($key);
    
    // Si la valeur existe et n'est pas vide, la retourner
    if (!empty($value)) {
        // Si c'est un secret, valider sa complexité
        if ($isSecret && !validateSecret($value, $key)) {
            throw new Exception("Secret '{$key}' ne respecte pas les critères de sécurité requis");
        }
        return $value;
    }
    
    // CRITIQUE : En production, pour les secrets, TOUJOURS lancer une exception
    if ($isProduction && $isSecret) {
        if (function_exists('error_log')) {
            error_log("CRITIQUE: Secret '{$key}' manquant en production - Application ne peut pas démarrer");
        }
        throw new Exception("Secret '{$key}' requis mais non défini en production. Configurez la variable d'environnement.");
    }
    
    // En production pour non-secrets, logger mais permettre le fallback
    if ($isProduction && $default !== null) {
        if (function_exists('error_log')) {
            error_log("Variable d'environnement '{$key}' manquante, utilisation de la valeur par défaut");
        }
        return $default;
    }
    
    // En développement, utiliser la valeur par défaut si disponible
    return $default;
}

// Fonction de validation des secrets
if (!function_exists('validateSecret')) {
function validateSecret($secret, $key) {
    if (empty($secret) || !is_string($secret)) {
        return false;
    }
    
    // Validation selon le type de secret
    if (strpos($key, 'JWT_SECRET') !== false || strpos($key, 'SECRET') !== false) {
        // JWT secret doit faire au moins 32 caractères
        if (strlen($secret) < 32) {
            if (function_exists('error_log')) {
                error_log("Secret '{$key}' trop court: minimum 32 caractères requis");
            }
            return false;
        }
    }
    
    if (strpos($key, 'ENCRYPTION_KEY') !== false) {
        // Clé de chiffrement doit faire exactement 32 bytes (64 caractères en hex) ou 32 caractères
        // En développement, on accepte aussi Base64 (44 caractères) qui sera converti
        $isHex = ctype_xdigit($secret) && strlen($secret) === 64;
        $isBinary = strlen($secret) === 32;
        $isBase64 = strlen($secret) === 44 && base64_decode($secret, true) !== false;
        
        // En développement, on est plus permissif (la clé sera hashée si nécessaire)
        $isDevelopment = ($_ENV['APP_ENV'] ?? 'development') === 'development';
        
        if (!$isHex && !$isBinary && !$isBase64) {
            // En développement, accepter n'importe quelle longueur (sera hashée)
            if ($isDevelopment && strlen($secret) >= 16) {
                return true;
            }
            
            if (function_exists('error_log')) {
                error_log("Clé de chiffrement '{$key}' invalide: doit être 32 bytes (64 hex), 32 caractères, ou 44 caractères (Base64). En dev: minimum 16 caractères");
            }
            return false;
        }
    }
    
    if (strpos($key, 'PASS') !== false || strpos($key, 'PASSWORD') !== false) {
        // Mot de passe doit faire au moins 12 caractères
        if (strlen($secret) < 12) {
            if (function_exists('error_log')) {
                error_log("Mot de passe '{$key}' trop court: minimum 12 caractères requis");
            }
            return false;
        }
    }
    
    return true;
}
} // Fin validateSecret
} // Fin de la protection function_exists

return [
    // Feature flags / rollout
    'phase_1' => [
        'enabled' => PHASE_1,
        // Rayon "local" utilisé par l'algorithme de feed Phase 1 (km)
        // NOTE: 15 km recommandé pour éviter l'effet "app vide" au lancement local.
        'local_radius_km' => (int)($_ENV['PHASE_1_LOCAL_RADIUS_KM'] ?? 15),
        // Nombre max de profils servis par requête/“session” Phase 1
        'max_profiles_per_session' => (int)($_ENV['PHASE_1_MAX_PROFILES_PER_SESSION'] ?? 10),
        // Couches de feed Phase 1
        'local_min' => (int)($_ENV['PHASE_1_LOCAL_MIN'] ?? 2),
        'local_max' => (int)($_ENV['PHASE_1_LOCAL_MAX'] ?? 4),
        // Distance max temporaire Phase 1 (km)
        'max_distance_km' => (int)($_ENV['PHASE_1_MAX_DISTANCE_KM'] ?? 200),
    ],
    'database' => [
        'host' => getRequiredEnv('DB_HOST', 'localhost'),
        'port' => getRequiredEnv('DB_PORT', '3306'),
        'dbname' => getRequiredEnv('DB_NAME', $isProduction ? null : 'u403742144_mattingmatch'),
        'username' => getRequiredEnv('DB_USER', $isProduction ? null : 'u403742144_dev'),
        // CRITIQUE : Pas de valeur par défaut pour le mot de passe en production
        'password' => getRequiredEnv('DB_PASS', $isProduction ? null : null, true),
        'charset' => 'utf8mb4'
    ],
    'jwt' => [
        // CRITIQUE : Pas de valeur par défaut pour le secret JWT en production
        'secret' => getRequiredEnv('JWT_SECRET', $isProduction ? null : null, true),
        'algorithm' => 'HS256',
        'expiration' => 900, // 15 minutes (expiration courte pour sécurité)
        'refresh_expiration' => 604800 // 7 jours pour refresh token (peut être étendu à 30 jours si nécessaire)
    ],
    'encryption' => [
        // ⚠️ IMPORTANT : La clé doit être FIXE et identique entre toutes les requêtes
        // Si la clé change, les messages existants ne pourront plus être déchiffrés
        // Générer une clé avec : openssl rand -hex 32
        // CRITIQUE : Pas de valeur par défaut pour la clé de chiffrement en production
        'key' => getRequiredEnv('ENCRYPTION_KEY', $isProduction ? null : null, true)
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
        'max_size' => 15728640, // 15MB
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
            '/users/profile-picture' => ['max_requests' => 10, 'window' => 3600, 'burst' => 2], // 10 uploads photo profil/heure
            '/pets/*/images' => ['max_requests' => 20, 'window' => 3600, 'burst' => 5], // 20 uploads photos animaux/heure
            '/conversations/*/messages' => ['max_requests' => 30, 'window' => 3600, 'burst' => 5], // 30 messages avec images/heure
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
        'enabled' => true,
        'debug' => $_ENV['CACHE_DEBUG'] ?? false // Logs de cache (HIT/MISS)
    ],
    'email' => [
        'from_email' => $_ENV['EMAIL_FROM'] ?? 'noreply@canimeet.com',
        'from_name' => $_ENV['EMAIL_FROM_NAME'] ?? 'CaniMeet',
        'smtp' => [
            'enabled' => $_ENV['SMTP_ENABLED'] ?? true,
            'host' => $_ENV['SMTP_HOST'] ?? null,
            'port' => $_ENV['SMTP_PORT'] ?? 587,
            'username' => $_ENV['SMTP_USER'] ?? null,
            'password' => $_ENV['SMTP_PASS'] ?? null,
            'encryption' => $_ENV['SMTP_ENCRYPTION'] ?? 'tls'
        ]
    ],
    'frontend_url' => $_ENV['FRONTEND_URL'] ?? 'https://canimeet.com',
    'environment' => $_ENV['APP_ENV'] ?? 'production'
];

