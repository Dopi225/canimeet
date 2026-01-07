<?php
/**
 * Script de backup automatique de la base de données (PHP)
 * Usage: php backup-database.php
 * À exécuter via cron quotidiennement: 0 2 * * * php /path/to/backup-database.php
 */

require_once __DIR__ . '/../backend/core/Database.php';
require_once __DIR__ . '/../backend/core/Logger.php';

Logger::init();

$config = require __DIR__ . '/../backend/config/config.php';
$dbConfig = $config['database'];

$backupDir = __DIR__ . '/../backups/database';
$retentionDays = 30;

// Créer le dossier de backup
if (!is_dir($backupDir)) {
    mkdir($backupDir, 0755, true);
}

$timestamp = date('Y-m-d_H-i-s');
$backupFile = "$backupDir/backup_{$dbConfig['dbname']}_$timestamp.sql.gz";

try {
    // Commande mysqldump avec options optimisées
    $command = sprintf(
        'mysqldump -h %s -u %s -p%s --single-transaction --quick --lock-tables=false %s | gzip > %s',
        escapeshellarg($dbConfig['host']),
        escapeshellarg($dbConfig['username']),
        escapeshellarg($dbConfig['password']),
        escapeshellarg($dbConfig['dbname']), 
        escapeshellarg($backupFile)
    );
    
    exec($command, $output, $returnCode);
    
    if ($returnCode === 0 && file_exists($backupFile)) {
        $size = filesize($backupFile);
        $sizeHuman = round($size / 1024 / 1024, 2) . ' MB';
        
        // Vérifier l'intégrité du backup
        $verifyCommand = sprintf('gzip -t %s', escapeshellarg($backupFile));
        exec($verifyCommand, $verifyOutput, $verifyReturnCode);
        
        if ($verifyReturnCode !== 0) {
            unlink($backupFile);
            throw new Exception("Le backup est corrompu");
        }
        
        Logger::info('Backup database réussi', [
            'file' => $backupFile,
            'size' => $sizeHuman,
        ]);
        
        // Envoyer une alerte si le backup est trop petit (possible problème)
        if ($size < 1024) { // Moins de 1KB = suspect
            if (class_exists('AlertingService')) {
                $alerting = new AlertingService();
                $alerting->sendAlert(
                    'backup_suspicious',
                    'Backup suspect (taille anormale)',
                    "Le backup fait seulement {$sizeHuman}, ce qui est anormalement petit",
                    ['file' => $backupFile, 'size' => $size],
                    'medium'
                );
            }
        }
        
        echo "Backup réussi: $backupFile ($sizeHuman)\n";
        
        // Nettoyer les anciens backups
        $files = glob("$backupDir/backup_*.sql.gz");
        $cutoffTime = time() - ($retentionDays * 24 * 60 * 60);
        $deletedCount = 0;
        
        foreach ($files as $file) {
            if (filemtime($file) < $cutoffTime) {
                unlink($file);
                $deletedCount++;
                Logger::info('Ancien backup supprimé', ['file' => $file]);
            }
        }
        
        if ($deletedCount > 0) {
            echo "$deletedCount ancien(s) backup(s) supprimé(s)\n";
        }
        
        exit(0);
    } else {
        // Envoyer une alerte en cas d'échec
        if (class_exists('AlertingService')) {
            $alerting = new AlertingService();
            $alerting->sendAlert(
                'backup_failed',
                'Échec du backup automatique',
                "Le backup de la base de données a échoué (code: $returnCode)",
                ['return_code' => $returnCode, 'output' => implode("\n", $output)],
                'high'
            );
        }
        throw new Exception("La commande mysqldump a échoué (code: $returnCode)");
    }
    
} catch (\Exception $e) {
    Logger::error('Erreur lors du backup database', [
        'error' => $e->getMessage(),
    ]);
    
    echo "ERREUR: " . $e->getMessage() . "\n";
    exit(1);
}

