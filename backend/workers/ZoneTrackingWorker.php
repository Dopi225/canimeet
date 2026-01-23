<?php

/**
 * 🔥 PHASE 2: ZoneTrackingWorker
 * 
 * Worker en arrière-plan pour traiter la queue de points GPS
 * S'exécute périodiquement (cron job ou queue worker)
 * 
 * Usage:
 * - Cron: toutes les 5 minutes (voir ligne de commande ci-dessous)
 * - Ou via queue system (RabbitMQ, Redis, etc.)
 * 
 * RÈGLES STRICTES :
 * - Traite les points par batch
 * - Supprime les points traités après 24h (privacy)
 * - Ne bloque JAMAIS, même en cas d'erreur
 * 
 * Exemple cron: 0,5,10,15,20,25,30,35,40,45,50,55 * * * * php backend/workers/ZoneTrackingWorker.php
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/ZoneTrackingService.php';

// 🔥 PHASE 2: Configuration
$batchSize = isset($argv[1]) ? (int)$argv[1] : 100; // Taille du batch (défaut: 100)
$maxIterations = isset($argv[2]) ? (int)$argv[2] : 10; // Nombre max d'itérations (défaut: 10)

echo "🔥 ZoneTrackingWorker démarré\n";
echo "   Batch size: {$batchSize}\n";
echo "   Max iterations: {$maxIterations}\n\n";

try {
    $zoneTracking = new ZoneTrackingService();
    $totalProcessed = 0;
    $iterations = 0;
    
    // Traiter la queue jusqu'à ce qu'elle soit vide ou max iterations atteint
    while ($iterations < $maxIterations) {
        $processed = $zoneTracking->processQueue($batchSize);
        $totalProcessed += $processed;
        
        if ($processed === 0) {
            // Plus de points à traiter
            break;
        }
        
        $iterations++;
        echo "   Itération {$iterations}: {$processed} points traités\n";
        
        // Petite pause entre les itérations pour ne pas surcharger la DB
        usleep(100000); // 100ms
    }
    
    echo "\n✅ Traitement terminé\n";
    echo "   Total traité: {$totalProcessed} points\n";
    echo "   Itérations: {$iterations}\n";
    
} catch (Exception $e) {
    echo "\n❌ Erreur fatale: " . $e->getMessage() . "\n";
    Logger::error('ZoneTrackingWorker: Erreur fatale', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    exit(1);
}
