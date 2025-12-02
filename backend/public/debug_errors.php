<?php
/**
 * Script de debug pour identifier les erreurs 500
 * À supprimer après diagnostic
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

header('Content-Type: application/json');

try {
    require_once __DIR__ . '/../core/Database.php';
    require_once __DIR__ . '/../core/Logger.php';
    require_once __DIR__ . '/../core/CaptchaService.php';
    require_once __DIR__ . '/../core/Response.php';
    
    Logger::init();
    
    // Test Database
    $db = Database::getInstance();
    echo json_encode([
        'success' => true,
        'tests' => [
            'database' => 'OK',
            'logger' => 'OK',
            'captcha_service' => 'OK',
            'response' => 'OK'
        ]
    ]);
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine(),
        'trace' => $e->getTraceAsString()
    ]);
}

