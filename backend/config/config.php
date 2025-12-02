<?php
// Configuration de l'application
return [
    'database' => [
        'host' => $_ENV['DB_HOST'] ?? 'localhost',
        'dbname' => $_ENV['DB_NAME'] ?? 'u403742144_mattingmatch',
        'username' => $_ENV['DB_USER'] ?? 'u403742144_dev',
        'password' => $_ENV['DB_PASS'] ?? '@Maxence2025',
        'charset' => 'utf8mb4'
    ],
    'jwt' => [
        'secret' => $_ENV['JWT_SECRET'] ?? 'DRLOPgUbbrungPdzNH5mgyQ172ltp0Tgx8OiKbq5bKg=',
        'algorithm' => 'HS256',
        'expiration' => 900, // 15 minutes (expiration courte pour sécurité)
        'refresh_expiration' => 604800 // 7 jours pour refresh token (peut être étendu à 30 jours si nécessaire)
    ],
    'encryption' => [
        // ⚠️ IMPORTANT : La clé doit être FIXE et identique entre toutes les requêtes
        // Si la clé change, les messages existants ne pourront plus être déchiffrés
        // Générer une clé avec : openssl rand -hex 32
        'key' => $_ENV['ENCRYPTION_KEY'] ?? 'CHANGEZ_CETTE_CLE_EN_PRODUCTION_GENEREZ_AVEC_OPENSSL_RAND_HEX_32'
    ],
    'cors' => [
        'allowed_origins' => ['https://mattingmatch.simacogroup.com'],
        'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With']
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
            'max_requests' => 1000, // 1000 requêtes par heure (réduit pour sécurité)
            'window' => 3600, // 1 heure
            'burst' => 50 // Permet jusqu'à 50 requêtes en rafale (sur 1 minute)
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
            '/conversations' => ['max_requests' => 600, 'window' => 3600, 'burst' => 30], // 600 requêtes/heure (polling toutes les 6s)
            '/messages' => ['max_requests' => 1200, 'window' => 3600, 'burst' => 50], // 1200 requêtes/heure (polling toutes les 3s)
            '/notifications' => ['max_requests' => 600, 'window' => 3600, 'burst' => 30], // 600 requêtes/heure (polling toutes les 6s)
            '/notifications/unread-count' => ['max_requests' => 1200, 'window' => 3600, 'burst' => 50], // 1200 requêtes/heure (polling toutes les 3s)
            '/likes' => ['max_requests' => 500, 'window' => 3600, 'burst' => 50], // 500 likes/heure (pour swiper intensivement)
            '/matches/potential' => ['max_requests' => 300, 'window' => 3600, 'burst' => 20], // 300 requêtes/heure (recharger les profils)
            '/matches' => ['max_requests' => 200, 'window' => 3600, 'burst' => 20], // 200 requêtes/heure (consulter les matches)
            '/pets' => ['max_requests' => 100, 'window' => 3600, 'burst' => 15], // 100 requêtes/heure (consulter les animaux)
            '/location' => ['max_requests' => 50, 'window' => 3600, 'burst' => 10], // 50 requêtes/heure (localisation)
            '/activities' => ['max_requests' => 20, 'window' => 3600, 'burst' => 5], // 20 activités / heure
        ],
        // Routes exclues du rate limiting (fichiers statiques, etc.)
        'excluded_paths' => [
            '/uploads/',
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

