<?php
/**
 * Script de diagnostic minimal pour identifier les erreurs 500
 * Ne dépend d'aucun fichier core pour isoler le problème
 */

// SÉCURITÉ (PROD): ne jamais exposer un endpoint de diagnostic en production
@require_once __DIR__ . '/../config/load_env.php';
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
if ($isProduction) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

// Gestionnaires d'erreurs AVANT tout
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'error_type' => $error['type'],
            'error_message' => $error['message'],
            'error_file' => $error['file'],
            'error_line' => $error['line']
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
});

set_exception_handler(function($exception) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode([
        'success' => false,
        'exception' => get_class($exception),
        'message' => $exception->getMessage(),
        'file' => $exception->getFile(),
        'line' => $exception->getLine(),
        'trace' => explode("\n", $exception->getTraceAsString())
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
});

set_error_handler(function($errno, $errstr, $errfile, $errline) {
    // Ne pas capturer les warnings/notices, seulement les erreurs fatales
    if (in_array($errno, [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'error_type' => $errno,
            'error_message' => $errstr,
            'error_file' => $errfile,
            'error_line' => $errline
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
    return false; // Laisser PHP gérer les autres erreurs
});

header('Content-Type: application/json; charset=utf-8');

$diagnostic = [
    'success' => true,
    'timestamp' => date('Y-m-d H:i:s'),
    'php_version' => PHP_VERSION,
    'tests' => []
];

// Test 1: Vérifier que PHP fonctionne
$diagnostic['tests']['php'] = 'OK';

// Test 2: Vérifier load_env.php
try {
    if (file_exists(__DIR__ . '/../config/load_env.php')) {
        require_once __DIR__ . '/../config/load_env.php';
        $diagnostic['tests']['load_env'] = 'OK';
        $diagnostic['env_loaded'] = !empty($_ENV);
    } else {
        $diagnostic['tests']['load_env'] = 'FAILED - File not found';
    }
} catch (Exception $e) {
    $diagnostic['tests']['load_env'] = 'FAILED - ' . $e->getMessage();
} catch (Error $e) {
    $diagnostic['tests']['load_env'] = 'FAILED - ' . $e->getMessage();
}

// Test 3: Vérifier config.php
try {
    if (file_exists(__DIR__ . '/../config/config.php')) {
        $config = require __DIR__ . '/../config/config.php';
        $diagnostic['tests']['config'] = 'OK';
        $diagnostic['config_keys'] = array_keys($config ?? []);
    } else {
        $diagnostic['tests']['config'] = 'FAILED - File not found';
    }
} catch (Exception $e) {
    $diagnostic['tests']['config'] = 'FAILED - ' . $e->getMessage();
    $diagnostic['config_error_file'] = $e->getFile();
    $diagnostic['config_error_line'] = $e->getLine();
} catch (Error $e) {
    $diagnostic['tests']['config'] = 'FAILED - ' . $e->getMessage();
    $diagnostic['config_error_file'] = $e->getFile();
    $diagnostic['config_error_line'] = $e->getLine();
}

// Test 4: Vérifier Database.php
try {
    if (file_exists(__DIR__ . '/../core/Database.php')) {
        require_once __DIR__ . '/../core/Database.php';
        $diagnostic['tests']['database_class'] = 'OK';
    } else {
        $diagnostic['tests']['database_class'] = 'FAILED - File not found';
    }
} catch (Exception $e) {
    $diagnostic['tests']['database_class'] = 'FAILED - ' . $e->getMessage();
} catch (Error $e) {
    $diagnostic['tests']['database_class'] = 'FAILED - ' . $e->getMessage();
}

// Test 5: Vérifier Cache.php
try {
    if (file_exists(__DIR__ . '/../core/Cache.php')) {
        require_once __DIR__ . '/../core/Cache.php';
        $diagnostic['tests']['cache_class'] = 'OK';
        // Tester si Cache a des méthodes statiques
        $diagnostic['cache_methods'] = method_exists('Cache', 'get') ? 'static' : 'instance';
    } else {
        $diagnostic['tests']['cache_class'] = 'FAILED - File not found';
    }
} catch (Exception $e) {
    $diagnostic['tests']['cache_class'] = 'FAILED - ' . $e->getMessage();
} catch (Error $e) {
    $diagnostic['tests']['cache_class'] = 'FAILED - ' . $e->getMessage();
}

// Test 6: Vérifier Logger.php
try {
    if (file_exists(__DIR__ . '/../core/Logger.php')) {
        require_once __DIR__ . '/../core/Logger.php';
        $diagnostic['tests']['logger_class'] = 'OK';
    } else {
        $diagnostic['tests']['logger_class'] = 'FAILED - File not found';
    }
} catch (Exception $e) {
    $diagnostic['tests']['logger_class'] = 'FAILED - ' . $e->getMessage();
} catch (Error $e) {
    $diagnostic['tests']['logger_class'] = 'FAILED - ' . $e->getMessage();
}

// Test 7: Vérifier l'environnement détecté
$isLocal = (
    ($_SERVER['HTTP_HOST'] ?? '') === 'localhost' ||
    strpos($_SERVER['HTTP_HOST'] ?? '', '127.0.0.1') !== false ||
    strpos($_SERVER['HTTP_HOST'] ?? '', 'localhost:') !== false
);
$diagnostic['environment'] = [
    'detected' => $isLocal ? 'local' : 'production',
    'app_env' => $_ENV['APP_ENV'] ?? 'NOT SET',
    'http_host' => $_SERVER['HTTP_HOST'] ?? 'NOT SET',
    'expected_file' => $isLocal ? '.env.dev' : '.env'
];

// Vérifier quel fichier .env est chargé
$envFiles = [
    'backend/config/.env.dev' => __DIR__ . '/../config/.env.dev',
    'backend/config/.env' => __DIR__ . '/../config/.env',
];
$diagnostic['env_file_loaded'] = null;
foreach ($envFiles as $name => $path) {
    if (file_exists($path)) {
        $diagnostic['env_file_loaded'] = $name;
        break;
    }
}

// Test 8: Vérifier les variables d'environnement critiques
$requiredEnvVars = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS', 'JWT_SECRET'];
$diagnostic['env_vars'] = [];
foreach ($requiredEnvVars as $var) {
    $diagnostic['env_vars'][$var] = !empty($_ENV[$var]) ? 'SET' : 'MISSING';
}

// Test 9: Vérifier les extensions PHP
$requiredExtensions = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'];
$diagnostic['extensions'] = [];
foreach ($requiredExtensions as $ext) {
    $diagnostic['extensions'][$ext] = extension_loaded($ext) ? 'LOADED' : 'MISSING';
}

// Test 10: Vérifier les permissions
$diagnostic['permissions'] = [
    'cache_dir' => is_writable(__DIR__ . '/../cache') ? 'WRITABLE' : 'NOT WRITABLE',
    'logs_dir' => is_writable(__DIR__ . '/../logs') ? 'WRITABLE' : 'NOT WRITABLE',
    'uploads_dir' => is_writable(__DIR__ . '/uploads') ? 'WRITABLE' : 'NOT WRITABLE'
];

// Résumé
$allTestsPassed = true;
foreach ($diagnostic['tests'] as $test => $result) {
    if (strpos($result, 'FAILED') !== false) {
        $allTestsPassed = false;
        break;
    }
}

$diagnostic['all_tests_passed'] = $allTestsPassed;

if (!$allTestsPassed) {
    http_response_code(500);
    $diagnostic['success'] = false;
}

echo json_encode($diagnostic, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

