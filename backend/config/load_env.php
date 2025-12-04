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

// Charger le .env depuis le répertoire backend/config ou racine du projet
$envFiles = [
    __DIR__ . '/.env',           // backend/config/.env
    __DIR__ . '/../.env',        // backend/.env
    __DIR__ . '/../../.env',     // racine/.env
];

foreach ($envFiles as $envFile) {
    if (loadEnv($envFile)) {
        break;
    }
}

