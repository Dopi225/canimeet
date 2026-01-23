<?php

/**
 * 🔥 Script d'initialisation des feature flags pour zone tracking
 * 
 * À exécuter après la migration 008
 * Usage: php backend/scripts/init_zone_tracking_flags.php
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../config/load_env.php';

// 🔥 FIX PROD : Afficher l'environnement détecté pour debug
$detectedEnv = $_ENV['APP_ENV'] ?? 'non défini';
$isLocal = (
    ($_ENV['APP_ENV'] ?? '') !== 'production' &&
    (getenv('APP_ENV') ?: '') !== 'production'
);
echo "🔍 Environnement détecté: " . ($isLocal ? 'DEVELOPPEMENT' : 'PRODUCTION') . " (APP_ENV=$detectedEnv)\n";
echo "📁 Recherche des fichiers .env dans:\n";
echo "   - " . __DIR__ . '/../config/.env' . " (" . (file_exists(__DIR__ . '/../config/.env') ? '✅' : '❌') . ")\n";
echo "   - " . __DIR__ . '/../.env' . " (" . (file_exists(__DIR__ . '/../.env') ? '✅' : '❌') . ")\n";
echo "   - " . __DIR__ . '/../../.env' . " (" . (file_exists(__DIR__ . '/../../.env') ? '✅' : '❌') . ")\n\n";

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/FeatureFlagsService.php';

echo "🔥 Initialisation des feature flags zone tracking\n\n";

try {
    $featureFlags = new FeatureFlagsService();
    
    // 🔥 PHASE 4 AUTOMATIQUE : Activer toutes les phases automatiquement
    // Phase 1: Tracking enabled (ACTIVÉ automatiquement)
    $featureFlags->setFlag(
        'zone_tracking_enabled',
        true,
        100,
        [],
        ['description' => 'Activer le tracking de zones (Phase 1: ACTIVÉ automatiquement)', 'phase' => 1]
    );
    echo "✅ zone_tracking_enabled créé et ACTIVÉ\n";
    
    // Phase 2: Double écriture (ACTIVÉ automatiquement)
    $featureFlags->setFlag(
        'zone_tracking_double_write',
        true,
        100,
        [],
        ['description' => 'Double écriture sécurisée (Phase 2: ACTIVÉ automatiquement)', 'phase' => 2]
    );
    echo "✅ zone_tracking_double_write créé et ACTIVÉ\n";
    
    // Phase 3: Validation (ACTIVÉ automatiquement)
    $featureFlags->setFlag(
        'zone_tracking_validation',
        true,
        100,
        [],
        ['description' => 'Validation silencieuse (Phase 3: ACTIVÉ automatiquement)', 'phase' => 3]
    );
    echo "✅ zone_tracking_validation créé et ACTIVÉ\n";
    
    // Phase 4: Display (ACTIVÉ automatiquement)
    $featureFlags->setFlag(
        'zone_tracking_display',
        true,
        100,
        [],
        ['description' => 'Affichage zones sur carte (Phase 4: ACTIVÉ automatiquement)', 'phase' => 4]
    );
    echo "✅ zone_tracking_display créé et ACTIVÉ\n";
    
    // Configuration (toujours activé)
    $featureFlags->setFlag(
        'zone_tracking_config',
        true,
        100,
        [],
        [
            'min_cell_size_meters' => 200,
            'max_speed_ms' => 5.0,
            'description' => 'Configuration zones (toujours activé)'
        ]
    );
    echo "✅ zone_tracking_config créé\n";
    
    echo "\n✅ Tous les feature flags ont été initialisés et ACTIVÉS automatiquement\n";
    echo "\n📋 État actuel (PHASE 4 AUTOMATIQUE):\n";
    echo "   ✅ zone_tracking_enabled: ACTIVÉ (Phase 1)\n";
    echo "   ✅ zone_tracking_double_write: ACTIVÉ (Phase 2)\n";
    echo "   ✅ zone_tracking_validation: ACTIVÉ (Phase 3)\n";
    echo "   ✅ zone_tracking_display: ACTIVÉ (Phase 4)\n";
    echo "   ✅ zone_tracking_config: ACTIVÉ (Configuration)\n";
    echo "\n🎉 Le système de zones est maintenant pleinement opérationnel !\n";
    
} catch (Exception $e) {
    echo "\n❌ Erreur: " . $e->getMessage() . "\n";
    Logger::error('init_zone_tracking_flags: Erreur', [
        'error' => $e->getMessage()
    ]);
    exit(1);
}
