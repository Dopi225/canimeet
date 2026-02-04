<?php

require_once __DIR__ . '/SecurityService.php';

class Response {
    private static function isProduction() {
        try {
            // 🔥 FIX PROD : Vérifier d'abord $_ENV pour éviter de charger config.php si possible
            if (isset($_ENV['APP_ENV'])) {
                return $_ENV['APP_ENV'] === 'production';
            }
            
            $config = require __DIR__ . '/../config/config.php';
            return ($config['environment'] ?? 'production') === 'production';
        } catch (Exception $e) {
            // Si config.php échoue, supposer production par sécurité
            return ($_ENV['APP_ENV'] ?? 'production') === 'production';
        } catch (Error $e) {
            // Gérer aussi les Error
            return ($_ENV['APP_ENV'] ?? 'production') === 'production';
        }
    }
    
    public static function success($data = null, $message = null, $statusCode = 200) {
        // 🔥 FIX CLI : Ne pas envoyer de headers en mode CLI
        $isCli = php_sapi_name() === 'cli';
        if (!$isCli) {
            http_response_code($statusCode);
            header('Content-Type: application/json; charset=utf-8');
        }
        
        // Headers de cache pour PWA (stratégie Network First)
        // Les réponses GET peuvent être mises en cache, mais pas les POST/PUT/DELETE
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'GET' && $statusCode === 200) {
            // Détecter si ce sont des données dynamiques (matches, messages, notifications, conversations)
            $requestUri = $_SERVER['REQUEST_URI'] ?? '';
            $isDynamicData = preg_match('#/api/(matches|messages|notifications|conversations|activities|likes|potential-matches|location)#', $requestUri);
            
            if ($isDynamicData) {
                // Pas de cache pour les données dynamiques - toujours fraîches
                header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
                header('Pragma: no-cache');
            } else {
                // Cache court pour les données statiques (pets, profil, settings)
                header('Cache-Control: public, max-age=10, stale-while-revalidate=30');
                header('ETag: "' . md5(json_encode($data ?? [])) . '"');
            }
        } else {
            // Pas de cache pour les mutations
            header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
            header('Pragma: no-cache');
        }
        
        $response = ['success' => true];
        if ($message) $response['message'] = $message;
        if ($data !== null) {
            // Sanitizer les données de sortie pour éviter XSS
            // MAIS exclure les messages texte qui sont déjà sécurisés côté frontend
            $response['data'] = self::sanitizeDataSafely($data);
        }
        
        $json = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        
        // Compression intelligente : Brotli > GZIP > None
        // Compression pour les grandes réponses (>1KB)
        // Vérifier que les headers n'ont pas déjà été envoyés
        if (strlen($json) > 1024 && !headers_sent()) {
            $acceptEncoding = $_SERVER['HTTP_ACCEPT_ENCODING'] ?? '';
            $compressed = false;
            
            // Essayer Brotli d'abord (meilleure compression, ~20% de mieux que GZIP)
            // Vérifier que la fonction existe ET que l'extension est chargée
            if (strpos($acceptEncoding, 'br') !== false && 
                extension_loaded('brotli') && 
                function_exists('brotli_compress')) {
                try {
                    $compressedData = @call_user_func('brotli_compress', $json, 4); // Niveau 4 (bon compromis vitesse/compression)
                    if ($compressedData !== false && strlen($compressedData) > 0 && !headers_sent()) {
                        header('Content-Encoding: br');
                        $json = $compressedData;
                        $compressed = true;
                    }
                } catch (Exception $e) {
                    // Si Brotli échoue, continuer avec GZIP
                    if (class_exists('Logger')) {
                        Logger::warning('Response::success - Brotli compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    // Si fonction n'existe pas, continuer avec GZIP
                    if (class_exists('Logger')) {
                        Logger::warning('Response::success - Brotli function not available');
                    }
                }
            }
            
            // Fallback sur GZIP si Brotli n'est pas disponible
            if (!$compressed && strpos($acceptEncoding, 'gzip') !== false && extension_loaded('zlib') && !ob_get_level() && !headers_sent()) {
                try {
                    ob_start('ob_gzhandler');
                    header('Content-Encoding: gzip');
                    $compressed = true;
                } catch (Exception $e) {
                    // Si GZIP échoue, pas de compression
                    if (class_exists('Logger')) {
                        Logger::warning('Response::success - GZIP compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    // Ignorer les erreurs de compression
                }
            }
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
        // 🔥 FIX CLI : Ne pas envoyer de headers en mode CLI
        $isCli = php_sapi_name() === 'cli';
        if (!$isCli) {
            http_response_code($statusCode);
            header('Content-Type: application/json; charset=utf-8');
        }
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
        
        $json = json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        
        // Compression intelligente pour les erreurs aussi
        // Vérifier que les headers n'ont pas déjà été envoyés
        if (strlen($json) > 1024 && !headers_sent()) {
            $acceptEncoding = $_SERVER['HTTP_ACCEPT_ENCODING'] ?? '';
            $compressed = false;
            
            // Essayer Brotli d'abord
            if (strpos($acceptEncoding, 'br') !== false && 
                extension_loaded('brotli') && 
                function_exists('brotli_compress')) {
                try {
                    $compressedData = @call_user_func('brotli_compress', $json, 4);
                    if ($compressedData !== false && strlen($compressedData) > 0 && !headers_sent()) {
                        header('Content-Encoding: br');
                        $json = $compressedData;
                        $compressed = true;
                    }
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::error - Brotli compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::error - Brotli function not available');
                    }
                }
            }
            
            // Fallback sur GZIP
            if (!$compressed && strpos($acceptEncoding, 'gzip') !== false && extension_loaded('zlib') && !ob_get_level() && !headers_sent()) {
                try {
                    ob_start('ob_gzhandler');
                    header('Content-Encoding: gzip');
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::error - GZIP compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    // Ignorer les erreurs de compression
                }
            }
        }
        
        echo $json;
        exit;
    }
    
    /**
     * Gère les exceptions avec masquage des stack traces en production
     * 🔥 FIX PROD : Gère aussi les Error (PHP 7+)
     */
    public static function exception($e, $statusCode = 500) {
        // 🔥 FIX PROD : Accepter Exception et Error
        if (!($e instanceof Exception) && !($e instanceof Error)) {
            // Si ce n'est ni Exception ni Error, créer une exception générique
            $e = new Exception('Unknown error: ' . (is_string($e) ? $e : gettype($e)));
        }
        $isProduction = self::isProduction();
        
        // Récupérer l'endpoint actuel
        $endpoint = $_SERVER['REQUEST_URI'] ?? 'unknown';
        
        // Enregistrer l'erreur dans le monitor (si 5xx)
        if ($statusCode >= 500 && $statusCode < 600) {
            if (class_exists('ErrorMonitor')) {
                try {
                    $trace = method_exists($e, 'getTraceAsString') ? $e->getTraceAsString() : '';
                    ErrorMonitor::recordError(
                        $statusCode,
                        $endpoint,
                        $e->getMessage(),
                        [
                            'file' => $e->getFile(),
                            'line' => $e->getLine(),
                            'trace' => $trace
                        ]
                    );
                } catch (Exception $monitorError) {
                    // Ignorer si ErrorMonitor échoue
                } catch (Error $monitorError) {
                    // Ignorer si ErrorMonitor échoue
                }
            }
        }
        
        // 🔥 FIX CLI : Ne pas envoyer de headers en mode CLI
        $isCli = php_sapi_name() === 'cli';
        if (!$isCli) {
            http_response_code($statusCode);
        }
        
        $response = [
            'success' => false,
            'error' => $isProduction ? 'Une erreur est survenue' : $e->getMessage()
        ];
        
        // En développement, inclure les détails
        if (!$isProduction) {
            $response['file'] = $e->getFile();
            $response['line'] = $e->getLine();
            $response['trace'] = method_exists($e, 'getTraceAsString') ? $e->getTraceAsString() : '';
        }
        
        // Logger l'erreur complète côté serveur (seulement si Logger est disponible)
        if (class_exists('Logger')) {
            try {
                $trace = method_exists($e, 'getTraceAsString') ? $e->getTraceAsString() : '';
                Logger::error('Exception: ' . $e->getMessage(), [
                    'file' => $e->getFile(),
                    'line' => $e->getLine(),
                    'trace' => $trace,
                    'endpoint' => $endpoint,
                    'status_code' => $statusCode
                ]);
            } catch (Exception $logError) {
                // Ignorer si le logger échoue
            } catch (Error $logError) {
                // Ignorer si le logger échoue
            }
        }
        
        if ($isCli) {
            // En mode CLI, afficher l'erreur en texte brut
            echo "❌ Erreur: " . $response['error'] . "\n";
            if (!$isProduction) {
                echo "   Fichier: " . $response['file'] . "\n";
                echo "   Ligne: " . $response['line'] . "\n";
            }
        } else {
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode($response, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
        exit;
    }

    public static function paginated($data, $page, $limit, $total) {
        // 🔥 FIX CLI : Ne pas envoyer de headers en mode CLI
        $isCli = php_sapi_name() === 'cli';
        if (!$isCli) {
            http_response_code(200);
            header('Content-Type: application/json; charset=utf-8');
        }
        
        // Headers de cache pour PWA (GET uniquement)
        $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
        if ($method === 'GET') {
            // Détecter si ce sont des données dynamiques
            $requestUri = $_SERVER['REQUEST_URI'] ?? '';
            $isDynamicData = preg_match('#/api/(matches|messages|notifications|conversations|activities|likes|potential-matches|location)#', $requestUri);
            
            if ($isDynamicData) {
                // Pas de cache pour les données dynamiques - toujours fraîches
                header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
                header('Pragma: no-cache');
            } else {
                // Cache court pour les données statiques
                header('Cache-Control: public, max-age=10, stale-while-revalidate=30');
                header('ETag: "' . md5(json_encode($data ?? [])) . '"');
            }
        } else {
            header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
            header('Pragma: no-cache');
        }
        
        $json = json_encode([
            'success' => true,
            'data' => self::sanitizeDataSafely($data),
            'pagination' => [
                'page' => (int)$page,
                'limit' => (int)$limit,
                'total' => (int)$total,
                'pages' => (int)ceil($total / $limit)
            ]
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        
        // Compression intelligente pour les réponses paginées
        // Vérifier que les headers n'ont pas déjà été envoyés
        if (strlen($json) > 1024 && !headers_sent()) {
            $acceptEncoding = $_SERVER['HTTP_ACCEPT_ENCODING'] ?? '';
            $compressed = false;
            
            // Essayer Brotli d'abord
            if (strpos($acceptEncoding, 'br') !== false && 
                extension_loaded('brotli') && 
                function_exists('brotli_compress')) {
                try {
                    $compressedData = @call_user_func('brotli_compress', $json, 4);
                    if ($compressedData !== false && strlen($compressedData) > 0 && !headers_sent()) {
                        header('Content-Encoding: br');
                        $json = $compressedData;
                        $compressed = true;
                    }
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::paginated - Brotli compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::paginated - Brotli function not available');
                    }
                }
            }
            
            // Fallback sur GZIP
            if (!$compressed && strpos($acceptEncoding, 'gzip') !== false && extension_loaded('zlib') && !ob_get_level() && !headers_sent()) {
                try {
                    ob_start('ob_gzhandler');
                    header('Content-Encoding: gzip');
                } catch (Exception $e) {
                    if (class_exists('Logger')) {
                        Logger::warning('Response::paginated - GZIP compression failed', [
                            'error' => $e->getMessage()
                        ]);
                    }
                } catch (Error $e) {
                    // Ignorer les erreurs de compression
                }
            }
        }
        
        echo $json;
        exit;
    }
}

