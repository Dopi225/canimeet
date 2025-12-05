<?php
/**
 * Script de test pour vérifier que Redis/Predis fonctionne
 * 
 * Usage: php backend/test-redis.php
 */

// Charger l'autoloader Composer
if (file_exists(__DIR__ . '/vendor/autoload.php')) {
    require_once __DIR__ . '/vendor/autoload.php';
} else {
    echo "❌ Erreur: vendor/autoload.php non trouvé\n";
    echo "   Exécutez: composer install\n";
    exit(1);
}

// Charger la configuration
require_once __DIR__ . '/core/RedisCacheManager.php';
require_once __DIR__ . '/core/Logger.php';

echo "🔍 Test de connexion Redis...\n\n";

try {
    // Test direct avec Predis
    echo "1️⃣  Test Predis direct...\n";
    $client = new Predis\Client([
        'scheme' => 'tcp',
        'host'   => '127.0.0.1',
        'port'   => 6379,
        'timeout' => 1,
    ]);
    
    $client->set('test_predis', 'OK', 'EX', 10);
    $value = $client->get('test_predis');
    
    if ($value === 'OK') {
        echo "   ✅ Predis fonctionne !\n";
    } else {
        echo "   ⚠️  Predis répond mais valeur incorrecte: $value\n";
    }
} catch (Exception $e) {
    echo "   ❌ Erreur Predis: " . $e->getMessage() . "\n";
    echo "   ℹ️  Le système utilisera MemoryCache en fallback\n";
}

echo "\n";

try {
    // Test via RedisCacheManager
    echo "2️⃣  Test RedisCacheManager...\n";
    $manager = RedisCacheManager::getInstance();
    
    $result = $manager->set('test_manager', 'OK', 10);
    
    if ($result) {
        $value = $manager->get('test_manager');
        if ($value === 'OK') {
            echo "   ✅ RedisCacheManager fonctionne !\n";
        } else {
            echo "   ⚠️  RedisCacheManager répond mais valeur incorrecte: $value\n";
        }
    } else {
        echo "   ⚠️  Redis non disponible, fallback sur MemoryCache\n";
    }
} catch (Exception $e) {
    echo "   ❌ Erreur RedisCacheManager: " . $e->getMessage() . "\n";
}

echo "\n";

// Test de performance
echo "3️⃣  Test de performance...\n";
$iterations = 1000;
$start = microtime(true);

for ($i = 0; $i < $iterations; $i++) {
    $manager->set("perf_test_$i", "value_$i", 60);
    $manager->get("perf_test_$i");
}

$end = microtime(true);
$duration = ($end - $start) * 1000; // en millisecondes
$avg = $duration / ($iterations * 2); // get + set

echo "   📊 $iterations opérations (get + set) en " . round($duration, 2) . "ms\n";
echo "   📊 Moyenne: " . round($avg, 3) . "ms par opération\n";

if ($avg < 1) {
    echo "   ✅ Performance excellente !\n";
} elseif ($avg < 5) {
    echo "   ✅ Performance bonne !\n";
} else {
    echo "   ⚠️  Performance acceptable mais pourrait être améliorée\n";
}

echo "\n✅ Tests terminés !\n";

