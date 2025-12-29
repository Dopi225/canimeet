<?php
/**
 * Script de test pour vérifier que le backend fonctionne
 * Accès: https://votre-domaine.com/api/test-backend.php
 */

// SÉCURITÉ (PROD): ne jamais exposer un endpoint de test en production
@require_once __DIR__ . '/../config/load_env.php';
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
if ($isProduction) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

// Gestionnaire d'erreurs pour éviter les 500 silencieux
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode([
            'success' => false,
            'error' => 'Fatal error: ' . $error['message'],
            'file' => $error['file'],
            'line' => $error['line']
        ]);
        exit;
    }
});

set_exception_handler(function($exception) {
    http_response_code(500);
    header('Content-Type: application/json');
    echo json_encode([
        'success' => false,
        'error' => $exception->getMessage(),
        'file' => $exception->getFile(),
        'line' => $exception->getLine(),
        'trace' => $exception->getTraceAsString()
    ]);
    exit;
});

header('Content-Type: application/json');

$response = [
    'status' => 'ok',
    'message' => 'Backend PHP fonctionne correctement',
    'timestamp' => date('Y-m-d H:i:s'),
    'server' => [
        'php_version' => PHP_VERSION,
        'request_uri' => $_SERVER['REQUEST_URI'] ?? 'N/A',
        'request_method' => $_SERVER['REQUEST_METHOD'] ?? 'N/A',
        'script_name' => $_SERVER['SCRIPT_NAME'] ?? 'N/A',
    ],
    'paths' => [
        'document_root' => $_SERVER['DOCUMENT_ROOT'] ?? 'N/A',
        'script_filename' => __FILE__,
    ]
];

// Test de connexion à la base de données
try {
    // Charger load_env.php d'abord
    if (file_exists(__DIR__ . '/../config/load_env.php')) {
        require_once __DIR__ . '/../config/load_env.php';
    }
    
    $config = require __DIR__ . '/../config/config.php';
    $db = $config['database'];
    
    if (empty($db['host']) || empty($db['dbname']) || empty($db['username'])) {
        throw new Exception('Database configuration incomplete');
    }
    
    $port = $db['port'] ?? 3306;
    $dsn = "mysql:host={$db['host']};port={$port};dbname={$db['dbname']};charset={$db['charset']}";
    $pdo = new PDO($dsn, $db['username'], $db['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 5
    ]);
    
    $response['database'] = [
        'status' => 'connected',
        'host' => $db['host'],
        'dbname' => $db['dbname']
    ];
} catch (PDOException $e) {
    $response['database'] = [
        'status' => 'error',
        'message' => $e->getMessage(),
        'code' => $e->getCode()
    ];
} catch (Exception $e) {
    $response['database'] = [
        'status' => 'error',
        'message' => $e->getMessage(),
        'type' => get_class($e)
    ];
}

echo json_encode($response, JSON_PRETTY_PRINT);


