<?php
/**
 * Script de test pour vérifier les endpoints API
 * À supprimer après diagnostic
 */

@require_once __DIR__ . '/../config/load_env.php';
$isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
if ($isProduction) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

error_reporting(E_ALL);
ini_set('display_errors', '1');

header('Content-Type: text/plain; charset=utf-8');

echo "=== TEST API ENDPOINTS ===\n\n";

// Charger l'environnement
require_once __DIR__ . '/../config/load_env.php';
require_once __DIR__ . '/../config/config.php';

// Simuler une requête authentifiée
$_SERVER['REQUEST_METHOD'] = 'GET';
$_SERVER['HTTP_AUTHORIZATION'] = 'Bearer test_token'; // Vous devrez mettre un vrai token

// Test 1: Vérifier la connexion DB
echo "1. Test connexion DB...\n";
try {
    $db = Database::getInstance();
    $result = $db->fetchOne("SELECT 1 as test");
    echo "   ✓ Connexion DB OK\n";
} catch (Exception $e) {
    echo "   ✗ ERREUR DB: " . $e->getMessage() . "\n";
    exit;
}

// Test 2: Test PetController::getAll avec user_id
echo "\n2. Test PetController::getAll avec user_id=1...\n";
try {
    $_GET['user_id'] = 1;
    $_GET['page'] = 1;
    $_GET['limit'] = 20;
    
    // Simuler l'utilisateur connecté
    $GLOBALS['current_user_id'] = 1;
    
    $controller = new PetController();
    ob_start();
    $controller->getAll([]);
    $output = ob_get_clean();
    
    if (!empty($output)) {
        echo "   ⚠ Sortie: " . substr($output, 0, 200) . "\n";
    } else {
        echo "   ✓ PetController::getAll OK (pas d'erreur visible)\n";
    }
} catch (Exception $e) {
    echo "   ✗ ERREUR: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
    echo "   Trace: " . substr($e->getTraceAsString(), 0, 500) . "\n";
} catch (Error $e) {
    echo "   ✗ ERREUR FATALE: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
}

// Test 3: Test PetController::getAll sans user_id (liste vide possible)
echo "\n3. Test PetController::getAll sans user_id (liste vide possible)...\n";
try {
    unset($_GET['user_id']);
    $_GET['page'] = 1;
    $_GET['limit'] = 20;
    
    $controller = new PetController();
    ob_start();
    $controller->getAll([]);
    $output = ob_get_clean();
    
    if (!empty($output)) {
        echo "   ⚠ Sortie: " . substr($output, 0, 200) . "\n";
    } else {
        echo "   ✓ PetController::getAll OK (pas d'erreur visible)\n";
    }
} catch (Exception $e) {
    echo "   ✗ ERREUR: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
} catch (Error $e) {
    echo "   ✗ ERREUR FATALE: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
}

// Test 4: Test ActivityController::getAll
echo "\n4. Test ActivityController::getAll...\n";
try {
    $_GET['page'] = 1;
    $_GET['limit'] = 20;
    
    $controller = new ActivityController();
    ob_start();
    $controller->getAll([]);
    $output = ob_get_clean();
    
    if (!empty($output)) {
        echo "   ⚠ Sortie: " . substr($output, 0, 200) . "\n";
    } else {
        echo "   ✓ ActivityController::getAll OK (pas d'erreur visible)\n";
    }
} catch (Exception $e) {
    echo "   ✗ ERREUR: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
} catch (Error $e) {
    echo "   ✗ ERREUR FATALE: " . $e->getMessage() . "\n";
    echo "   Fichier: " . $e->getFile() . "\n";
    echo "   Ligne: " . $e->getLine() . "\n";
}

echo "\n=== FIN TEST ===\n";

