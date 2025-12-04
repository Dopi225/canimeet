<?php
/**
 * Test complet de config.php avec gestion d'erreurs
 * Usage: php scripts/test_config_complete.php
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);

echo "=========================================\n";
echo "TEST COMPLET DE CONFIG.PHP\n";
echo "=========================================\n\n";

$errors = [];

// Test 1: Charger load_env.php
echo "[1] Chargement de load_env.php...\n";
try {
    require_once __DIR__ . '/../backend/config/load_env.php';
    echo "  ✓ load_env.php chargé\n\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n\n";
    $errors[] = "load_env.php: " . $e->getMessage();
}

// Test 2: Charger config.php
echo "[2] Chargement de config.php...\n";
try {
    $config = require __DIR__ . '/../backend/config/config.php';
    
    if (!is_array($config)) {
        echo "  ✗ config.php ne retourne pas un tableau\n\n";
        $errors[] = "config.php ne retourne pas un tableau";
    } else {
        echo "  ✓ config.php chargé (retourne un tableau)\n\n";
        
        // Test 3: Vérifier les valeurs critiques
        echo "[3] Vérification des valeurs critiques...\n";
        
        $critical = [
            'database.host' => $config['database']['host'] ?? null,
            'database.dbname' => $config['database']['dbname'] ?? null,
            'database.username' => $config['database']['username'] ?? null,
            'database.password' => $config['database']['password'] ?? null,
            'jwt.secret' => $config['jwt']['secret'] ?? null,
            'environment' => $config['environment'] ?? null
        ];
        
        foreach ($critical as $key => $value) {
            if ($value === null || $value === '') {
                echo "  ⚠ $key: NULL ou vide\n";
                $errors[] = "$key est NULL ou vide";
            } else {
                $displayValue = $key === 'database.password' || $key === 'jwt.secret' 
                    ? str_repeat('*', min(strlen($value), 10)) 
                    : $value;
                echo "  ✓ $key: $displayValue\n";
            }
        }
        echo "\n";
    }
} catch (Exception $e) {
    echo "  ✗ Exception: " . $e->getMessage() . "\n";
    echo "    Fichier: " . $e->getFile() . "\n";
    echo "    Ligne: " . $e->getLine() . "\n\n";
    $errors[] = "config.php Exception: " . $e->getMessage();
} catch (Error $e) {
    echo "  ✗ Erreur fatale: " . $e->getMessage() . "\n";
    echo "    Fichier: " . $e->getFile() . "\n";
    echo "    Ligne: " . $e->getLine() . "\n\n";
    $errors[] = "config.php Error: " . $e->getMessage();
}

// Résumé
echo "=========================================\n";
echo "RÉSUMÉ\n";
echo "=========================================\n";

if (empty($errors)) {
    echo "✓ TOUS LES TESTS PASSÉS\n";
    echo "\nconfig.php fonctionne correctement.\n";
    exit(0);
} else {
    echo "✗ ERREURS DÉTECTÉES:\n\n";
    foreach ($errors as $error) {
        echo "  - $error\n";
    }
    echo "\nCes erreurs doivent être corrigées.\n";
    exit(1);
}

