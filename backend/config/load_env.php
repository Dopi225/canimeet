<?php
/**
 * Charge les variables d'environnement depuis un fichier .env
 * Compatible avec XAMPP et serveurs PHP standard
 */

function loadEnv($envFile) {
    if (!file_exists($envFile)) {
        return false;
    }
    
    $lines = file($envFile, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
    
    foreach ($lines as $line) {
        // Ignorer les commentaires
        if (strpos(trim($line), '#') === 0) {
            continue;
        }
        
        // Ignorer les lignes sans =
        if (strpos($line, '=') === false) {
            continue;
        }
        
        list($key, $value) = explode('=', $line, 2);
        
        $key = trim($key);
        $value = trim($value);
        
        // Supprimer les guillemets si présents
        if ((substr($value, 0, 1) === '"' && substr($value, -1) === '"') ||
            (substr($value, 0, 1) === "'" && substr($value, -1) === "'")) {
            $value = substr($value, 1, -1);
        }
        
        // Ne pas écraser les variables d'environnement existantes
        if (!isset($_ENV[$key]) && !isset($_SERVER[$key])) {
            $_ENV[$key] = $value;
            $_SERVER[$key] = $value;
            putenv("$key=$value");
        }
    }
    
    return true;
}

// 🔥 SÉCURITÉ PROD : Détecter si on est en local (développement)
// PRIORITÉ 1 : HTTP_HOST (le plus fiable, ne peut pas être falsifié facilement)
$httpHost = $_SERVER['HTTP_HOST'] ?? '';
$isLocal = (
    $httpHost === 'localhost' ||
    strpos($httpHost, '127.0.0.1') !== false ||
    strpos($httpHost, 'localhost:') !== false ||
    strpos($httpHost, 'localhost') === 0
);

// 🔥 SÉCURITÉ PROD : Si HTTP_HOST indique production, NE JAMAIS considérer comme local
// Même si APP_ENV=development est défini (sécurité renforcée)
if (!$isLocal) {
    // En production, vérifier aussi SERVER_NAME pour plus de sécurité
    $serverName = $_SERVER['SERVER_NAME'] ?? '';
    $isLocal = (
        $serverName === 'localhost' ||
        strpos($serverName, '127.0.0.1') !== false ||
        strpos($serverName, 'localhost') === 0
    );
}

// 🔥 SÉCURITÉ PROD : Si on n'est PAS en local selon HTTP_HOST/SERVER_NAME,
// NE JAMAIS charger .env.dev même si APP_ENV=development
// Cela évite qu'un .env.dev accidentellement uploadé en prod soit utilisé
if (!$isLocal) {
    // En production détectée, forcer APP_ENV=production si non défini
    // Mais ne pas écraser si déjà défini par le serveur (respecter la config serveur)
    if (!isset($_ENV['APP_ENV']) && !isset($_SERVER['APP_ENV'])) {
        $_ENV['APP_ENV'] = 'production';
        $_SERVER['APP_ENV'] = 'production';
    }
}

// Charger le .env selon l'environnement
$envFiles = [];

if ($isLocal) {
    // 🔥 LOCAL : Chercher .env.dev d'abord (uniquement si détecté comme local)
    $envFiles = [
        __DIR__ . '/.env.dev',           // backend/config/.env.dev
        __DIR__ . '/../.env.dev',        // backend/.env.dev
        __DIR__ . '/../../.env.dev',     // racine/.env.dev
        __DIR__ . '/.env',                // Fallback vers .env si .env.dev n'existe pas
        __DIR__ . '/../.env',
        __DIR__ . '/../../.env',
    ];
} else {
    // 🔥 PRODUCTION : Chercher .env UNIQUEMENT (jamais .env.dev)
    // Même si un fichier .env.dev existe par erreur en prod, il ne sera JAMAIS chargé
    $envFiles = [
        __DIR__ . '/.env',                // backend/config/.env
        __DIR__ . '/../.env',             // backend/.env
        __DIR__ . '/../../.env',          // racine/.env
    ];
    
    // 🔥 SÉCURITÉ : Vérifier qu'aucun .env.dev n'est chargé par erreur
    // Si un .env.dev existe en prod, logger un avertissement mais ne pas le charger
    $devEnvFiles = [
        __DIR__ . '/.env.dev',
        __DIR__ . '/../.env.dev',
        __DIR__ . '/../../.env.dev',
    ];
    foreach ($devEnvFiles as $devFile) {
        if (file_exists($devFile)) {
            // Logger un avertissement mais ne pas charger le fichier
            if (function_exists('error_log')) {
                error_log("SECURITY WARNING: .env.dev file found in production but will NOT be loaded: " . $devFile);
            }
        }
    }
}

foreach ($envFiles as $envFile) {
    if (loadEnv($envFile)) {
        break;
    }
}

