<?php

/**
 * Contrôleur pour gérer les Server-Sent Events (SSE)
 */
class RealtimeController {
    private $db;
    private $realtimeService;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->realtimeService = RealtimeService::getInstance();
    }
    
    /**
     * Endpoint pour configurer le token SSE dans un cookie HTTP-only
     * POST /api/realtime/setup
     * SÉCURITÉ : Le token est stocké dans un cookie HTTP-only au lieu de l'URL
     */
    public function setup() {
        // Vérifier l'authentification via header Authorization
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        $token = null;
        
        if (!empty($authHeader) && preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
            $token = $matches[1];
        }
        
        if (!$token) {
            Response::error('Token requis', 401);
        }
        
        // Valider le token
        try {
            $decoded = JWT::decode($token);
            $userId = $decoded['user_id'] ?? null;
            
            if (!$userId) {
                Response::error('Token invalide', 401);
            }
            
            // Créer un cookie HTTP-only sécurisé avec le token
            // Ce cookie sera utilisé uniquement pour SSE (plus sécurisé que l'URL)
            $config = require __DIR__ . '/../config/config.php';
            $isProduction = ($config['environment'] ?? 'production') === 'production';
            
            setcookie(
                'sse_token',
                $token,
                [
                    'expires' => time() + 3600, // Expire en 1 heure
                    'path' => '/',
                    'domain' => $isProduction ? $config['cookie_domain'] ?? null : null,
                    'secure' => $isProduction, // HTTPS seulement en production
                    'httponly' => true, // HTTP-only pour sécurité
                    'samesite' => 'Strict' // Protection CSRF
                ]
            );
            
            Response::success(['message' => 'SSE token configured']);
        } catch (Exception $e) {
            Response::error('Token invalide', 401);
        }
    }
    
    /**
     * Endpoint SSE pour recevoir les événements en temps réel
     * GET /api/realtime/events?lastEventId=xxx
     * SÉCURITÉ : Le token est lu depuis un cookie HTTP-only au lieu de l'URL
     */
    public function streamEvents() {
        // Récupérer le token depuis le cookie HTTP-only (plus sécurisé)
        $token = $_COOKIE['sse_token'] ?? null;
        
        // Fallback : essayer depuis la query string (pour compatibilité temporaire)
        // SÉCURITÉ : en production, ne jamais accepter un token via l'URL (risque de fuite via logs/referrer)
        $isProduction = ($_ENV['APP_ENV'] ?? 'production') === 'production';
        if (!$token && !$isProduction) {
            $token = $_GET['token'] ?? null;
        }
        
        $lastEventId = isset($_GET['lastEventId']) ? (int)$_GET['lastEventId'] : null;
        
        if (!$token) {
            http_response_code(401);
            echo "data: " . json_encode(['error' => 'Token required']) . "\n\n";
            exit;
        }
        
        // Valider le token JWT
        try {
            $decoded = JWT::decode($token);
            $userId = $decoded['user_id'] ?? null;
            
            if (!$userId) {
                http_response_code(401);
                echo "data: " . json_encode(['error' => 'Invalid token']) . "\n\n";
                exit;
            }
            
            // Stocker l'ID utilisateur dans les globals pour compatibilité
            $GLOBALS['current_user_id'] = $userId;
        } catch (Exception $e) {
            http_response_code(401);
            echo "data: " . json_encode(['error' => 'Invalid token']) . "\n\n";
            exit;
        }
        
        // Configurer les headers pour SSE
        header('Content-Type: text/event-stream');
        header('Cache-Control: no-cache');
        header('Connection: keep-alive');
        header('X-Accel-Buffering: no'); // Désactiver le buffering nginx
        
        // Utiliser le lastEventId depuis la query string ou les headers
        if (!$lastEventId) {
            $lastEventId = $_SERVER['HTTP_LAST_EVENT_ID'] ?? null;
        }
        
        // Fonction pour envoyer un événement
        $sendEvent = function($id, $event, $data) {
            echo "id: $id\n";
            echo "event: $event\n";
            echo "data: " . json_encode($data) . "\n\n";
            ob_flush();
            flush();
        };
        
        // Envoyer un événement de connexion
        $sendEvent(0, 'connected', ['message' => 'Connected to realtime stream']);
        
        // Boucle principale pour envoyer les événements
        $maxIterations = 600; // 10 minutes max
        $iteration = 0;
        $lastProcessedId = $lastEventId ? (int)$lastEventId : 0;
        $lastCleanup = 0;
        
        while ($iteration < $maxIterations && connection_aborted() === 0) {
            // Récupérer les nouveaux événements
            $events = $this->realtimeService->getPendingEvents($userId, $lastProcessedId);
            
            if (!empty($events)) {
                // Si on a des événements, les envoyer immédiatement
                foreach ($events as $event) {
                    $eventData = json_decode($event['event_data'], true);
                    $sendEvent($event['id'], $event['event_type'], $eventData);
                    $lastProcessedId = $event['id'];
                }
                
                // Nettoyer immédiatement après envoi
                if ($lastProcessedId > 0) {
                    $this->realtimeService->deleteProcessedEvents($userId, $lastProcessedId);
                }
                
                // Pas d'attente si on vient d'envoyer des événements
                $iteration++;
                continue;
            }
            
            // Nettoyer les événements traités (toutes les 10 itérations)
            if ($iteration - $lastCleanup >= 10 && $lastProcessedId > 0) {
                $this->realtimeService->deleteProcessedEvents($userId, $lastProcessedId);
                $lastCleanup = $iteration;
            }
            
            // Attendre 500ms au lieu de 1s pour réduire la latence
            // Utiliser usleep pour éviter de bloquer complètement
            usleep(500000); // 500ms
            $iteration++;
        }
        
        // Nettoyer les événements traités à la fin
        if ($lastProcessedId > 0) {
            $this->realtimeService->deleteProcessedEvents($userId, $lastProcessedId);
        }
        
        // Envoyer un événement de déconnexion
        $sendEvent(0, 'disconnected', ['message' => 'Stream ended']);
    }
}

