<?php
/**
 * Script pour vider TOUS les caches de l'application
 * - OPcache (cache PHP compilé)
 * - Cache applicatif (fichiers dans backend/cache/)
 * - MemoryCache (cache en mémoire)
 * - Rate limiting cache (fichiers temporaires)
 * 
 * À utiliser après un déploiement pour s'assurer que les modifications sont prises en compte
 * 
 * Sécurité : À protéger en production (authentification, IP whitelist, etc.)
 */

// Gestionnaire d'erreurs pour éviter les 500 silencieux
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
        $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
        echo json_encode([
            'success' => false,
            'error' => $isProduction ? 'Une erreur interne est survenue' : 'Fatal error: ' . $error['message'],
            'file' => $isProduction ? null : $error['file'],
            'line' => $isProduction ? null : $error['line']
        ]);
        exit;
    }
});

set_exception_handler(function($exception) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
    echo json_encode([
        'success' => false,
        'error' => $isProduction ? 'Une erreur interne est survenue' : $exception->getMessage(),
        'file' => $isProduction ? null : $exception->getFile(),
        'line' => $isProduction ? null : $exception->getLine()
    ]);
    exit;
});

// Charger load_env.php d'abord
if (file_exists(__DIR__ . '/../config/load_env.php')) {
    require_once __DIR__ . '/../config/load_env.php';
}

header('Content-Type: application/json; charset=utf-8');

$result = [
    'success' => true,
    'timestamp' => date('Y-m-d H:i:s'),
    'caches_cleared' => []
];

// 1. Vider OPcache (cache PHP compilé)
if (function_exists('opcache_reset')) {
    $opcacheEnabled = ini_get('opcache.enable');
    
    if ($opcacheEnabled) {
        opcache_reset();
        $result['caches_cleared']['opcache'] = [
            'success' => true,
            'message' => 'OPcache cleared successfully',
            'enabled' => true
        ];
    } else {
        $result['caches_cleared']['opcache'] = [
            'success' => true,
            'message' => 'OPcache is disabled',
            'enabled' => false
        ];
    }
} else {
    $result['caches_cleared']['opcache'] = [
        'success' => false,
        'message' => 'OPcache extension not available',
        'enabled' => false
    ];
}

// 2. Nettoyer le cache applicatif (fichiers)
if (file_exists(__DIR__ . '/../core/Cache.php')) {
    require_once __DIR__ . '/../core/Cache.php';
    $cleared = Cache::clear();
    $result['caches_cleared']['app_cache'] = [
        'success' => true,
        'files_deleted' => $cleared,
        'message' => "Cleared $cleared cache files"
    ];
} else {
    $result['caches_cleared']['app_cache'] = [
        'success' => false,
        'message' => 'Cache.php not found'
    ];
}

// 3. Nettoyer MemoryCache (cache en mémoire)
if (file_exists(__DIR__ . '/../core/MemoryCache.php')) {
    require_once __DIR__ . '/../core/MemoryCache.php';
    if (method_exists('MemoryCache', 'clear')) {
        MemoryCache::clear();
        $result['caches_cleared']['memory_cache'] = [
            'success' => true,
            'message' => 'MemoryCache cleared successfully'
        ];
    } else {
        $result['caches_cleared']['memory_cache'] = [
            'success' => false,
            'message' => 'MemoryCache::clear() method not found'
        ];
    }
} else {
    $result['caches_cleared']['memory_cache'] = [
        'success' => false,
        'message' => 'MemoryCache.php not found'
    ];
}

// 4. Nettoyer le cache de rate limiting (fichiers temporaires)
$tempDir = sys_get_temp_dir();
$rateLimitFiles = glob($tempDir . '/ratelimit_*.json');
$rateLimitCount = 0;
if ($rateLimitFiles) {
    foreach ($rateLimitFiles as $file) {
        if (is_file($file) && unlink($file)) {
            $rateLimitCount++;
        }
    }
}
$result['caches_cleared']['rate_limit'] = [
    'success' => true,
    'files_deleted' => $rateLimitCount,
    'message' => "Cleared $rateLimitCount rate limit files",
    'temp_dir' => $tempDir
];

// Résumé
$result['total_caches_cleared'] = count($result['caches_cleared']);
$result['summary'] = [
    'opcache' => $result['caches_cleared']['opcache']['success'] ?? false,
    'app_cache' => $result['caches_cleared']['app_cache']['success'] ?? false,
    'memory_cache' => $result['caches_cleared']['memory_cache']['success'] ?? false,
    'rate_limit' => $result['caches_cleared']['rate_limit']['success'] ?? false
];

echo json_encode($result, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);

