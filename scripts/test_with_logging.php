<?php
/**
 * Script de test avec logging détaillé
 * Simule une requête et capture toutes les erreurs
 * Usage: php scripts/test_with_logging.php
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

echo "=========================================\n";
echo "TEST AVEC LOGGING DÉTAILLÉ\n";
echo "=========================================\n\n";

// Simuler l'environnement d'une requête
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['REQUEST_URI'] = '/api/healthz';
$_SERVER['HTTP_HOST'] = 'mattingmatch.simacogroup.com';
$_SERVER['HTTPS'] = 'on';

echo "[1] Test du chargement de load_env.php...\n";
try {
    require_once __DIR__ . '/../backend/config/load_env.php';
    echo "  ✓ load_env.php chargé\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n[2] Test du chargement de config.php...\n";
try {
    $config = require __DIR__ . '/../backend/config/config.php';
    echo "  ✓ config.php chargé\n";
    echo "  DB Host: " . ($config['database']['host'] ?? 'N/A') . "\n";
    echo "  DB Name: " . ($config['database']['dbname'] ?? 'N/A') . "\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    echo "  Fichier: " . $e->getFile() . "\n";
    echo "  Ligne: " . $e->getLine() . "\n";
    exit(1);
}

echo "\n[3] Test du chargement de Database.php...\n";
try {
    require_once __DIR__ . '/../backend/core/Database.php';
    echo "  ✓ Database.php chargé\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n[4] Test de la connexion DB...\n";
try {
    $db = Database::getInstance();
    $result = $db->query("SELECT 1");
    echo "  ✓ Connexion DB OK\n";
} catch (Exception $e) {
    echo "  ✗ Erreur DB: " . $e->getMessage() . "\n";
    echo "  Code: " . $e->getCode() . "\n";
    exit(1);
}

echo "\n[5] Test du chargement de Logger.php...\n";
try {
    require_once __DIR__ . '/../backend/core/Logger.php';
    Logger::init();
    echo "  ✓ Logger initialisé\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n[6] Test du chargement de Response.php...\n";
try {
    require_once __DIR__ . '/../backend/core/Response.php';
    echo "  ✓ Response.php chargé\n";
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n[7] Test du chargement de index.php (simulation)...\n";
try {
    // Ne pas exécuter complètement, juste vérifier les requires
    $indexContent = file_get_contents(__DIR__ . '/../backend/public/index.php');
    
    // Vérifier que tous les requires sont présents
    $requiredFiles = [
        'core/Database.php',
        'core/JWT.php',
        'core/Router.php',
        'core/Middleware.php',
        'core/Response.php',
        'core/Validator.php',
        'core/FileUpload.php',
        'core/Logger.php'
    ];
    
    $allOk = true;
    foreach ($requiredFiles as $file) {
        $fullPath = __DIR__ . '/../backend/' . $file;
        if (file_exists($fullPath)) {
            echo "  ✓ $file\n";
        } else {
            echo "  ✗ $file: MANQUANT\n";
            $allOk = false;
        }
    }
    
    if ($allOk) {
        echo "  ✓ Tous les fichiers requis sont présents\n";
    }
} catch (Exception $e) {
    echo "  ✗ Erreur: " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n=========================================\n";
echo "TOUS LES TESTS PASSÉS\n";
echo "=========================================\n";
echo "\nSi les erreurs 500 persistent, elles peuvent venir de:\n";
echo "1. Problème de routage (Router.php)\n";
echo "2. Problème dans un contrôleur spécifique\n";
echo "3. Problème dans un middleware\n";
echo "4. Problème de configuration Apache/Nginx\n";
echo "\nTester un endpoint directement:\n";
echo "  curl -v https://mattingmatch.simacogroup.com/api/healthz\n";
echo "=========================================\n";

