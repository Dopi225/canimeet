<?php
/**
 * Script de correction automatique pour erreurs 500
 * À utiliser avec précaution - fait des modifications sur le système
 * Usage: php scripts/fix_production_500.php
 */

error_reporting(E_ALL);
ini_set('display_errors', 1);

echo "=========================================\n";
echo "CORRECTION AUTOMATIQUE ERREURS 500\n";
echo "=========================================\n\n";

$fixes = [];

// 1. Vérifier et créer les dossiers nécessaires
echo "[1] Vérification des dossiers...\n";
$dirs = [
    'backend/logs' => 0755,
    'backend/cache' => 0755,
    'backend/public/uploads' => 0755,
    'backups' => 0755
];

foreach ($dirs as $dir => $perms) {
    if (!is_dir($dir)) {
        if (@mkdir($dir, $perms, true)) {
            echo "  ✓ Créé: $dir\n";
            $fixes[] = "Créé dossier: $dir";
        } else {
            echo "  ✗ Impossible de créer: $dir\n";
        }
    } else {
        // Vérifier les permissions
        if (!is_writable($dir)) {
            if (@chmod($dir, $perms)) {
                echo "  ✓ Permissions corrigées: $dir\n";
                $fixes[] = "Permissions corrigées: $dir";
            } else {
                echo "  ✗ Impossible de corriger permissions: $dir\n";
            }
        } else {
            echo "  ✓ OK: $dir\n";
        }
    }
}

// 2. Vérifier le fichier .env
echo "\n[2] Vérification du fichier .env...\n";
$envFiles = [
    'backend/config/.env',
    'backend/.env',
    '.env'
];

$envFound = false;
foreach ($envFiles as $envFile) {
    if (file_exists($envFile)) {
        echo "  ✓ Trouvé: $envFile\n";
        $envFound = true;
        
        // Vérifier les permissions (ne doit pas être accessible en lecture publique)
        $perms = fileperms($envFile);
        if (($perms & 0044) != 0) {
            echo "  ⚠ Permissions trop ouvertes, correction...\n";
            @chmod($envFile, 0600);
            echo "  ✓ Permissions corrigées\n";
            $fixes[] = "Permissions .env corrigées";
        }
        break;
    }
}

if (!$envFound) {
    echo "  ✗ Aucun fichier .env trouvé\n";
    echo "  → Créer un fichier .env avec les variables requises\n";
}

// 3. Vérifier les extensions PHP
echo "\n[3] Vérification des extensions PHP...\n";
$required = ['pdo', 'pdo_mysql', 'json', 'mbstring', 'openssl'];
$missing = [];

foreach ($required as $ext) {
    if (extension_loaded($ext)) {
        echo "  ✓ $ext\n";
    } else {
        echo "  ✗ $ext: MANQUANT\n";
        $missing[] = $ext;
    }
}

if (!empty($missing)) {
    echo "  → Installer les extensions manquantes: " . implode(', ', $missing) . "\n";
}

// 4. Nettoyer le cache
echo "\n[4] Nettoyage du cache...\n";
$cacheDir = 'backend/cache';
if (is_dir($cacheDir)) {
    $files = glob($cacheDir . '/*');
    $deleted = 0;
    foreach ($files as $file) {
        if (is_file($file) && basename($file) !== 'env_validated.flag') {
            if (@unlink($file)) {
                $deleted++;
            }
        }
    }
    echo "  ✓ $deleted fichier(s) de cache supprimé(s)\n";
    $fixes[] = "Cache nettoyé";
}

// 5. Vérifier l'existence des fichiers critiques
echo "\n[5] Vérification des fichiers critiques...\n";
$criticalFiles = [
    'backend/public/index.php',
    'backend/config/config.php',
    'backend/core/Database.php',
    'backend/core/Response.php'
];

foreach ($criticalFiles as $file) {
    if (file_exists($file)) {
        // Vérifier que le fichier est lisible et contient du PHP
        $content = @file_get_contents($file);
        if ($content === false) {
            echo "  ✗ $file: Impossible de lire\n";
        } elseif (strpos($content, '<?php') === false && strpos($content, '<?') === false) {
            echo "  ⚠ $file: Ne semble pas être un fichier PHP\n";
        } else {
            echo "  ✓ $file: OK\n";
        }
    } else {
        echo "  ✗ $file: Fichier non trouvé\n";
    }
}

// 6. Résumé
echo "\n=========================================\n";
echo "RÉSUMÉ DES CORRECTIONS\n";
echo "=========================================\n";
if (empty($fixes)) {
    echo "Aucune correction nécessaire\n";
} else {
    foreach ($fixes as $fix) {
        echo "✓ $fix\n";
    }
}

echo "\n=========================================\n";
echo "PROCHAINES ÉTAPES\n";
echo "=========================================\n";
echo "1. Exécuter: php scripts/diagnostic_production_remote.php\n";
echo "2. Vérifier les logs: tail -f backend/logs/" . date('Y-m-d') . ".log\n";
echo "3. Tester: curl https://mattingmatch.simacogroup.com/api/healthz\n";
echo "=========================================\n";

