<?php
/**
 * Système de monitoring et d'alerting pour les erreurs 5xx
 * Détecte les erreurs répétées et envoie des alertes
 */

// Les dépendances seront chargées via index.php
// Ne pas require ici pour éviter les problèmes de chargement circulaire

class ErrorMonitor {
    private static $errorCounts = [];
    private static $errorThreshold = 5; // Nombre d'erreurs avant alerte
    private static $timeWindow = 300; // Fenêtre de temps en secondes (5 minutes)
    private static $alertCooldown = 1800; // Délai entre alertes (30 minutes)
    private static $lastAlertTime = null;
    
    /**
     * Log un message si Logger est disponible
     */
    private static function log($level, $message, $context = []) {
        if (class_exists('Logger')) {
            Logger::$level($message, $context);
        }
    }
    
    /**
     * Enregistre une erreur 5xx
     * @param int $statusCode Code de statut HTTP
     * @param string $endpoint Endpoint concerné
     * @param string $errorMessage Message d'erreur
     * @param array $context Contexte supplémentaire
     */
    public static function recordError($statusCode, $endpoint, $errorMessage, $context = []) {
        // Ne monitorer que les erreurs 5xx
        if ($statusCode < 500 || $statusCode >= 600) {
            return;
        }
        
        $now = time();
        $key = md5($endpoint . '_' . $statusCode);
        
        // Initialiser si nécessaire
        if (!isset(self::$errorCounts[$key])) {
            self::$errorCounts[$key] = [
                'count' => 0,
                'first_error' => $now,
                'last_error' => $now,
                'errors' => []
            ];
        }
        
        // Nettoyer les erreurs anciennes (hors de la fenêtre)
        $data = &self::$errorCounts[$key];
        $data['errors'] = array_filter($data['errors'], function($timestamp) use ($now) {
            return ($now - $timestamp) < self::$timeWindow;
        });
        
        // Ajouter la nouvelle erreur
        $data['errors'][] = $now;
        $data['count'] = count($data['errors']);
        $data['last_error'] = $now;
        
        // Logger l'erreur avec contexte structuré
        self::log('error', "ErrorMonitor: 5xx error detected", [
            'status_code' => $statusCode,
            'endpoint' => $endpoint,
            'error_message' => $errorMessage,
            'error_count' => $data['count'],
            'time_window' => self::$timeWindow,
            'context' => $context
        ]);
        
        // Vérifier si on doit alerter
        if ($data['count'] >= self::$errorThreshold) {
            self::checkAndAlert($endpoint, $statusCode, $data);
        }
    }
    
    /**
     * Vérifie et envoie une alerte si nécessaire
     * @param string $endpoint
     * @param int $statusCode
     * @param array $data
     */
    private static function checkAndAlert($endpoint, $statusCode, $data) {
        $now = time();
        
        // Vérifier le cooldown
        if (self::$lastAlertTime !== null && ($now - self::$lastAlertTime) < self::$alertCooldown) {
            return; // Trop tôt pour une nouvelle alerte
        }
        
        // Envoyer l'alerte
        self::sendAlert($endpoint, $statusCode, $data);
        self::$lastAlertTime = $now;
    }
    
    /**
     * Envoie une alerte (log structuré + potentiellement email/webhook)
     * @param string $endpoint
     * @param int $statusCode
     * @param array $data
     */
    private static function sendAlert($endpoint, $statusCode, $data) {
        $alert = [
            'type' => '5xx_error_threshold_exceeded',
            'severity' => 'high',
            'endpoint' => $endpoint,
            'status_code' => $statusCode,
            'error_count' => $data['count'],
            'time_window_seconds' => self::$timeWindow,
            'first_error' => date('Y-m-d H:i:s', $data['first_error']),
            'last_error' => date('Y-m-d H:i:s', $data['last_error']),
            'timestamp' => date('Y-m-d H:i:s')
        ];
        
        // Logger l'alerte
        self::log('error', "ErrorMonitor: ALERT - 5xx threshold exceeded", $alert);
        
        // Envoyer l'alerte via AlertingService
        if (class_exists('AlertingService')) {
            try {
                $alertingService = new AlertingService();
                $alertingService->sendAlert(
                    'error_threshold',
                    "Trop d'erreurs 5xx détectées",
                    "{$data['count']} erreurs {$statusCode} sur {$endpoint} en " . self::$timeWindow . " secondes",
                    $alert,
                    'high'
                );
            } catch (\Exception $e) {
                self::log('error', "ErrorMonitor: Erreur lors de l'envoi d'alerte", [
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        // Intégration Sentry PHP (si disponible)
        if (function_exists('sentry_capture_message')) {
            sentry_capture_message("5xx errors threshold exceeded", [
                'level' => 'error',
                'extra' => $alert
            ]);
        }
    }
    
    /**
     * Retourne les statistiques d'erreurs
     * @return array
     */
    public static function getStats() {
        $stats = [];
        $now = time();
        
        foreach (self::$errorCounts as $key => $data) {
            // Nettoyer les erreurs anciennes
            $data['errors'] = array_filter($data['errors'], function($timestamp) use ($now) {
                return ($now - $timestamp) < self::$timeWindow;
            });
            $data['count'] = count($data['errors']);
            
            if ($data['count'] > 0) {
                $stats[] = [
                    'endpoint' => $data['endpoint'] ?? 'unknown',
                    'status_code' => $data['status_code'] ?? 500,
                    'error_count' => $data['count'],
                    'first_error' => date('Y-m-d H:i:s', $data['first_error']),
                    'last_error' => date('Y-m-d H:i:s', $data['last_error'])
                ];
            }
        }
        
        return $stats;
    }
    
    /**
     * Réinitialise les compteurs d'erreurs
     */
    public static function reset() {
        self::$errorCounts = [];
        self::$lastAlertTime = null;
    }
}

