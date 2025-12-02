<?php
/**
 * Script de nettoyage automatique du cache
 * À exécuter via cron pour libérer de l'espace disque
 * 
 * Usage cron (toutes les heures) :
 * 0 * * * * php /chemin/vers/backend/public/cron_clean_cache.php
 */

require_once __DIR__ . '/../core/Cache.php';

// Nettoyer les entrées expirées
$deleted = Cache::cleanExpired();

// Logger le résultat (optionnel)
if (php_sapi_name() === 'cli') {
    echo "Cache nettoyé : $deleted fichiers supprimés\n";
} else {
    // Si appelé via HTTP, retourner JSON
    header('Content-Type: application/json');
    echo json_encode([
        'success' => true,
        'deleted_files' => $deleted,
        'timestamp' => date('Y-m-d H:i:s')
    ]);
}

