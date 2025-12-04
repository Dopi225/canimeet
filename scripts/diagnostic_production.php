<?php
/**
 * Script de diagnostic production
 * Collecte les logs et identifie les erreurs 500
 * Usage: php scripts/diagnostic_production.php
 */

error_reporting(E_ALL);
ini_set('display_errors', 0);

$timestamp = date('Y-m-d_H-i-s');
$reportFile = "backups/diagnostic_report_{$timestamp}.txt";
$errors = [];
$warnings = [];

function logMessage($message, $level = 'INFO') {
    global $reportFile;
    $timestamp = date('Y-m-d H:i:s');
    $log = "[$timestamp] [$level] $message\n";
    echo $log;
    file_put_contents($reportFile, $log, FILE_APPEND);
}

function checkFile($path, $description) {
    if (!file_exists($path)) {
        return ["error" => "$description non trouvé: $path"];
    }
    if (!is_readable($path)) {
        return ["warning" => "$description non lisible: $path"];
    }
    return null;
}

// Créer le dossier backups si nécessaire
if (!is_dir('backups')) {
    mkdir('backups', 0755, true);
}

logMessage("=========================================");
logMessage("DIAGNOSTIC PRODUCTION - DÉBUT");
logMessage("=========================================");

// 1. Vérifier les fichiers critiques
logMessage("1. Vérification des fichiers critiques...");
$criticalFiles = [
    'backend/public/index.php' => 'Point d\'entrée principal',
    'backend/config/config.php' => 'Configuration',
    'backend/core/Database.php' => 'Classe Database',
    'backend/core/Response.php' => 'Classe Response',
    'backend/controllers/AuthController.php' => 'Contrôleur Auth',
    'backend/controllers/CaptchaController.php' => 'Contrôleur Captcha'
];

foreach ($criticalFiles as $file => $desc) {
    $result = checkFile($file, $desc);
    if ($result) {
        if (isset($result['error'])) {
            $errors[] = $result['error'];
            logMessage($result['error'], 'ERROR');
        } else {
            $warnings[] = $result['warning'];
            logMessage($result['warning'], 'WARNING');
        }
    } else {
        logMessage("✓ $desc: OK");
    }
}

// 2. Vérifier les variables d'environnement
logMessage("\n2. Vérification des variables d'environnement...");
require_once __DIR__ . '/../backend/config/load_env.php';

// Charger config une seule fois
$configPath = __DIR__ . '/../backend/config/config.php';
if (!function_exists('getRequiredEnv')) {
    require_once $configPath;
}

$requiredEnv = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS', 'JWT_SECRET'];
foreach ($requiredEnv as $key) {
    $value = $_ENV[$key] ?? null;
    if (empty($value)) {
        $errors[] = "Variable d'environnement manquante: $key";
        logMessage("✗ $key: MANQUANT", 'ERROR');
    } else {
        logMessage("✓ $key: défini (" . strlen($value) . " caractères)");
    }
}

// 3. Vérifier la connexion à la base de données
logMessage("\n3. Test de connexion à la base de données...");
try {
    // Test direct de connexion PDO pour éviter les conflits de chargement
    $dbHost = $_ENV['DB_HOST'] ?? 'localhost';
    $dbName = $_ENV['DB_NAME'] ?? '';
    $dbUser = $_ENV['DB_USER'] ?? '';
    $dbPass = $_ENV['DB_PASS'] ?? '';
    
    if (empty($dbHost) || empty($dbName) || empty($dbUser)) {
        throw new Exception('Database credentials incomplete');
    }
    
    $dsn = "mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4";
    $pdo = new PDO($dsn, $dbUser, $dbPass, [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 5
    ]);
    $pdo->query("SELECT 1");
    logMessage("✓ Connexion DB: OK");
} catch (Exception $e) {
    $errors[] = "Erreur de connexion DB: " . $e->getMessage();
    logMessage("✗ Connexion DB: ÉCHEC - " . $e->getMessage(), 'ERROR');
}

// 4. Analyser les logs récents
logMessage("\n4. Analyse des logs récents...");
$logFiles = [
    'backend/logs/' . date('Y-m-d') . '.log',
    '2025-12-03.log'
];

foreach ($logFiles as $logFile) {
    if (file_exists($logFile)) {
        logMessage("Analyse de: $logFile");
        $content = file_get_contents($logFile);
        
        // Chercher les erreurs 500
        preg_match_all('/\[ERROR\].*?500|Fatal|Exception.*?500/i', $content, $matches);
        if (!empty($matches[0])) {
            $errorCount = count($matches[0]);
            logMessage("  → Trouvé $errorCount erreur(s) 500", 'WARNING');
            $warnings[] = "$errorCount erreur(s) 500 dans $logFile";
        }
        
        // Chercher les exceptions
        preg_match_all('/Exception.*?\[(.*?)\]/', $content, $exceptionMatches);
        if (!empty($exceptionMatches[0])) {
            $exceptionCount = count($exceptionMatches[0]);
            logMessage("  → Trouvé $exceptionCount exception(s)", 'WARNING');
        }
    } else {
        logMessage("  ⚠ Fichier de log non trouvé: $logFile", 'WARNING');
    }
}

// 5. Vérifier les permissions
logMessage("\n5. Vérification des permissions...");
$writableDirs = [
    'backend/logs' => 'Dossier de logs',
    'backend/cache' => 'Dossier de cache',
    'backend/public/uploads' => 'Dossier d\'uploads'
];

foreach ($writableDirs as $dir => $desc) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    if (is_writable($dir)) {
        logMessage("✓ $desc: accessible en écriture");
    } else {
        $errors[] = "$desc non accessible en écriture: $dir";
        logMessage("✗ $desc: NON accessible en écriture", 'ERROR');
    }
}

// 6. Tester les endpoints critiques
logMessage("\n6. Test des endpoints critiques...");
$endpoints = [
    '/api/auth/login' => 'POST',
    '/api/captcha/check' => 'GET',
    '/api/healthz' => 'GET'
];

// Note: Les tests d'endpoints nécessitent un serveur web actif
// Cette partie peut être exécutée manuellement

// 7. Résumé
logMessage("\n=========================================");
logMessage("RÉSUMÉ DU DIAGNOSTIC");
logMessage("=========================================");
logMessage("Erreurs critiques: " . count($errors));
logMessage("Avertissements: " . count($warnings));

if (!empty($errors)) {
    logMessage("\nERREURS CRITIQUES:", 'ERROR');
    foreach ($errors as $error) {
        logMessage("  - $error", 'ERROR');
    }
}

if (!empty($warnings)) {
    logMessage("\nAVERTISSEMENTS:", 'WARNING');
    foreach ($warnings as $warning) {
        logMessage("  - $warning", 'WARNING');
    }
}

logMessage("\nRapport sauvegardé dans: $reportFile");
logMessage("=========================================");
logMessage("DIAGNOSTIC TERMINÉ");
logMessage("=========================================");

exit(count($errors) > 0 ? 1 : 0);

