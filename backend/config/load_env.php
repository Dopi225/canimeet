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

// 🔥 FIX CLI : Détecter le mode CLI d'abord
$isCli = php_sapi_name() === 'cli';

// 🔥 FIX PROD : Vérifier d'abord si APP_ENV est explicitement défini (priorité absolue)
// Permet de forcer l'environnement même en CLI via variable d'environnement système
$explicitEnv = getenv('APP_ENV');
if (empty($explicitEnv)) {
    $explicitEnv = $_ENV['APP_ENV'] ?? $_SERVER['APP_ENV'] ?? null;
}

// 🔥 SÉCURITÉ PROD : Détecter si on est en local (développement)
// PRIORITÉ 1 : APP_ENV explicitement défini (force l'environnement)
// PRIORITÉ 2 : HTTP_HOST (le plus fiable, ne peut pas être falsifié facilement)
// PRIORITÉ 3 : Mode CLI (par défaut local, sauf si serveur de production détecté)

if ($explicitEnv) {
    // Si APP_ENV est explicitement défini, l'utiliser
    $isLocal = strtolower($explicitEnv) !== 'production';
} elseif (!$isCli) {
    // En mode HTTP, détecter via HTTP_HOST
    $httpHost = $_SERVER['HTTP_HOST'] ?? '';
    $isLocal = (
        $httpHost === 'localhost' ||
        strpos($httpHost, '127.0.0.1') !== false ||
        strpos($httpHost, 'localhost:') !== false ||
        strpos($httpHost, 'localhost') === 0
    );
} else {
    // En mode CLI sans APP_ENV explicite, vérifier si on est sur un serveur de production
    // Détecter via le hostname ou le chemin du script
    $hostname = @gethostname() ?: '';
    $scriptPath = $_SERVER['PWD'] ?? __DIR__;
    
    // Indicateurs de serveur de production
    $isProductionServer = (
        strpos($hostname, 'prod') !== false ||
        strpos($hostname, 'production') !== false ||
        strpos($hostname, 'web') !== false ||
        strpos($hostname, 'server') !== false ||
        strpos($scriptPath, '/home/') !== false ||
        strpos($scriptPath, '/var/www/') !== false ||
        strpos($scriptPath, '/usr/share/') !== false ||
        (isset($_SERVER['USER']) && $_SERVER['USER'] !== 'root' && strpos($_SERVER['USER'], 'u') === 0) // Utilisateurs u403742144, etc.
    );
    
    // En CLI, par défaut considérer comme local SAUF si on détecte un serveur de production
    $isLocal = !$isProductionServer;
}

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
        // En production, aussi chercher dans /home/user/.env si existe
        (isset($_SERVER['HOME']) ? $_SERVER['HOME'] . '/.env' : null),
    ];
    
    // Filtrer les valeurs null
    $envFiles = array_filter($envFiles, function($file) {
        return $file !== null;
    });
    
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

$envLoaded = false;
$loadedFile = null;
foreach ($envFiles as $envFile) {
    if (loadEnv($envFile)) {
        $envLoaded = true;
        $loadedFile = $envFile;
        // En mode CLI, afficher quel fichier a été chargé pour debug
        if ($isCli) {
            echo "✅ Fichier .env chargé: $envFile\n";
        }
        break;
    }
}

// 🔥 FIX PROD : En CLI, si aucun .env n'a été trouvé, afficher un message d'aide
if ($isCli && !$envLoaded) {
    $envType = $isLocal ? '.env.dev' : '.env';
    echo "❌ Aucun fichier $envType trouvé. Fichiers recherchés:\n";
    foreach ($envFiles as $file) {
        $exists = file_exists($file) ? '✅ existe' : '❌ introuvable';
        echo "   - $file ($exists)\n";
    }
    echo "\n💡 Créez un fichier $envType avec vos identifiants de base de données.\n";
    echo "   Exemple: DB_HOST=localhost DB_NAME=mattingmatch DB_USER=user DB_PASS=password\n\n";
}
