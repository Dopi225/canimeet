<?php
/**
 * Script pour vider le cache OPcache et forcer le rechargement des fichiers PHP
 * À utiliser après un déploiement pour s'assurer que les modifications sont prises en compte
 * 
 * Sécurité : À protéger en production (authentification, IP whitelist, etc.)
 */

header('Content-Type: application/json');

// Vérifier si OPcache est activé
if (function_exists('opcache_reset')) {
    $opcacheEnabled = ini_get('opcache.enable');
    
    if ($opcacheEnabled) {
        // Vider le cache OPcache
        opcache_reset();
        $result = [
            'success' => true,
            'message' => 'OPcache cleared successfully',
            'opcache_enabled' => true
        ];
    } else {
        $result = [
            'success' => true,
            'message' => 'OPcache is disabled',
            'opcache_enabled' => false
        ];
    }
} else {
    $result = [
        'success' => true,
        'message' => 'OPcache extension not available',
        'opcache_enabled' => false
    ];
}

// Nettoyer aussi le cache applicatif
if (file_exists(__DIR__ . '/../core/Cache.php')) {
    require_once __DIR__ . '/../core/Cache.php';
    $cleared = Cache::clear();
    $result['app_cache_cleared'] = $cleared;
}

$result['timestamp'] = date('Y-m-d H:i:s');

echo json_encode($result, JSON_PRETTY_PRINT);

