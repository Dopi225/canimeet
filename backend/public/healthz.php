<?php
/**
 * Health check endpoint
 * Returns 200 if all services are healthy, 503 otherwise
 * Vérifie: DB, cache, storage, services externes
 */

// Charger l'environnement en premier pour savoir si on est en production
@require_once __DIR__ . '/../config/load_env.php';
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';

// Gestionnaire d'erreurs pour capturer les erreurs fatales (AVANT tout chargement)
register_shutdown_function(function() use ($isProduction) {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        // SÉCURITÉ : en production, ne pas exposer les détails internes
        echo json_encode([
            'success' => false,
            'error' => $isProduction ? 'Une erreur interne est survenue' : $error['message'],
            'file' => $isProduction ? null : $error['file'],
            'line' => $isProduction ? null : $error['line'],
            'type' => $isProduction ? null : $error['type']
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
});

// Gestionnaire d'exceptions non capturées
set_exception_handler(function($exception) use ($isProduction) {
    http_response_code(500);
    header('Content-Type: application/json');
    // SÉCURITÉ : en production, ne pas exposer les détails internes
    echo json_encode([
        'success' => false,
        'error' => $isProduction ? 'Une erreur interne est survenue' : $exception->getMessage(),
        'file' => $isProduction ? null : $exception->getFile(),
        'line' => $isProduction ? null : $exception->getLine(),
        'trace' => $isProduction ? null : explode("\n", $exception->getTraceAsString())
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
});

// Gestionnaire d'erreurs pour capturer les warnings/notices qui peuvent causer des problèmes
set_error_handler(function($errno, $errstr, $errfile, $errline) use ($isProduction) {
    // Ne pas capturer les warnings/notices, seulement les erreurs fatales
    if (in_array($errno, [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode([
            'success' => false,
            'error' => $isProduction ? 'Une erreur interne est survenue' : $errstr,
            'file' => $isProduction ? null : $errfile,
            'line' => $isProduction ? null : $errline,
            'type' => $isProduction ? null : $errno
        ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
        exit;
    }
    return false; // Laisser PHP gérer les autres erreurs
});

header('Content-Type: application/json');

// Charger les dépendances nécessaires avec gestion d'erreurs
try {
    require_once __DIR__ . '/../core/Database.php';
    require_once __DIR__ . '/../core/Logger.php';
    require_once __DIR__ . '/../core/Cache.php';
    
    // Logger::init() peut échouer si le répertoire logs n'est pas accessible
    if (class_exists('Logger')) {
        try {
            Logger::init();
        } catch (Exception $e) {
            // Logger l'erreur mais continuer
            error_log('HealthCheck: Logger::init() failed: ' . $e->getMessage());
        }
    }
    
    // CaptchaService est optionnel, ne pas bloquer si absent
    @require_once __DIR__ . '/../core/CaptchaService.php';
} catch (Exception $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Failed to load core files: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine()
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
} catch (Error $e) {
    http_response_code(500);
    echo json_encode([
        'success' => false,
        'error' => 'Fatal error loading core files: ' . $e->getMessage(),
        'file' => $e->getFile(),
        'line' => $e->getLine()
    ], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
    exit;
}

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
    $startTime = microtime(true);
    $db = Database::getInstance();
    $db->query("SELECT 1");
    $responseTime = round((microtime(true) - $startTime) * 1000, 2);
    $health['services']['database'] = [
        'status' => 'healthy',
        'response_time_ms' => $responseTime
    ];
} catch (PDOException $e) {
    $health['services']['database'] = [
        'status' => 'unhealthy',
        'error' => 'Database connection failed',
        'error_code' => $e->getCode()
    ];
    $allHealthy = false;
    $criticalHealthy = false;
    Logger::error('HealthCheck: Database unhealthy', [
        'error' => $e->getMessage(),
        'code' => $e->getCode()
    ]);
} catch (Exception $e) {
    $health['services']['database'] = [
        'status' => 'unhealthy',
        'error' => 'Database initialization failed'
    ];
    $allHealthy = false;
    $criticalHealthy = false;
    Logger::error('HealthCheck: Database initialization failed', [
        'error' => $e->getMessage()
    ]);
}

// Check cache
try {
    $testKey = 'healthcheck_' . time();
    Cache::set($testKey, 'test', 10);
    $value = Cache::get($testKey);
    Cache::delete($testKey);
    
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
    // Essayer de charger CaptchaService, mais ne pas bloquer si ça échoue
    if (class_exists('CaptchaService')) {
        $captchaService = new CaptchaService();
        $health['services']['captcha'] = [
            'status' => 'healthy'
        ];
    } else {
        $health['services']['captcha'] = [
            'status' => 'degraded',
            'error' => 'CaptchaService class not found'
        ];
    }
} catch (Exception $e) {
    $health['services']['captcha'] = [
        'status' => 'degraded',
        'error' => 'CaptchaService unavailable (degraded mode)',
        'error_message' => $e->getMessage()
    ];
    // Logger seulement si Logger est disponible
    if (class_exists('Logger')) {
        Logger::warning('HealthCheck: CaptchaService degraded', [
            'error' => $e->getMessage()
        ]);
    }
} catch (Error $e) {
    $health['services']['captcha'] = [
        'status' => 'degraded',
        'error' => 'CaptchaService fatal error',
        'error_message' => $e->getMessage(),
        'error_file' => $e->getFile(),
        'error_line' => $e->getLine()
    ];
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

// SÉCURITÉ : en production, supprimer les champs sensibles (paths, traces, messages internes)
if ($isProduction) {
    // Nettoyage générique des services
    if (isset($health['services']) && is_array($health['services'])) {
        foreach ($health['services'] as $serviceName => $serviceData) {
            if (!is_array($serviceData)) continue;
            unset(
                $health['services'][$serviceName]['path'],
                $health['services'][$serviceName]['error_message'],
                $health['services'][$serviceName]['error_file'],
                $health['services'][$serviceName]['error_line'],
                $health['services'][$serviceName]['trace'],
                $health['services'][$serviceName]['file'],
                $health['services'][$serviceName]['line']
            );
        }
    }
}

echo json_encode($health, JSON_PRETTY_PRINT);

