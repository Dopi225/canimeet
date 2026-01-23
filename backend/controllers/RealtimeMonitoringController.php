<?php
/**
 * 🎯 CONTRÔLEUR MONITORING TEMPS RÉEL - GOD MODE
 * 
 * Endpoint SSE pour monitoring temps réel :
 * - Erreurs critiques
 * - Latences
 * - Anomalies
 * - Alertes automatiques
 */

require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/ObservabilityService.php';
require_once __DIR__ . '/../core/Middleware.php';

class RealtimeMonitoringController {
    
    /**
     * Endpoint SSE pour monitoring temps réel (ADMIN ONLY)
     * GET /api/admin/realtime/events
     */
    public function streamEvents() {
        // Vérifier que l'utilisateur est admin
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            http_response_code(401);
            echo "data: " . json_encode(['error' => 'Unauthorized']) . "\n\n";
            exit;
        }
        
        // Vérifier le rôle admin
        $db = Database::getInstance();
        $user = $db->fetchOne("SELECT role FROM users WHERE id = ?", [$userId]);
        if (!$user || $user['role'] !== 'admin') {
            http_response_code(403);
            echo "data: " . json_encode(['error' => 'Forbidden - Admin only']) . "\n\n";
            exit;
        }
        
        // Headers SSE
        header('Content-Type: text/event-stream');
        header('Cache-Control: no-cache');
        header('Connection: keep-alive');
        header('X-Accel-Buffering: no'); // Désactiver buffering Nginx
        
        // Désactiver la limite de temps d'exécution
        set_time_limit(0);
        ignore_user_abort(false);
        
        $service = new ObservabilityService();
        $lastEventId = isset($_GET['lastEventId']) ? intval($_GET['lastEventId']) : 0;
        
        // Envoyer un message de connexion
        echo "event: connected\n";
        echo "data: " . json_encode([
            'timestamp' => time(),
            'message' => 'Connected to realtime monitoring'
        ]) . "\n\n";
        ob_flush();
        flush();
        
        // Boucle principale
        $iteration = 0;
        while (true) {
            // Vérifier si le client est toujours connecté
            if (connection_aborted()) {
                break;
            }
            
            try {
                // Récupérer les nouveaux événements depuis le dernier ID
                $events = $service->getEvents([
                    'id_gt' => $lastEventId,
                    'limit' => 10,
                    'order_by' => 'id',
                    'order_dir' => 'ASC'
                ]);
                
                // Envoyer chaque événement
                foreach ($events as $event) {
                    $lastEventId = max($lastEventId, $event['id']);
                    
                    // Déterminer le type d'événement
                    $eventType = $this->getEventType($event);
                    
                    echo "event: {$eventType}\n";
                    echo "id: {$event['id']}\n";
                    echo "data: " . json_encode([
                        'id' => $event['id'],
                        'type' => $event['event_type'],
                        'timestamp' => $event['created_at'],
                        'user_id' => $event['user_id'],
                        'path' => $event['path'],
                        'data' => json_decode($event['metadata'], true),
                    ]) . "\n\n";
                    
                    ob_flush();
                    flush();
                }
                
                // Envoyer des stats périodiques (toutes les 30 secondes)
                if ($iteration % 6 === 0) {
                    $stats = $service->getStats([
                        'date_from' => date('Y-m-d H:i:s', strtotime('-1 hour')),
                        'date_to' => date('Y-m-d H:i:s'),
                    ]);
                    
                    echo "event: stats\n";
                    echo "data: " . json_encode([
                        'timestamp' => time(),
                        'stats' => $stats,
                    ]) . "\n\n";
                    
                    ob_flush();
                    flush();
                }
                
                // Détecter les anomalies
                $anomalies = $this->detectAnomalies($service);
                foreach ($anomalies as $anomaly) {
                    echo "event: anomaly\n";
                    echo "data: " . json_encode($anomaly) . "\n\n";
                    
                    ob_flush();
                    flush();
                }
                
                // Détecter les alertes critiques
                $alerts = $this->detectAlerts($service);
                foreach ($alerts as $alert) {
                    echo "event: alert\n";
                    echo "data: " . json_encode($alert) . "\n\n";
                    
                    ob_flush();
                    flush();
                }
                
            } catch (Exception $e) {
                Logger::error('RealtimeMonitoringController::streamEvents - Error', [
                    'error' => $e->getMessage()
                ]);
                
                echo "event: error\n";
                echo "data: " . json_encode([
                    'error' => 'Internal server error',
                    'timestamp' => time(),
                ]) . "\n\n";
                
                ob_flush();
                flush();
            }
            
            // Attendre 5 secondes avant la prochaine itération
            sleep(5);
            $iteration++;
        }
    }
    
    /**
     * Détermine le type d'événement SSE selon le type d'événement
     */
    private function getEventType($event) {
        $eventType = $event['event_type'];
        
        // Erreurs critiques
        if (in_array($eventType, ['error', 'error_boundary', 'error_boundary_local', 'api_error'])) {
            return 'error';
        }
        
        // Latences
        if ($eventType === 'latency') {
            return 'latency';
        }
        
        // Anomalies
        if ($eventType === 'anomaly' || $eventType === 'suspicious_activity') {
            return 'anomaly';
        }
        
        // Par défaut
        return 'event';
    }
    
    /**
     * Détecte les anomalies récentes
     */
    private function detectAnomalies($service) {
        $anomalies = [];
        
        try {
            // Récupérer les événements suspects des 5 dernières minutes
            $recentSuspicious = $service->getRecentSuspiciousActivities([
                'limit' => 10,
                'minutes' => 5,
            ]);
            
            foreach ($recentSuspicious as $activity) {
                $anomalies[] = [
                    'type' => 'suspicious_activity',
                    'severity' => 'high',
                    'message' => 'Activité suspecte détectée',
                    'details' => $activity,
                    'timestamp' => time(),
                ];
            }
            
            // Détecter les pics de latence
            $avgLatencies = $service->getAverageLatencies([
                'minutes' => 5,
            ]);
            
            foreach ($avgLatencies as $latency) {
                if ($latency['avg_latency'] > 5000) { // Plus de 5 secondes
                    $anomalies[] = [
                        'type' => 'high_latency',
                        'severity' => 'medium',
                        'message' => "Latence élevée détectée sur {$latency['path']}",
                        'details' => $latency,
                        'timestamp' => time(),
                    ];
                }
            }
        } catch (Exception $e) {
            Logger::error('RealtimeMonitoringController::detectAnomalies - Error', [
                'error' => $e->getMessage()
            ]);
        }
        
        return $anomalies;
    }
    
    /**
     * Détecte les alertes critiques
     */
    private function detectAlerts($service) {
        $alerts = [];
        
        try {
            // Récupérer les erreurs récentes (5 dernières minutes)
            $recentErrors = $service->getRecentErrors([
                'limit' => 20,
                'minutes' => 5,
            ]);
            
            // Alerte si plus de 10 erreurs en 5 minutes
            if (count($recentErrors) > 10) {
                $alerts[] = [
                    'type' => 'error_spike',
                    'severity' => 'critical',
                    'message' => count($recentErrors) . ' erreurs détectées dans les 5 dernières minutes',
                    'count' => count($recentErrors),
                    'timestamp' => time(),
                ];
            }
            
            // Alerte si erreur critique spécifique
            foreach ($recentErrors as $error) {
                $metadata = json_decode($error['metadata'], true);
                $errorMessage = $metadata['error'] ?? $metadata['message'] ?? '';
                
                // Détecter les erreurs critiques
                if (
                    strpos(strtolower($errorMessage), 'database') !== false ||
                    strpos(strtolower($errorMessage), 'fatal') !== false ||
                    strpos(strtolower($errorMessage), 'critical') !== false
                ) {
                    $alerts[] = [
                        'type' => 'critical_error',
                        'severity' => 'critical',
                        'message' => 'Erreur critique détectée',
                        'details' => $error,
                        'timestamp' => time(),
                    ];
                }
            }
        } catch (Exception $e) {
            Logger::error('RealtimeMonitoringController::detectAlerts - Error', [
                'error' => $e->getMessage()
            ]);
        }
        
        return $alerts;
    }
}

