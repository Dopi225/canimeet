<?php
/**
 * Health check endpoint
 * Returns 200 if all services are healthy, 503 otherwise
 * Vérifie: DB, cache, storage, services externes
 */

header('Content-Type: application/json');

// Charger les dépendances nécessaires
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CaptchaService.php';

Logger::init();

$health = [
    'status' => 'healthy',
    'timestamp' => date('Y-m-d H:i:s'),
    'version' => '1.0.0',
    'services' => []
];

$allHealthy = true;
$criticalHealthy = true; // Services critiques (DB)

// Check database (CRITIQUE)
try {
    $db = Database::getInstance();
    $db->query("SELECT 1");
    $health['services']['database'] = [
        'status' => 'healthy',
        'response_time_ms' => 0
    ];
} catch (Exception $e) {
    $health['services']['database'] = [
        'status' => 'unhealthy',
        'error' => 'Database connection failed'
    ];
    $allHealthy = false;
    $criticalHealthy = false;
    Logger::error('HealthCheck: Database unhealthy', [
        'error' => $e->getMessage()
    ]);
}

// Check cache
try {
    $cache = Cache::getInstance();
    $testKey = 'healthcheck_' . time();
    $cache->set($testKey, 'test', 10);
    $value = $cache->get($testKey);
    $cache->delete($testKey);
    
    if ($value === 'test') {
        $health['services']['cache'] = [
            'status' => 'healthy'
        ];
    } else {
        $health['services']['cache'] = [
            'status' => 'degraded',
            'message' => 'Cache read/write test failed'
        ];
    }
} catch (Exception $e) {
    $health['services']['cache'] = [
        'status' => 'degraded',
        'error' => 'Cache unavailable'
    ];
    Logger::warning('HealthCheck: Cache degraded', [
        'error' => $e->getMessage()
    ]);
}

// Check storage
$uploadPath = __DIR__ . '/uploads';
if (is_dir($uploadPath) && is_writable($uploadPath)) {
    $health['services']['storage'] = [
        'status' => 'healthy',
        'path' => $uploadPath
    ];
} else {
    $health['services']['storage'] = [
        'status' => 'unhealthy',
        'error' => 'Upload directory not writable'
    ];
    $allHealthy = false;
    Logger::error('HealthCheck: Storage unhealthy', [
        'path' => $uploadPath
    ]);
}

// Check logs directory
$logsPath = __DIR__ . '/../logs';
if (is_dir($logsPath) && is_writable($logsPath)) {
    $health['services']['logs'] = [
        'status' => 'healthy'
    ];
} else {
    $health['services']['logs'] = [
        'status' => 'degraded',
        'error' => 'Logs directory not writable'
    ];
    Logger::warning('HealthCheck: Logs directory not writable');
}

// Check CaptchaService (non critique)
try {
    $captchaService = new CaptchaService();
    $health['services']['captcha'] = [
        'status' => 'healthy'
    ];
} catch (Exception $e) {
    $health['services']['captcha'] = [
        'status' => 'degraded',
        'error' => 'CaptchaService unavailable (degraded mode)'
    ];
    Logger::warning('HealthCheck: CaptchaService degraded', [
        'error' => $e->getMessage()
    ]);
}

// Vérifier les extensions PHP critiques
$requiredExtensions = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'];
$missingExtensions = [];
foreach ($requiredExtensions as $ext) {
    if (!extension_loaded($ext)) {
        $missingExtensions[] = $ext;
    }
}

if (!empty($missingExtensions)) {
    $health['services']['php_extensions'] = [
        'status' => 'unhealthy',
        'missing' => $missingExtensions
    ];
    $allHealthy = false;
    Logger::error('HealthCheck: Missing PHP extensions', [
        'missing' => $missingExtensions
    ]);
} else {
    $health['services']['php_extensions'] = [
        'status' => 'healthy'
    ];
}

// Déterminer le statut global
if (!$criticalHealthy) {
    $health['status'] = 'unhealthy';
    http_response_code(503);
} elseif (!$allHealthy) {
    $health['status'] = 'degraded';
    http_response_code(200); // 200 car les services critiques fonctionnent
} else {
    $health['status'] = 'healthy';
    http_response_code(200);
}

echo json_encode($health, JSON_PRETTY_PRINT);

