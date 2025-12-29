<?php
/**
 * Worker pour générer les notifications de rétention
 * À exécuter toutes les 5 minutes via cron job
 * 
 * Exemple cron :
 * 0,5,10,15,20,25,30,35,40,45,50,55 * * * * php /path/to/backend/workers/retention_notifications_worker.php
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../services/RetentionNotificationService.php';

// Initialiser la base de données
Database::getInstance();

// Créer le service et exécuter les vérifications
$service = new RetentionNotificationService();
$service->checkAndCreateRetentionNotifications();

echo "Retention notifications checked at " . date('Y-m-d H:i:s') . "\n"; 

