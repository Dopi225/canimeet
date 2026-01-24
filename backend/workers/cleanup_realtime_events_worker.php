<?php
/**
 * Worker de nettoyage des événements temps réel (table realtime_events)
 *
 * Objectif:
 * - Conserver les événements suffisamment longtemps pour supporter les reconnexions et multi-clients
 * - Éviter une croissance infinie de la table
 *
 * À exécuter via cron (recommandé: toutes les 5 minutes), exemple:
 * cron: every 5 minutes -> php /path/to/backend/workers/cleanup_realtime_events_worker.php
 */

require_once __DIR__ . '/../config/load_env.php';
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/RealtimeService.php';

Logger::init();

echo "🧹 Cleanup realtime_events worker démarré\n";

try {
    $realtimeService = RealtimeService::getInstance();
    $realtimeService->cleanupOldEvents();

    echo "✅ Cleanup terminé\n";
    exit(0);
} catch (Exception $e) {
    Logger::error('Cleanup realtime_events worker failed', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    echo "❌ Erreur worker: " . $e->getMessage() . "\n";
    exit(1);
}

