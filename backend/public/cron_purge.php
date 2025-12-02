<?php
/**
 * Script de purge automatique des données (à exécuter via cron)
 * 
 * Usage (cron quotidien) :
 * 0 2 * * * /usr/bin/php /path/to/backend/public/cron_purge.php
 * 
 * Ce script purge :
 * - Les comptes inactifs (3 ans)
 * - Les données expirées après période de rétention
 */

require_once __DIR__ . '/../core/autoload.php';

header('Content-Type: text/plain');

try {
    $dataRetentionService = new DataRetentionService();
    
    echo "=== Purge automatique des données - " . date('Y-m-d H:i:s') . " ===\n\n";
    
    // Purger les comptes inactifs
    echo "1. Purge des comptes inactifs...\n";
    $result1 = $dataRetentionService->purgeInactiveAccounts();
    if ($result1['success']) {
        echo "   ✓ {$result1['purged_count']} compte(s) inactif(s) purgé(s)\n";
    } else {
        echo "   ✗ Erreur: {$result1['error']}\n";
    }
    
    // Purger les données expirées
    echo "\n2. Purge des données expirées...\n";
    $result2 = $dataRetentionService->purgeExpiredData();
    if ($result2['success']) {
        echo "   ✓ {$result2['accounts_purged']} compte(s) définitivement supprimé(s)\n";
    } else {
        echo "   ✗ Erreur: {$result2['error']}\n";
    }
    
    echo "\n=== Purge terminée ===\n";
    
} catch (Exception $e) {
    echo "ERREUR: " . $e->getMessage() . "\n";
    Logger::error("Cron purge failed", [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    http_response_code(500);
}

