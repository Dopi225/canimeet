<?php
/**
 * Script de debug pour identifier les erreurs 500
 * À supprimer après diagnostic
 */

// SÉCURITÉ (PROD): ne jamais exposer un endpoint de debug en production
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

// Gestionnaire d'erreurs pour capturer toutes les erreurs
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode([
            'success' => false,
            'error' => 'Fatal error: ' . $error['message'],
            'file' => $error['file'],
            'line' => $error['line'],
            'type' => $error['type']
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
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
        'trace' => explode("\n", $exception->getTraceAsString())
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
});

set_error_handler(function($errno, $errstr, $errfile, $errline) {
    // Ne capturer que les erreurs fatales
    if (in_array($errno, [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode([
            'success' => false,
            'error' => $errstr,
            'file' => $errfile,
            'line' => $errline,
            'type' => $errno
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
    return false;
});

header('Content-Type: application/json');

try {
    // Charger load_env.php d'abord
    if (file_exists(__DIR__ . '/../config/load_env.php')) {
        require_once __DIR__ . '/../config/load_env.php';
    }
    
    require_once __DIR__ . '/../core/Database.php';
    require_once __DIR__ . '/../core/Logger.php';
    require_once __DIR__ . '/../core/Response.php';
    
    // Logger::init() peut échouer
    $loggerOk = false;
    try {
        if (class_exists('Logger')) {
            Logger::init();
            $loggerOk = true;
        }
    } catch (Exception $e) {
        $loggerOk = false;
    }
    
    // Test Database
    $db = Database::getInstance();
    
    // CaptchaService est optionnel
    $captchaOk = false;
    try {
        @require_once __DIR__ . '/../core/CaptchaService.php';
        if (class_exists('CaptchaService')) {
            $captchaOk = true;
        }
    } catch (Exception $e) {
        $captchaOk = false;
    } catch (Error $e) {
        $captchaOk = false;
    }
    
    echo json_encode([
        'success' => true,
        'tests' => [
            'load_env' => 'OK',
            'database' => 'OK',
            'logger' => $loggerOk ? 'OK' : 'FAILED',
            'captcha_service' => $captchaOk ? 'OK' : 'SKIPPED',
            'response' => 'OK'
        ],
        'env_vars' => [
            'DB_HOST' => !empty($_ENV['DB_HOST']) ? 'SET' : 'MISSING',
            'DB_NAME' => !empty($_ENV['DB_NAME']) ? 'SET' : 'MISSING',
            'JWT_SECRET' => !empty($_ENV['JWT_SECRET']) ? 'SET' : 'MISSING'
        ]
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
} catch (PDOException $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'PDO Exception: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'code' => $e->getCode()
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Exception: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ]);
} catch (Error $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Fatal Error: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ]);
}

