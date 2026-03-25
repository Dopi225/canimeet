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
        $authHeader = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
        $token = null;
        
        if (!empty($authHeader) && preg_match('/Bearer\s+(.*)$/i', $authHeader, $matches)) {
            $token = $matches[1];
        }
        
        if (!$token) {
            Response::error('Token requis', 401);
        }
        
        try {
            $decoded = JWT::decode($token);
            $userId = $decoded['user_id'] ?? null;
            
            if (!$userId) {
                Response::error('Token invalide', 401);
            }
            
            $config = require __DIR__ . '/../config/config.php';
            $isProduction = ($config['environment'] ?? 'production') === 'production';
            
            setcookie(
                'sse_token',
                $token,
                [
                    'expires' => time() + 3600,
                    'path' => '/',
                    'domain' => $isProduction ? $config['cookie_domain'] ?? null : null,
                    'secure' => $isProduction,
                    'httponly' => true,
                    'samesite' => 'Strict'
                ]
            );
            
            Response::success(['message' => 'SSE token configured']);
        } catch (Exception $e) {
            if (strpos($e->getMessage(), 'JWT_CONFIG_ERROR') === 0) {
                Response::error('Service temporairement indisponible', 503);
            }
            Response::error('Token invalide', 401);
        }
    }
    
    /**
     * Endpoint SSE pour recevoir les événements en temps réel
     * GET /api/realtime/events?lastEventId=xxx
     *
     * IMPORTANT déploiement : le reverse proxy (Nginx, Apache, etc.) doit avoir un timeout
     * de lecture ≥ 600–900 s pour cette URL. Voir docs/BACKEND_TIMEOUTS.md.
     */
    public function streamEvents() {
        @set_time_limit(0);
        @ignore_user_abort(true);

        // Libérer la session immédiatement pour ne pas bloquer les autres requêtes (login, API, etc.)
        if (session_status() === PHP_SESSION_ACTIVE) {
            session_write_close();
        }

        $token = $_COOKIE['sse_token'] ?? null;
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
        
        try {
            $decoded = JWT::decode($token);
            $userId = $decoded['user_id'] ?? null;
            
            if (!$userId) {
                http_response_code(401);
                echo "data: " . json_encode(['error' => 'Invalid token']) . "\n\n";
                exit;
            }
            
            $GLOBALS['current_user_id'] = $userId;
        } catch (Exception $e) {
            if (strpos($e->getMessage(), 'JWT_CONFIG_ERROR') === 0) {
                http_response_code(503);
                echo "data: " . json_encode(['error' => 'Service unavailable']) . "\n\n";
                exit;
            }
            http_response_code(401);
            echo "data: " . json_encode(['error' => 'Invalid token']) . "\n\n";
            exit;
        }
        
        header('Content-Type: text/event-stream; charset=utf-8');
        header('Cache-Control: no-cache, no-transform');
        header('Connection: keep-alive');
        header('X-Accel-Buffering: no');
        header('Content-Encoding: identity');

        @ini_set('zlib.output_compression', '0');
        @ini_set('output_buffering', 'off');
        @ini_set('implicit_flush', '1');

        while (ob_get_level() > 0) {
            @ob_end_flush();
        }
        @ob_implicit_flush(true);

        if (!$lastEventId) {
            $lastEventId = $_SERVER['HTTP_LAST_EVENT_ID'] ?? null;
        }

        $sendEvent = function($id, $event, $data) {
            echo "id: $id\n";
            echo "event: $event\n";
            echo "data: " . json_encode($data) . "\n\n";
            if (ob_get_level() > 0) @ob_flush();
            @flush();
        };

        $sendHeartbeat = function() {
            echo ": ping\n\n";
            if (ob_get_level() > 0) @ob_flush();
            @flush();
        };
        
        echo "retry: 5000\n";
        if (ob_get_level() > 0) @ob_flush();
        @flush();

        $sendEvent(0, 'connected', ['message' => 'Connected to realtime stream']);
        
        $maxIterations = 600;
        $iteration = 0;
        $lastProcessedId = $lastEventId ? (int)$lastEventId : 0;

        $lastHeartbeatAt = time();
        $sleepMicros = 250000;
        $maxSleepMicros = 2000000;
        
        while ($iteration < $maxIterations && connection_aborted() === 0) {
            $events = $this->realtimeService->getPendingEvents($userId, $lastProcessedId);
            
            if (!empty($events)) {
                foreach ($events as $event) {
                    $eventData = json_decode($event['event_data'], true);
                    $sendEvent($event['id'], $event['event_type'], $eventData);
                    $lastProcessedId = $event['id'];
                }

                $sleepMicros = 150000;
                $iteration++;
                continue;
            }

            $now = time();
            if (($now - $lastHeartbeatAt) >= 15) {
                $sendHeartbeat();
                $lastHeartbeatAt = $now;
            }

            $sleepMicros = min((int)($sleepMicros * 1.3), $maxSleepMicros);
            usleep($sleepMicros);
            $iteration++;
        }

        $sendEvent(0, 'disconnected', ['message' => 'Stream ended']);
    }
}
