<?php
/**
 * Script de vérification de l'environnement
 * Vérifie quel fichier .env est chargé et affiche les informations
 * ⚠️ SÉCURITÉ : Désactivé en production par défaut
 */

@require_once __DIR__ . '/../config/load_env.php';

// Détecter l'environnement (fail-safe production par défaut)
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
$isLocal = (
    ($_SERVER['HTTP_HOST'] ?? '') === 'localhost' ||
    strpos($_SERVER['HTTP_HOST'] ?? '', '127.0.0.1') !== false ||
    strpos($_SERVER['HTTP_HOST'] ?? '', 'localhost:') !== false
);

// En production, ne pas afficher les détails (sécurité)
if ($isProduction && !$isLocal) {
    http_response_code(404);
    header('Content-Type: application/json');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

header('Content-Type: application/json; charset=utf-8');
error_reporting(E_ALL);
ini_set('display_errors', 1);

$info = [
    'success' => true,
    'timestamp' => date('Y-m-d H:i:s'),
    'environment' => [
        'detected' => $isLocal ? 'local' : 'production',
        'app_env' => $_ENV['APP_ENV'] ?? 'NOT SET',
        'http_host' => $_SERVER['HTTP_HOST'] ?? 'NOT SET',
    ],
    'env_files' => [
        'searched' => [],
        'found' => null,
        'loaded' => false
    ],
    'env_vars' => [
        'critical' => [],
        'database' => [],
        'security' => []
    ],
    'warnings' => [],
    'errors' => []
];

// Vérifier quels fichiers .env existent
$possibleEnvFiles = [
    'backend/config/.env.dev' => __DIR__ . '/../config/.env.dev',
    'backend/config/.env' => __DIR__ . '/../config/.env',
    'backend/.env.dev' => __DIR__ . '/../../.env.dev',
    'backend/.env' => __DIR__ . '/../../.env',
    'racine/.env.dev' => __DIR__ . '/../../../.env.dev',
    'racine/.env' => __DIR__ . '/../../../.env',
];

$info['env_files']['searched'] = [];
foreach ($possibleEnvFiles as $name => $path) {
    $exists = file_exists($path);
    $info['env_files']['searched'][] = [
        'name' => $name,
        'path' => $path,
        'exists' => $exists,
        'readable' => $exists ? is_readable($path) : false,
        'size' => $exists ? filesize($path) : 0
    ];
    
    // Si c'est le fichier qui devrait être chargé
    if ($exists && !$info['env_files']['found']) {
        // Vérifier si c'est bien celui qui est chargé
        if (($isLocal && strpos($name, '.env.dev') !== false) || 
            (!$isLocal && strpos($name, '.env.dev') === false && strpos($name, '.env') !== false)) {
            $info['env_files']['found'] = $name;
            $info['env_files']['loaded'] = true;
        }
    }
}

// Si aucun fichier trouvé
if (!$info['env_files']['found']) {
    $info['errors'][] = 'Aucun fichier .env approprié trouvé';
    if ($isLocal) {
        $info['warnings'][] = 'En local, cherchez-vous .env.dev ?';
    } else {
        $info['warnings'][] = 'En production, cherchez-vous .env ?';
    }
}

// Vérifier les variables critiques
$criticalVars = ['APP_ENV', 'DB_HOST', 'DB_NAME', 'DB_USER', 'JWT_SECRET', 'ENCRYPTION_KEY'];
foreach ($criticalVars as $var) {
    $value = $_ENV[$var] ?? null;
    $info['env_vars']['critical'][$var] = [
        'set' => !empty($value),
        'value' => $var === 'DB_PASS' || $var === 'JWT_SECRET' || $var === 'ENCRYPTION_KEY' 
            ? ($value ? '***' . substr($value, -4) : 'NOT SET') 
            : ($value ?? 'NOT SET')
    ];
    
    if (empty($value) && in_array($var, ['DB_HOST', 'DB_NAME', 'DB_USER', 'JWT_SECRET', 'ENCRYPTION_KEY'])) {
        $info['errors'][] = "Variable critique manquante : $var";
    }
}

// Vérifier les variables de base de données
$dbVars = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS'];
foreach ($dbVars as $var) {
    $value = $_ENV[$var] ?? null;
    $info['env_vars']['database'][$var] = [
        'set' => !empty($value),
        'value' => $var === 'DB_PASS' 
            ? ($value ? '***' : 'NOT SET') 
            : ($value ?? 'NOT SET')
    ];
}

// Vérifier les variables de sécurité (sans afficher les valeurs)
$securityVars = ['JWT_SECRET', 'ENCRYPTION_KEY'];
foreach ($securityVars as $var) {
    $value = $_ENV[$var] ?? null;
    $info['env_vars']['security'][$var] = [
        'set' => !empty($value),
        'length' => $value ? strlen($value) : 0,
        'valid' => false
    ];
    
    if ($var === 'JWT_SECRET' && $value) {
        $info['env_vars']['security'][$var]['valid'] = strlen($value) >= 32;
        if (strlen($value) < 32) {
            $info['warnings'][] = "JWT_SECRET trop court (minimum 32 caractères)";
        }
    }
    
    if ($var === 'ENCRYPTION_KEY' && $value) {
        $info['env_vars']['security'][$var]['valid'] = strlen($value) === 32 || strlen($value) === 64;
        if (strlen($value) !== 32 && strlen($value) !== 64) {
            $info['warnings'][] = "ENCRYPTION_KEY longueur invalide (doit être 32 bytes ou 64 hex)";
        }
    }
}

// Vérifier la cohérence de l'environnement
if ($isLocal && $_ENV['APP_ENV'] !== 'development') {
    $info['warnings'][] = "En local mais APP_ENV n'est pas 'development'";
}

if (!$isLocal && $_ENV['APP_ENV'] !== 'production') {
    $info['warnings'][] = "En production mais APP_ENV n'est pas 'production'";
}

// Vérifier la base de données
if (!empty($_ENV['DB_HOST']) && !empty($_ENV['DB_NAME'])) {
    try {
        $dsn = "mysql:host={$_ENV['DB_HOST']};dbname={$_ENV['DB_NAME']};charset=utf8mb4";
        $pdo = new PDO(
            $dsn,
            $_ENV['DB_USER'] ?? '',
            $_ENV['DB_PASS'] ?? '',
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
        );
        $info['database'] = [
            'connected' => true,
            'host' => $_ENV['DB_HOST'],
            'name' => $_ENV['DB_NAME'],
            'user' => $_ENV['DB_USER'] ?? 'NOT SET'
        ];
    } catch (Exception $e) {
        $info['database'] = [
            'connected' => false,
            'error' => $e->getMessage()
        ];
        $info['errors'][] = "Impossible de se connecter à la base de données : " . $e->getMessage();
    }
} else {
    $info['database'] = [
        'connected' => false,
        'error' => 'Variables de base de données manquantes'
    ];
}

// Résumé
$info['summary'] = [
    'environment_correct' => ($isLocal && $_ENV['APP_ENV'] === 'development') || 
                           (!$isLocal && $_ENV['APP_ENV'] === 'production'),
    'env_file_loaded' => $info['env_files']['loaded'],
    'critical_vars_set' => count(array_filter($info['env_vars']['critical'], fn($v) => $v['set'])) === count($criticalVars),
    'database_connected' => $info['database']['connected'] ?? false,
    'has_errors' => count($info['errors']) > 0,
    'has_warnings' => count($info['warnings']) > 0
];

if (count($info['errors']) > 0) {
    http_response_code(500);
    $info['success'] = false;
}

echo json_encode($info, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

