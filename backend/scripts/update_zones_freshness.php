<?php
/**
 * Script cron pour mettre à jour la fraîcheur des zones
 * 
 * Évite le piège du "faux positif"
 * Dégrade visuellement les zones inactives
 * 
 * Usage: php backend/scripts/update_zones_freshness.php
 * Recommandé: Exécuter toutes les heures via cron
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../config/load_env.php';

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/ZoneFreshnessService.php';

try {
    echo "🔄 Mise à jour de la fraîcheur des zones...\n\n";
    
    $zoneFreshnessService = new ZoneFreshnessService();
    $updated = $zoneFreshnessService->updateAllZonesFreshness();
    
    echo "✅ $updated zones mises à jour\n";
    
    // Afficher statistiques
    $db = Database::getInstance();
    $stats = $db->fetchOne(
        "SELECT 
            COUNT(*) as total,
            SUM(CASE WHEN freshness_score >= 0.8 THEN 1 ELSE 0 END) as fresh,
            SUM(CASE WHEN freshness_score >= 0.2 AND freshness_score < 0.8 THEN 1 ELSE 0 END) as medium,
            SUM(CASE WHEN freshness_score < 0.2 THEN 1 ELSE 0 END) as stale
         FROM city_walk_zones"
    );
    
    echo "\n📊 Statistiques :\n";
    echo "   - Total zones : {$stats['total']}\n";
    echo "   - Fraîches (≥0.8) : {$stats['fresh']}\n";
    echo "   - Moyennes (0.2-0.8) : {$stats['medium']}\n";
    echo "   - Inactives (<0.2) : {$stats['stale']}\n";
    
} catch (Exception $e) {
    echo "❌ Erreur : " . $e->getMessage() . "\n";
    if (class_exists('Logger')) {
        Logger::error('update_zones_freshness - Erreur', [
            'error' => $e->getMessage(),
            'trace' => $e->getTraceAsString()
        ]);
    }
    exit(1);
}
