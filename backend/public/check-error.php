<?php
/**
 * 🔥 DIAGNOSTIC PROD : Vérifie les erreurs PHP et les logs
 * Accessible en production pour diagnostiquer les erreurs 500
 */

@require_once __DIR__ . '/../config/load_env.php';

// SÉCURITÉ P0 :
// - endpoint désactivé par défaut
// - activation explicite via ENABLE_DEBUG_ENDPOINTS=true
// - clé obligatoire via DIAGNOSTIC_ENDPOINT_KEY
$debugEnabled = filter_var($_ENV['ENABLE_DEBUG_ENDPOINTS'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
$secretKey = (string)($_GET['key'] ?? '');
$allowedKey = (string)($_ENV['DIAGNOSTIC_ENDPOINT_KEY'] ?? '');

if (!$debugEnabled || $allowedKey === '' || !hash_equals($allowedKey, $secretKey)) {
    http_response_code(404);
    exit;
}

error_reporting(E_ALL);
ini_set('display_errors', 1);

header('Content-Type: application/json; charset=utf-8');

$diagnostic = [
    'success' => true,
    'timestamp' => date('Y-m-d H:i:s'),
    'php_version' => PHP_VERSION,
    'errors' => []
];

// Vérifier les logs récents
$logDir = __DIR__ . '/../logs';
if (is_dir($logDir)) {
    $logFiles = glob($logDir . '/*.log');
    $latestLog = null;
    $latestTime = 0;
    
    foreach ($logFiles as $logFile) {
        $mtime = filemtime($logFile);
        if ($mtime > $latestTime) {
            $latestTime = $mtime;
            $latestLog = $logFile;
        }
    }
    
    if ($latestLog) {
        // Lire les 50 dernières lignes
        $lines = file($latestLog);
        $diagnostic['latest_log_file'] = basename($latestLog);
        $diagnostic['latest_log_lines'] = array_slice($lines, -50);
    }
}

// Vérifier les erreurs PHP
$errorLog = ini_get('error_log');
if ($errorLog && file_exists($errorLog)) {
    $errorLines = file($errorLog);
    $diagnostic['php_error_log'] = array_slice($errorLines, -20);
}

// Tester le chargement des classes critiques
try {
    require_once __DIR__ . '/../config/load_env.php';
    $diagnostic['load_env'] = 'OK';
} catch (Exception $e) {
    $diagnostic['load_env'] = 'FAILED: ' . $e->getMessage();
    $diagnostic['errors'][] = 'load_env failed';
}

try {
    $config = require __DIR__ . '/../config/config.php';
    $diagnostic['config'] = 'OK';
} catch (Exception $e) {
    $diagnostic['config'] = 'FAILED: ' . $e->getMessage();
    $diagnostic['errors'][] = 'config failed';
}

try {
    require_once __DIR__ . '/../core/Database.php';
    $db = Database::getInstance();
    $diagnostic['database'] = 'OK';
} catch (Exception $e) {
    $diagnostic['database'] = 'FAILED: ' . $e->getMessage();
    $diagnostic['errors'][] = 'database failed';
}

try {
    require_once __DIR__ . '/../core/Response.php';
    $diagnostic['response'] = 'OK';
} catch (Exception $e) {
    $diagnostic['response'] = 'FAILED: ' . $e->getMessage();
    $diagnostic['errors'][] = 'response failed';
}

try {
    require_once __DIR__ . '/../controllers/WalkStatusController.php';
    $diagnostic['walk_status_controller'] = 'OK';
} catch (Exception $e) {
    $diagnostic['walk_status_controller'] = 'FAILED: ' . $e->getMessage();
    $diagnostic['errors'][] = 'walk_status_controller failed';
}

if (!empty($diagnostic['errors'])) {
    $diagnostic['success'] = false;
}

echo json_encode($diagnostic, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

