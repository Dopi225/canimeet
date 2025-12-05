<?php
/**
 * Test de performance MemoryCache - Doit être < 5ms
 * 
 * Usage: php backend/test-performance-cache.php
 */

require_once __DIR__ . '/core/MemoryCache.php';

echo "🚀 Test de performance MemoryCache (objectif: < 5ms)\n\n";

// Test 1: GET simple
echo "1️⃣  Test GET simple...\n";
$iterations = 10000;
$start = microtime(true);

MemoryCache::set('test_key', 'test_value', 60);
for ($i = 0; $i < $iterations; $i++) {
    MemoryCache::get('test_key');
}

$end = microtime(true);
$duration = ($end - $start) * 1000; // en millisecondes
$avg = $duration / $iterations;

echo "   📊 $iterations GET en " . round($duration, 2) . "ms\n";
echo "   📊 Moyenne: " . round($avg, 4) . "ms par GET\n";

if ($avg < 0.001) {
    echo "   ✅ Performance EXCELLENTE (< 0.001ms) !\n";
} elseif ($avg < 0.005) {
    echo "   ✅ Performance TRÈS BONNE (< 0.005ms) !\n";
} elseif ($avg < 0.01) {
    echo "   ✅ Performance BONNE (< 0.01ms) !\n";
} else {
    echo "   ⚠️  Performance acceptable mais pourrait être améliorée\n";
}

echo "\n";

// Test 2: SET simple
echo "2️⃣  Test SET simple...\n";
$start = microtime(true);

for ($i = 0; $i < $iterations; $i++) {
    MemoryCache::set("test_key_$i", "test_value_$i", 60);
}

$end = microtime(true);
$duration = ($end - $start) * 1000;
$avg = $duration / $iterations;

echo "   📊 $iterations SET en " . round($duration, 2) . "ms\n";
echo "   📊 Moyenne: " . round($avg, 4) . "ms par SET\n";

if ($avg < 0.001) {
    echo "   ✅ Performance EXCELLENTE (< 0.001ms) !\n";
} elseif ($avg < 0.005) {
    echo "   ✅ Performance TRÈS BONNE (< 0.005ms) !\n";
} elseif ($avg < 0.01) {
    echo "   ✅ Performance BONNE (< 0.01ms) !\n";
} else {
    echo "   ⚠️  Performance acceptable mais pourrait être améliorée\n";
}

echo "\n";

// Test 3: GET + SET combiné (scénario réel)
echo "3️⃣  Test GET + SET combiné (scénario réel)...\n";
$start = microtime(true);

for ($i = 0; $i < $iterations; $i++) {
    MemoryCache::set("key_$i", ["data" => "value_$i", "timestamp" => time()], 60);
    $value = MemoryCache::get("key_$i");
}

$end = microtime(true);
$duration = ($end - $start) * 1000;
$avg = $duration / ($iterations * 2); // GET + SET

echo "   📊 $iterations opérations (GET + SET) en " . round($duration, 2) . "ms\n";
echo "   📊 Moyenne: " . round($avg, 4) . "ms par opération\n";

if ($avg < 0.001) {
    echo "   ✅ Performance EXCELLENTE (< 0.001ms) !\n";
} elseif ($avg < 0.005) {
    echo "   ✅ Performance TRÈS BONNE (< 0.005ms) !\n";
} elseif ($avg < 0.01) {
    echo "   ✅ Performance BONNE (< 0.01ms) !\n";
} else {
    echo "   ⚠️  Performance acceptable mais pourrait être améliorée\n";
}

echo "\n";

// Test 4: Latence totale (GET avec vérification TTL)
echo "4️⃣  Test latence totale (GET avec TTL)...\n";
$start = microtime(true);

MemoryCache::set('ttl_test', 'value', 1);
for ($i = 0; $i < $iterations; $i++) {
    MemoryCache::get('ttl_test');
}

$end = microtime(true);
$duration = ($end - $start) * 1000;
$avg = $duration / $iterations;

echo "   📊 $iterations GET avec vérification TTL en " . round($duration, 2) . "ms\n";
echo "   📊 Moyenne: " . round($avg, 4) . "ms par GET\n";

if ($avg < 0.005) {
    echo "   ✅ Latence EXCELLENTE (< 0.005ms) - Objectif < 5ms atteint !\n";
} elseif ($avg < 0.01) {
    echo "   ✅ Latence TRÈS BONNE (< 0.01ms) - Objectif < 5ms atteint !\n";
} elseif ($avg < 0.05) {
    echo "   ✅ Latence BONNE (< 0.05ms) - Objectif < 5ms atteint !\n";
} else {
    echo "   ⚠️  Latence: " . round($avg, 4) . "ms\n";
}

echo "\n";
echo "✅ Tests terminés !\n";
echo "📊 Objectif: < 5ms par opération\n";
echo "🎯 Résultat: " . ($avg < 0.005 ? "✅ ATTEINT" : "⚠️  À vérifier") . "\n";

