<?php
/**
 * 🔥 Script d'initialisation complète pour développement
 * 
 * Exécute toutes les étapes nécessaires pour initialiser l'application en dev :
 * 1. Migrations
 * 2. Feature flags
 * 3. Seeding des zones
 * 4. Invalidation du cache
 * 
 * Usage: php backend/scripts/init_dev.php
 * 
 * ⚠️  Ce script est conçu pour le développement uniquement
 *     En production, exécuter les étapes manuellement avec les scripts individuels
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../config/load_env.php';

echo "🚀 Initialisation complète de l'application (DEV)\n";
echo "================================================\n\n";

$errors = [];
$steps = [];

// Étape 1 : Migrations
echo "📦 Étape 1/4 : Migrations de la base de données...\n";
try {
    $command = 'php ' . escapeshellarg(__DIR__ . '/../../database/migrate_all.php') . ' 2>&1';
    $output = [];
    $returnCode = 0;
    exec($command, $output, $returnCode);
    echo implode("\n", $output) . "\n";
    
    if ($returnCode === 0) {
        $steps[] = ['name' => 'Migrations', 'status' => 'success'];
    } else {
        throw new Exception("Script retourné avec le code $returnCode");
    }
    echo "\n";
} catch (Exception $e) {
    $errors[] = "Migrations: " . $e->getMessage();
    $steps[] = ['name' => 'Migrations', 'status' => 'error', 'error' => $e->getMessage()];
    echo "❌ Erreur lors des migrations: " . $e->getMessage() . "\n\n";
}

// Étape 2 : Feature flags
echo "🔥 Étape 2/4 : Initialisation des feature flags...\n";
try {
    // Exécuter le script via exec pour capturer la sortie
    $command = 'php ' . escapeshellarg(__DIR__ . '/init_zone_tracking_flags.php') . ' 2>&1';
    $output = [];
    $returnCode = 0;
    exec($command, $output, $returnCode);
    echo implode("\n", $output) . "\n";
    
    if ($returnCode === 0) {
        $steps[] = ['name' => 'Feature flags', 'status' => 'success'];
    } else {
        throw new Exception("Script retourné avec le code $returnCode");
    }
    echo "\n";
} catch (Exception $e) {
    $errors[] = "Feature flags: " . $e->getMessage();
    $steps[] = ['name' => 'Feature flags', 'status' => 'error', 'error' => $e->getMessage()];
    echo "❌ Erreur lors de l'initialisation des feature flags: " . $e->getMessage() . "\n\n";
}

// Étape 3 : Seeding des zones
echo "🌱 Étape 3/4 : Seeding des zones candidates...\n";
try {
    $command = 'php ' . escapeshellarg(__DIR__ . '/seed_city_walk_zones.php') . ' 2>&1';
    $output = [];
    $returnCode = 0;
    exec($command, $output, $returnCode);
    echo implode("\n", $output) . "\n";
    
    if ($returnCode === 0) {
        $steps[] = ['name' => 'Seeding zones', 'status' => 'success'];
    } else {
        throw new Exception("Script retourné avec le code $returnCode");
    }
    echo "\n";
} catch (Exception $e) {
    $errors[] = "Seeding zones: " . $e->getMessage();
    $steps[] = ['name' => 'Seeding zones', 'status' => 'error', 'error' => $e->getMessage()];
    echo "❌ Erreur lors du seeding: " . $e->getMessage() . "\n\n";
}

// Étape 4 : Invalidation du cache
echo "🔄 Étape 4/4 : Invalidation du cache de géocodage...\n";
try {
    $command = 'php ' . escapeshellarg(__DIR__ . '/clear_geocoding_cache.php') . ' 2>&1';
    $output = [];
    $returnCode = 0;
    exec($command, $output, $returnCode);
    echo implode("\n", $output) . "\n";
    
    if ($returnCode === 0) {
        $steps[] = ['name' => 'Cache', 'status' => 'success'];
    } else {
        throw new Exception("Script retourné avec le code $returnCode");
    }
    echo "\n";
} catch (Exception $e) {
    $errors[] = "Cache: " . $e->getMessage();
    $steps[] = ['name' => 'Cache', 'status' => 'error', 'error' => $e->getMessage()];
    echo "❌ Erreur lors de l'invalidation du cache: " . $e->getMessage() . "\n\n";
}

// Résumé
echo "================================================\n";
echo "📊 Résumé de l'initialisation\n";
echo "================================================\n\n";

foreach ($steps as $step) {
    $icon = $step['status'] === 'success' ? '✅' : '❌';
    echo "$icon {$step['name']}: {$step['status']}\n";
    if (isset($step['error'])) {
        echo "   Erreur: {$step['error']}\n";
    }
}

if (empty($errors)) {
    echo "\n🎉 Initialisation complète réussie !\n";
    echo "\n💡 Prochaines étapes :\n";
    echo "   - Vérifier que l'application fonctionne correctement\n";
    echo "   - Tester les fonctionnalités principales\n";
    echo "   - Vérifier les logs pour d'éventuels avertissements\n";
    exit(0);
} else {
    echo "\n⚠️  Initialisation terminée avec des erreurs\n";
    echo "\n❌ Erreurs rencontrées :\n";
    foreach ($errors as $error) {
        echo "   - $error\n";
    }
    echo "\n💡 Vérifiez les erreurs ci-dessus et réessayez si nécessaire\n";
    exit(1);
}
