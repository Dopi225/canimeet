<?php
/**
 * Script pour activer/désactiver le mode maintenance
 * Usage: php scripts/toggle_maintenance.php [on|off]
 */

$action = $argv[1] ?? null;
$htaccessFile = __DIR__ . '/../.htaccess';
$maintenanceFile = __DIR__ . '/../backend/public/maintenance.php';
$indexFile = __DIR__ . '/../backend/public/index.php';

if ($action === 'on') {
    // Activer la maintenance
    echo "Activation du mode maintenance...\n";
    
    // Créer un .htaccess de maintenance si nécessaire
    $htaccessContent = <<<'HTACCESS'
# Mode maintenance - Rediriger toutes les requêtes vers maintenance.php
# Sauf pour les fichiers statiques et healthz
<IfModule mod_rewrite.c>
    RewriteEngine On
    RewriteBase /
    
    # Autoriser l'accès à healthz et maintenance
    RewriteCond %{REQUEST_URI} !^/api/healthz
    RewriteCond %{REQUEST_URI} !^/backend/public/maintenance\.php
    RewriteCond %{REQUEST_URI} !^/maintenance\.php
    
    # Autoriser les fichiers statiques
    RewriteCond %{REQUEST_URI} !\.(jpg|jpeg|png|gif|webp|css|js|ico|svg|woff|woff2|ttf|eot)$
    
    # Rediriger vers maintenance
    RewriteRule ^(.*)$ /backend/public/maintenance.php [L,R=503]
</IfModule>
HTACCESS;
    
    // Sauvegarder l'ancien .htaccess
    if (file_exists($htaccessFile)) {
        $backupFile = $htaccessFile . '.backup.' . date('YmdHis');
        copy($htaccessFile, $backupFile);
        echo "✓ Ancien .htaccess sauvegardé: $backupFile\n";
    }
    
    // Créer le .htaccess de maintenance
    file_put_contents($htaccessFile . '.maintenance', $htaccessContent);
    echo "✓ Mode maintenance activé\n";
    echo "⚠ Pour activer complètement, renommez .htaccess.maintenance en .htaccess\n";
    echo "   ou configurez votre serveur web pour rediriger vers maintenance.php\n";
    
} elseif ($action === 'off') {
    // Désactiver la maintenance
    echo "Désactivation du mode maintenance...\n";
    
    // Restaurer le .htaccess original
    $backupFiles = glob($htaccessFile . '.backup.*');
    if (!empty($backupFiles)) {
        $latestBackup = max($backupFiles);
        if (file_exists($latestBackup)) {
            copy($latestBackup, $htaccessFile);
            echo "✓ .htaccess restauré depuis: $latestBackup\n";
        }
    }
    
    // Supprimer le .htaccess de maintenance
    if (file_exists($htaccessFile . '.maintenance')) {
        unlink($htaccessFile . '.maintenance');
        echo "✓ Fichier de maintenance supprimé\n";
    }
    
    echo "✓ Mode maintenance désactivé\n";
    
} else {
    echo "Usage: php scripts/toggle_maintenance.php [on|off]\n";
    echo "\n";
    echo "Actions:\n";
    echo "  on  - Activer le mode maintenance\n";
    echo "  off - Désactiver le mode maintenance\n";
    exit(1);
}

