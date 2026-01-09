<?php
/**
 * Worker pour expirer automatiquement les balades trop longues
 * 
 * 🔥 AUDIT 2025 : Auto-expiration des balades > 3h pour éviter les balades "fantômes"
 * 
 * À exécuter toutes les 15 minutes via cron job
 * 
 * Exemple cron :
 * Toutes les 15 minutes: php /path/to/backend/workers/expire_walks_worker.php
 * Format cron: 0,15,30,45 * * * * php /path/to/backend/workers/expire_walks_worker.php
 */

require_once __DIR__ . '/../config/load_env.php';
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../services/RealtimeService.php';

// Durée maximale d'une balade (3 heures)
define('MAX_WALK_DURATION_HOURS', 3);
define('MAX_WALK_DURATION_MINUTES', MAX_WALK_DURATION_HOURS * 60);

$db = Database::getInstance();
Logger::init();

echo "🔄 Worker expiration balades démarré\n";
echo "⏰ Durée maximale: " . MAX_WALK_DURATION_HOURS . " heures\n\n";

try {
    // Récupérer toutes les balades actives depuis plus de 3h
    $expiredWalks = $db->fetchAll(
        "SELECT ws.*, u.id as user_id, p.name as pet_name,
                TIMESTAMPDIFF(MINUTE, ws.start_time, NOW()) as duration_minutes
         FROM walk_statuses ws
         JOIN users u ON ws.user_id = u.id
         JOIN pets p ON ws.pet_id = p.id
         WHERE ws.status = 'walking_now'
           AND ws.start_time <= DATE_SUB(NOW(), INTERVAL ? MINUTE)
           AND u.is_active = 1",
        [MAX_WALK_DURATION_MINUTES]
    );

    if (empty($expiredWalks)) {
        echo "✅ Aucune balade à expirer\n";
        exit(0);
    }

    echo "⚠️  " . count($expiredWalks) . " balade(s) à expirer\n\n";

    $realtimeService = RealtimeService::getInstance();
    $expiredCount = 0;

    foreach ($expiredWalks as $walk) {
        $userId = $walk['user_id'];
        $petId = $walk['pet_id'];
        $duration = (int)$walk['duration_minutes'];
        $petName = $walk['pet_name'] ?? 'votre animal';

        try {
            $db->beginTransaction();

            // Créer l'entrée d'historique avec expiration automatique
            $db->query(
                "INSERT INTO walk_history (
                    user_id, pet_id, walk_status_id, start_time, end_time,
                    location_latitude, location_longitude, auto_expired
                ) VALUES (?, ?, ?, ?, NOW(), ?, ?, 1)",
                [
                    $userId,
                    $petId,
                    $walk['id'],
                    $walk['start_time'],
                    $walk['location_latitude'],
                    $walk['location_longitude']
                ]
            );
            $walkHistoryId = $db->lastInsertId();

            // Mettre à jour le statut à offline
            $db->query(
                "UPDATE walk_statuses SET status = 'offline', start_time = NULL,
                 location_latitude = NULL, location_longitude = NULL, last_updated = NOW()
                 WHERE user_id = ? AND pet_id = ? AND status = 'walking_now'",
                [$userId, $petId]
            );

            $db->commit();

            // Invalider le cache
            CacheService::deleteByPattern(CacheKeyBuilder::pattern(CacheKeyBuilder::PREFIX_WALK_STATUS, '*'));
            CacheService::deleteByPattern('map_data:*');

            // Émettre événement SSE pour synchronisation temps réel
            $realtimeService->emit($userId, 'walk_status_changed', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'status' => 'offline',
                'auto_expired' => true,
                'duration_minutes' => $duration,
                'timestamp' => date('Y-m-d H:i:s')
            ]);

            // Émettre aussi pour les utilisateurs à proximité
            $realtimeService->emitToNearbyUsers($userId, 'walk_status_changed', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'status' => 'offline',
                'auto_expired' => true,
                'timestamp' => date('Y-m-d H:i:s')
            ], 5.0); // Rayon de 5km

            // Créer une notification pour informer l'utilisateur
            $db->query(
                "INSERT INTO notifications (user_id, type, title, message) 
                 VALUES (?, 'walk_auto_expired', ?, ?)",
                [
                    $userId,
                    '⏱️ Balade automatiquement terminée',
                    "La balade de {$petName} a été automatiquement terminée après " . 
                    round($duration / 60, 1) . " heures. Si vous étiez encore en balade, vous pouvez en démarrer une nouvelle."
                ]
            );

            $expiredCount++;
            echo "✅ Balade expirée: User {$userId}, Pet {$petId} ({$duration} min)\n";

            Logger::info('Walk auto-expired', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'duration_minutes' => $duration,
                'walk_history_id' => $walkHistoryId
            ]);

        } catch (Exception $e) {
            try {
                $db->rollBack();
            } catch (Exception $rollbackError) {
                // Ignorer erreur rollback
            }

            Logger::error('Walk expiration failed', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);

            echo "❌ Erreur expiration balade User {$userId}, Pet {$petId}: " . $e->getMessage() . "\n";
        }
    }

    echo "\n✅ Worker terminé: {$expiredCount} balade(s) expirée(s)\n";

} catch (Exception $e) {
    Logger::error('Expire walks worker failed', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    echo "❌ Erreur worker: " . $e->getMessage() . "\n";
    exit(1);
}

exit(0);

