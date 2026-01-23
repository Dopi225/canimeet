<?php

/**
 * 🔥 PHASE 3: ZoneValidationWorker
 * 
 * Worker pour validation silencieuse des zones
 * Compare anciennes vs nouvelles zones, génère métriques
 * 
 * Usage:
 * - Cron: 0 * * * * php backend/workers/ZoneValidationWorker.php (toutes les heures)
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/ZoneValidationService.php';

echo "🔥 ZoneValidationWorker démarré\n\n";

try {
    $validationService = new ZoneValidationService();
    
    // 1. Comparer les zones
    echo "📊 Comparaison zones...\n";
    $comparison = $validationService->compareZones();
    
    if (isset($comparison['error'])) {
        echo "   ❌ Erreur: {$comparison['error']}\n";
    } else {
        echo "   ✅ Comparaison terminée\n";
        echo "   - Ancien système: {$comparison['old_system']['total_zones']} zones\n";
        echo "   - Nouveau système: {$comparison['new_system']['total_zones']} zones\n";
        echo "   - Anomalies: " . count($comparison['anomalies']) . "\n";
        
        if (!empty($comparison['anomalies'])) {
            echo "\n   ⚠️  Anomalies détectées:\n";
            foreach ($comparison['anomalies'] as $anomaly) {
                echo "      - [{$anomaly['severity']}] {$anomaly['message']}\n";
            }
        }
    }
    
    // 2. Générer les métriques
    echo "\n📈 Génération métriques...\n";
    $metrics = $validationService->getMetrics();
    
    if (!empty($metrics)) {
        echo "   ✅ Métriques générées\n";
        echo "   - Zones totales: {$metrics['zones']['total']}\n";
        echo "   - Zones avec activité: {$metrics['zones']['with_activity']}\n";
        echo "   - Activités totales: {$metrics['activities']['total']}\n";
        echo "   - Activités actives: {$metrics['activities']['active']}\n";
        echo "   - Habitudes: {$metrics['habits']['total']}\n";
        echo "   - Queue en attente: {$metrics['queue']['pending']}\n";
        echo "   - Queue traitée: {$metrics['queue']['processed']}\n";
    }
    
    echo "\n✅ Validation terminée\n";
    
} catch (Exception $e) {
    echo "\n❌ Erreur fatale: " . $e->getMessage() . "\n";
    Logger::error('ZoneValidationWorker: Erreur fatale', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    exit(1);
}
