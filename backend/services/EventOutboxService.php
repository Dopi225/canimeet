<?php
/**
 * Service Event Outbox - Pattern Transactional Outbox
 * 
 * Garantit l'atomicité entre écriture DB et événements.
 * Les événements sont écrits dans la table outbox dans la même transaction que les données métier.
 * Un worker traite ensuite les événements en asynchrone.
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

class EventOutboxService {
    private static $db = null;
    
    private static function getDb() {
        if (self::$db === null) {
            self::$db = Database::getInstance();
        }
        return self::$db;
    }
    
    /**
     * Publie un événement dans l'outbox
     * 
     * Cette méthode doit être appelée DANS une transaction DB existante
     * pour garantir l'atomicité.
     * 
     * @param string $eventType Type d'événement (like, match, pass, etc.)
     * @param string $aggregateId ID de l'agrégat (pet_id, match_id, etc.)
     * @param array $payload Données de l'événement
     * @return int ID de l'événement créé
     */
    public static function publish($eventType, $aggregateId, $payload) {
        $db = self::getDb();
        
        try {
            $db->query(
                "INSERT INTO event_outbox (event_type, aggregate_id, payload, status) 
                 VALUES (?, ?, ?, 'pending')",
                [
                    $eventType,
                    $aggregateId,
                    json_encode($payload)
                ]
            );
            
            $eventId = $db->lastInsertId();
            
            Logger::info('Event published to outbox', [
                'event_id' => $eventId,
                'event_type' => $eventType,
                'aggregate_id' => $aggregateId
            ]);
            
            return $eventId;
            
        } catch (Exception $e) {
            Logger::error('Failed to publish event to outbox', [
                'event_type' => $eventType,
                'aggregate_id' => $aggregateId,
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }
    
    /**
     * Traite les événements en attente
     * 
     * Cette méthode doit être appelée par un worker en arrière-plan.
     * Elle traite les événements par batch pour éviter de surcharger.
     * 
     * @param int $batchSize Nombre d'événements à traiter par batch
     * @return array Statistiques de traitement
     */
    public static function processPending($batchSize = 50) {
        $db = self::getDb();
        $processed = 0;
        $failed = 0;
        
        try {
            // Récupérer les événements en attente (lock pour éviter double traitement)
            $events = $db->fetchAll(
                "SELECT id, event_type, aggregate_id, payload, retry_count, max_retries
                 FROM event_outbox 
                 WHERE status = 'pending' 
                 AND retry_count < COALESCE(max_retries, 3)
                 ORDER BY created_at ASC
                 LIMIT ? 
                 FOR UPDATE SKIP LOCKED",
                [$batchSize]
            );
            
            if (empty($events)) {
                return ['processed' => 0, 'failed' => 0, 'total' => 0];
            }
            
            foreach ($events as $event) {
                try {
                    // Marquer comme en cours de traitement
                    $db->query(
                        "UPDATE event_outbox SET status = 'processing' WHERE id = ?",
                        [$event['id']]
                    );
                    
                    // Traiter l'événement
                    self::processEvent($event);
                    
                    // Marquer comme complété
                    $db->query(
                        "UPDATE event_outbox 
                         SET status = 'completed', processed_at = NOW() 
                         WHERE id = ?",
                        [$event['id']]
                    );
                    
                    $processed++;
                    
                } catch (Exception $e) {
                    $failed++;
                    
                    // Incrémenter le compteur de retry
                    $retryCount = (int)$event['retry_count'] + 1;
                    $maxRetries = (int)($event['max_retries'] ?? 3);
                    
                    if ($retryCount >= $maxRetries) {
                        // Marquer comme échoué définitivement
                        $db->query(
                            "UPDATE event_outbox 
                             SET status = 'failed', 
                                 error_message = ?,
                                 retry_count = ?
                             WHERE id = ?",
                            [
                                substr($e->getMessage(), 0, 1000),
                                $retryCount,
                                $event['id']
                            ]
                        );
                    } else {
                        // Remettre en pending pour retry
                        $db->query(
                            "UPDATE event_outbox 
                             SET status = 'pending', 
                                 retry_count = ?,
                                 error_message = ?
                             WHERE id = ?",
                            [
                                $retryCount,
                                substr($e->getMessage(), 0, 500),
                                $event['id']
                            ]
                        );
                    }
                    
                    Logger::error('Failed to process event', [
                        'event_id' => $event['id'],
                        'event_type' => $event['event_type'],
                        'error' => $e->getMessage(),
                        'retry_count' => $retryCount
                    ]);
                }
            }
            
            return [
                'processed' => $processed,
                'failed' => $failed,
                'total' => count($events)
            ];
            
        } catch (Exception $e) {
            Logger::error('Failed to process pending events', [
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }
    
    /**
     * Traite un événement spécifique
     * 
     * @param array $event Données de l'événement
     */
    private static function processEvent($event) {
        $payload = json_decode($event['payload'], true);
        $eventType = $event['event_type'];
        
        // Router vers le bon handler selon le type d'événement
        switch ($eventType) {
            case 'like':
                self::handleLikeEvent($payload);
                break;
            case 'match':
                self::handleMatchEvent($payload);
                break;
            case 'pass':
                self::handlePassEvent($payload);
                break;
            default:
                throw new Exception("Unknown event type: {$eventType}");
        }
    }
    
    /**
     * Handler pour événement like
     */
    private static function handleLikeEvent($payload) {
        // Émettre événement temps réel
        if (class_exists('RealtimeService')) {
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emit(
                $payload['to_user_id'] ?? null,
                'like_created',
                $payload
            );
        }
        
        // Invalider cache hotdeck si nécessaire
        if (class_exists('HotdeckService')) {
            HotdeckService::invalidateHotdeck($payload['from_user_id'] ?? null);
        }
    }
    
    /**
     * Handler pour événement match
     */
    private static function handleMatchEvent($payload) {
        // Émettre événement temps réel pour les deux utilisateurs
        if (class_exists('RealtimeService')) {
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emitToUsers(
                [$payload['user1_id'] ?? null, $payload['user2_id'] ?? null],
                'match_created',
                $payload
            );
        }
    }
    
    /**
     * Handler pour événement pass
     */
    private static function handlePassEvent($payload) {
        // Invalider cache hotdeck
        if (class_exists('HotdeckService')) {
            HotdeckService::invalidateHotdeck($payload['from_user_id'] ?? null);
        }
    }
    
    /**
     * Retry les événements échoués
     * 
     * @param int $maxRetries Nombre maximum de retries
     * @return array Statistiques
     */
    public static function retryFailed($maxRetries = 3) {
        $db = self::getDb();
        
        // Remettre en pending les événements échoués qui n'ont pas atteint max_retries
        $result = $db->query(
            "UPDATE event_outbox 
             SET status = 'pending', error_message = NULL
             WHERE status = 'failed' 
             AND retry_count < ?
             LIMIT 100",
            [$maxRetries]
        );
        
        $retried = $result->rowCount();
        
        if ($retried > 0) {
            Logger::info('Retried failed events', ['count' => $retried]);
        }
        
        return ['retried' => $retried];
    }
}

