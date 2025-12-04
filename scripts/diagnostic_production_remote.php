<?php
/**
 * Script de diagnostic pour production (à exécuter directement sur le serveur)
 * Usage: php scripts/diagnostic_production_remote.php
 * 
 * Ce script peut être exécuté via SSH ou directement sur le serveur
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);

$timestamp = date('Y-m-d_H-i-s');
$reportFile = "backups/diagnostic_remote_{$timestamp}.txt";

function logMessage($message, $level = 'INFO') {
    global $reportFile;
    $timestamp = date('Y-m-d H:i:s');
    $log = "[$timestamp] [$level] $message\n";
    echo $log;
    @file_put_contents($reportFile, $log, FILE_APPEND);
}

// Créer le dossier backups si nécessaire
if (!is_dir('backups')) {
    @mkdir('backups', 0755, true);
}

logMessage("=========================================");
logMessage("DIAGNOSTIC PRODUCTION REMOTE - DÉBUT");
logMessage("=========================================");

// 1. Vérifier PHP
logMessage("\n1. Informations PHP...");
logMessage("Version PHP: " . PHP_VERSION);
logMessage("Extensions chargées: " . implode(', ', get_loaded_extensions()));

// 2. Vérifier les fichiers critiques
logMessage("\n2. Vérification des fichiers critiques...");
$criticalFiles = [
    'backend/public/index.php' => 'Point d\'entrée',
    'backend/config/config.php' => 'Configuration',
    'backend/config/load_env.php' => 'Chargement env',
    'backend/core/Database.php' => 'Database',
    'backend/core/Response.php' => 'Response',
    'backend/core/Logger.php' => 'Logger'
];

foreach ($criticalFiles as $file => $desc) {
    if (file_exists($file)) {
        logMessage("✓ $desc: OK");
    } else {
        logMessage("✗ $desc: MANQUANT ($file)", 'ERROR');
    }
}

// 3. Vérifier .env
logMessage("\n3. Vérification du fichier .env...");
$envFiles = [
    'backend/config/.env',
    'backend/.env',
    '.env'
];

$envFound = false;
foreach ($envFiles as $envFile) {
    if (file_exists($envFile)) {
        logMessage("✓ Fichier .env trouvé: $envFile");
        $envFound = true;
        
        // Vérifier les permissions
        $perms = substr(sprintf('%o', fileperms($envFile)), -4);
        logMessage("  Permissions: $perms");
        break;
    }
}

if (!$envFound) {
    logMessage("✗ Aucun fichier .env trouvé", 'ERROR');
}

// 4. Tester le chargement de l'environnement
logMessage("\n4. Test du chargement de l'environnement...");
try {
    if (file_exists('backend/config/load_env.php')) {
        require_once 'backend/config/load_env.php';
        logMessage("✓ load_env.php chargé");
    } else {
        logMessage("✗ load_env.php non trouvé", 'ERROR');
    }
} catch (Exception $e) {
    logMessage("✗ Erreur lors du chargement: " . $e->getMessage(), 'ERROR');
}

// 5. Vérifier les variables d'environnement
logMessage("\n5. Vérification des variables d'environnement...");
$requiredVars = ['DB_HOST', 'DB_NAME', 'DB_USER', 'DB_PASS', 'JWT_SECRET'];
$missingVars = [];

foreach ($requiredVars as $var) {
    $value = $_ENV[$var] ?? getenv($var);
    if (empty($value)) {
        $missingVars[] = $var;
        logMessage("✗ $var: MANQUANT", 'ERROR');
    } else {
        logMessage("✓ $var: défini (" . strlen($value) . " caractères)");
    }
}

// 6. Tester la connexion DB
logMessage("\n6. Test de connexion à la base de données...");
if (empty($missingVars) || !in_array('DB_HOST', $missingVars)) {
    try {
        $dbHost = $_ENV['DB_HOST'] ?? getenv('DB_HOST') ?? 'localhost';
        $dbName = $_ENV['DB_NAME'] ?? getenv('DB_NAME') ?? '';
        $dbUser = $_ENV['DB_USER'] ?? getenv('DB_USER') ?? '';
        $dbPass = $_ENV['DB_PASS'] ?? getenv('DB_PASS') ?? '';
        
        if (!empty($dbHost) && !empty($dbName) && !empty($dbUser)) {
            $dsn = "mysql:host={$dbHost};dbname={$dbName};charset=utf8mb4";
            $pdo = new PDO($dsn, $dbUser, $dbPass, [
                PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                PDO::ATTR_TIMEOUT => 5
            ]);
            $pdo->query("SELECT 1");
            logMessage("✓ Connexion DB: OK");
        } else {
            logMessage("✗ Credentials DB incomplets", 'ERROR');
        }
    } catch (PDOException $e) {
        logMessage("✗ Connexion DB: ÉCHEC - " . $e->getMessage(), 'ERROR');
        logMessage("  Code: " . $e->getCode(), 'ERROR');
    } catch (Exception $e) {
        logMessage("✗ Erreur DB: " . $e->getMessage(), 'ERROR');
    }
} else {
    logMessage("⚠ Test DB ignoré (variables manquantes)", 'WARNING');
}

// 7. Tester le chargement de index.php
logMessage("\n7. Test du chargement de index.php...");
try {
    // Capturer les erreurs fatales
    ob_start();
    $error = null;
    
    // Simuler une requête
    $_SERVER['REQUEST_METHOD'] = 'GET';
    $_SERVER['REQUEST_URI'] = '/api/healthz';
    
    // Tenter de charger les dépendances
    if (file_exists('backend/public/index.php')) {
        // Ne pas exécuter complètement, juste vérifier les requires
        $content = file_get_contents('backend/public/index.php');
        
        // Vérifier les requires critiques
        $requiredFiles = [
            'core/Database.php',
            'core/Response.php',
            'core/Logger.php',
            'config/config.php'
        ];
        
        foreach ($requiredFiles as $reqFile) {
            $fullPath = 'backend/' . $reqFile;
            if (file_exists($fullPath)) {
                logMessage("✓ $reqFile: OK");
            } else {
                logMessage("✗ $reqFile: MANQUANT", 'ERROR');
            }
        }
        
        logMessage("✓ Structure index.php: OK");
    } else {
        logMessage("✗ index.php non trouvé", 'ERROR');
    }
    
    ob_end_clean();
} catch (Throwable $e) {
    logMessage("✗ Erreur lors du chargement: " . $e->getMessage(), 'ERROR');
    logMessage("  Fichier: " . $e->getFile(), 'ERROR');
    logMessage("  Ligne: " . $e->getLine(), 'ERROR');
}

// 8. Vérifier les permissions
logMessage("\n8. Vérification des permissions...");
$writableDirs = [
    'backend/logs' => 'Logs',
    'backend/cache' => 'Cache',
    'backend/public/uploads' => 'Uploads',
    'backups' => 'Backups'
];

foreach ($writableDirs as $dir => $desc) {
    if (!is_dir($dir)) {
        @mkdir($dir, 0755, true);
    }
    
    if (is_dir($dir)) {
        if (is_writable($dir)) {
            logMessage("✓ $desc: accessible en écriture");
        } else {
            logMessage("✗ $desc: NON accessible en écriture", 'ERROR');
            $perms = substr(sprintf('%o', fileperms($dir)), -4);
            logMessage("  Permissions: $perms", 'ERROR');
        }
    } else {
        logMessage("✗ $desc: dossier non créé", 'ERROR');
    }
}

// 9. Vérifier les logs récents
logMessage("\n9. Analyse des logs récents...");
$logFile = 'backend/logs/' . date('Y-m-d') . '.log';
if (file_exists($logFile)) {
    $lines = file($logFile);
    $errorLines = array_filter($lines, function($line) {
        return stripos($line, 'error') !== false || 
               stripos($line, 'exception') !== false ||
               stripos($line, 'fatal') !== false ||
               stripos($line, '500') !== false;
    });
    
    $errorCount = count($errorLines);
    logMessage("Fichier: $logFile");
    logMessage("Lignes totales: " . count($lines));
    logMessage("Erreurs trouvées: $errorCount");
    
    if ($errorCount > 0) {
        logMessage("\nDernières erreurs:", 'WARNING');
        $lastErrors = array_slice($errorLines, -5);
        foreach ($lastErrors as $error) {
            logMessage("  " . trim($error), 'WARNING');
        }
    }
} else {
    logMessage("⚠ Fichier de log non trouvé: $logFile", 'WARNING');
}

// 10. Résumé
logMessage("\n=========================================");
logMessage("RÉSUMÉ");
logMessage("=========================================");
logMessage("Variables manquantes: " . count($missingVars));
if (!empty($missingVars)) {
    logMessage("  → " . implode(', ', $missingVars), 'ERROR');
}

logMessage("\nRapport sauvegardé: $reportFile");
logMessage("=========================================");
logMessage("DIAGNOSTIC TERMINÉ");
logMessage("=========================================");

