<?php
/**
 * Health check cron job
 * À exécuter toutes les minutes pour vérifier la santé du système
 * Usage: php health-check-cron.php
 * Ou via cron: * /1 * * * * php /path/to/health-check-cron.php
 */

require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/AlertingService.php';

Logger::init();

try {
    $alertingService = new AlertingService();
    
    // Vérifier les erreurs critiques
    $alertingService->checkCriticalErrors(); 
    
    // Vérifier la santé de la base de données
    $db = Database::getInstance();
    $result = $db->fetchOne("SELECT 1 as health");
    
    if (!$result || !isset($result['health'])) {
        $alertingService->sendAlert(
            'db_health_check_failed',
            'Health check base de données échoué',
            'La base de données ne répond pas correctement',
            [],
            'critical'
        );
        exit(1);
    }
    
    // Vérifier l'espace disque (alerte si < 10%)
    $freeSpace = disk_free_space(__DIR__);
    $totalSpace = disk_total_space(__DIR__);
    $percentFree = ($freeSpace / $totalSpace) * 100;
    
    if ($percentFree < 10) {
        $alertingService->sendAlert(
            'disk_space_low',
            'Espace disque faible',
            "Seulement {$percentFree}% d'espace libre restant",
            [
                'free_space_gb' => round($freeSpace / 1024 / 1024 / 1024, 2),
                'total_space_gb' => round($totalSpace / 1024 / 1024 / 1024, 2),
                'percent_free' => round($percentFree, 2),
            ],
            'high'
        );
    }
    
    echo "Health check OK\n";
    exit(0);
    
} catch (\Exception $e) {
    Logger::error('Health check cron failed', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    
    // Essayer d'envoyer une alerte même si le service échoue
    try {
        $alertingService = new AlertingService();
        $alertingService->sendAlert(
            'health_check_cron_failed',
            'Health check cron échoué',
            "Le health check cron a échoué: {$e->getMessage()}",
            ['error' => $e->getMessage()],
            'critical'
        );
    } catch (\Exception $alertError) {
        // Si même l'alerte échoue, on ne peut rien faire
        error_log("CRITICAL: Health check cron failed and alerting also failed: " . $alertError->getMessage());
    }
    
    exit(1);
}

