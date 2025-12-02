<?php

require_once __DIR__ . '/SecurityService.php';

class Response {
    private static function isProduction() {
        $config = require __DIR__ . '/../config/config.php';
        return ($config['environment'] ?? 'production') === 'production';
    }
    
    public static function success($data = null, $message = null, $statusCode = 200) {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        
        // Headers de cache pour PWA (stratégie Network First)
        // Les réponses GET peuvent être mises en cache, mais pas les POST/PUT/DELETE
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'GET' && $statusCode === 200) {
            // Cache court pour les données dynamiques (30 secondes)
            // Le service worker gère le cache offline
            header('Cache-Control: public, max-age=30, stale-while-revalidate=60');
            header('ETag: "' . md5(json_encode($data ?? [])) . '"');
        } else {
            // Pas de cache pour les mutations
            header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        }
        
        $response = ['success' => true];
        if ($message) $response['message'] = $message;
        if ($data !== null) {
            // Sanitizer les données de sortie pour éviter XSS
            // MAIS exclure les messages texte qui sont déjà sécurisés côté frontend
            $response['data'] = self::sanitizeDataSafely($data);
        }
        
        $json = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        
        // Compression pour les grandes réponses (>1KB)
        if (strlen($json) > 1024 && extension_loaded('zlib') && !ob_get_level()) {
            ob_start('ob_gzhandler');
            header('Content-Encoding: gzip');
        }
        
        echo $json;
        exit;
    }
    
    /**
     * Sanitize les données en excluant les messages texte qui sont déjà sécurisés
     */
    private static function sanitizeDataSafely($data) {
        if (is_array($data)) {
            $sanitized = [];
            foreach ($data as $key => $value) {
                // Ne pas sanitizer les messages texte (déjà sécurisés par le chiffrement et le frontend)
                if ($key === 'message_text' || $key === 'last_message') {
                    // Les messages sont déjà déchiffrés et doivent être affichés tels quels
                    // Le frontend se charge de l'échappement HTML si nécessaire
                    $sanitized[$key] = $value;
                } else {
                    $sanitized[$key] = self::sanitizeDataSafely($value);
                }
            }
            return $sanitized;
        }
        
        // Pour les autres types, utiliser la sanitization normale
        return SecurityService::sanitizeOutput($data);
    }

    public static function error($message, $statusCode = 400, $errors = null, $errorCode = null) {
        http_response_code($statusCode);
        header('Content-Type: application/json; charset=utf-8');
        $response = [
            'success' => false,
            'error' => $message
        ];
        if ($errors) {
            // Sanitizer les erreurs
            $response['errors'] = SecurityService::sanitizeOutput($errors);
        }
        if ($errorCode) {
            $response['error_code'] = $errorCode;
        }
        
        // En production, ne pas exposer les détails d'erreur sensibles
        if (self::isProduction() && $statusCode >= 500) {
            $response['error'] = 'Une erreur interne est survenue';
            unset($response['errors']);
        }
        
        echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
    
    /**
     * Gère les exceptions avec masquage des stack traces en production
     */
    public static function exception(Exception $e, $statusCode = 500) {
        $isProduction = self::isProduction();
        
        // Récupérer l'endpoint actuel
        $endpoint = $_SERVER['REQUEST_URI'] ?? 'unknown';
        
        // Enregistrer l'erreur dans le monitor (si 5xx)
        if ($statusCode >= 500 && $statusCode < 600) {
            if (class_exists('ErrorMonitor')) {
                ErrorMonitor::recordError(
                    $statusCode,
                    $endpoint,
                    $e->getMessage(),
                    [
                        'file' => $e->getFile(),
                        'line' => $e->getLine(),
                        'trace' => $e->getTraceAsString()
                    ]
                );
            }
        }
        
        http_response_code($statusCode);
        $response = [
            'success' => false,
            'error' => $isProduction ? 'Une erreur est survenue' : $e->getMessage()
        ];
        
        // En développement, inclure les détails
        if (!$isProduction) {
            $response['file'] = $e->getFile();
            $response['line'] = $e->getLine();
            $response['trace'] = $e->getTraceAsString();
        }
        
        // Logger l'erreur complète côté serveur
        Logger::error('Exception: ' . $e->getMessage(), [
            'file' => $e->getFile(),
            'line' => $e->getLine(),
            'trace' => $e->getTraceAsString(),
            'endpoint' => $endpoint,
            'status_code' => $statusCode
        ]);
        
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public static function paginated($data, $page, $limit, $total) {
        http_response_code(200);
        header('Content-Type: application/json; charset=utf-8');
        
        // Headers de cache pour PWA (GET uniquement)
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'GET') {
            header('Cache-Control: public, max-age=30, stale-while-revalidate=60');
            header('ETag: "' . md5(json_encode($data ?? [])) . '"');
        } else {
            header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
        }
        
        echo json_encode([
            'success' => true,
            'data' => self::sanitizeDataSafely($data),
            'pagination' => [
                'page' => (int)$page,
                'limit' => (int)$limit,
                'total' => (int)$total,
                'pages' => (int)ceil($total / $limit)
            ]
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }
}

