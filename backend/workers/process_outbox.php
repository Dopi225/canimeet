<?php
/**
 * Worker pour traiter les événements de l'outbox
 * 
 * Ce script doit être exécuté en continu (cron ou process manager)
 * pour traiter les événements en attente dans event_outbox.
 * 
 * Usage:
 *   - Cron: toutes les 5 minutes: php backend/workers/process_outbox.php
 *   - Continu: php backend/workers/process_outbox.php --daemon
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/EventOutboxService.php';

$daemon = in_array('--daemon', $argv);

echo "🔄 Worker Event Outbox démarré\n";
if ($daemon) {
    echo "   Mode: daemon (continu)\n";
} else {
    echo "   Mode: one-shot\n";
}
echo "\n";

$processedTotal = 0;
$failedTotal = 0;

do {
    try {
        $result = EventOutboxService::processPending(50);
        
        $processed = $result['processed'] ?? 0;
        $failed = $result['failed'] ?? 0;
        
        $processedTotal += $processed;
        $failedTotal += $failed;
        
        if ($processed > 0 || $failed > 0) {
            echo date('Y-m-d H:i:s') . " - Traités: {$processed}, Échecs: {$failed}\n";
        }
        
        // Retry les événements échoués
        if ($failed > 0) {
            $retryResult = EventOutboxService::retryFailed(3);
            $retried = $retryResult['retried'] ?? 0;
            if ($retried > 0) {
                echo date('Y-m-d H:i:s') . " - Retry: {$retried} événements\n";
            }
        }
        
        if ($daemon) {
            sleep(5); // Attendre 5 secondes avant le prochain cycle
        }
        
    } catch (Exception $e) {
        Logger::error('Worker outbox error', [
            'error' => $e->getMessage(),
            'trace' => $e->getTraceAsString()
        ]);
        echo "❌ Erreur: " . $e->getMessage() . "\n";
        
        if ($daemon) {
            sleep(10); // Attendre plus longtemps en cas d'erreur
        } else {
            break;
        }
    }
    
} while ($daemon);

if (!$daemon) {
    echo "\n📊 Résumé:\n";
    echo "   ✅ Traités: {$processedTotal}\n";
    echo "   ❌ Échecs: {$failedTotal}\n";
    echo "\n✅ Worker terminé\n";
}

