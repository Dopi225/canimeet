<?php


/**
 * Intégration Sentry pour PHP
 * Initialise et configure Sentry pour le monitoring des erreurs backend
 */

// 🔥 FIX PROD : Charger le stub Sentry pour Intelephense (si Sentry n'est pas installé)
// Protéger le chargement pour éviter les erreurs si le fichier n'existe pas
if (!class_exists('\Sentry\SentrySdk')) {
    $stubFile = __DIR__ . '/sentry-stub.php';
    if (file_exists($stubFile)) {
        require_once $stubFile;
    }
}

class SentryIntegration {
    private static $initialized = false;
    
    /**
     * Initialise Sentry si le DSN est configuré
     */
    public static function init() {
        if (self::$initialized) {
            return;
        }
        
        $sentryDsn = $_ENV['SENTRY_DSN'] ?? getenv('SENTRY_DSN') ?? null;
        
        if (!$sentryDsn) {
            return; // Sentry non configuré
        }
        
        // Vérifier si Sentry est disponible
        if (!class_exists('\Sentry\SentrySdk') && !function_exists('sentry_init')) {
            // Sentry non installé, on continue sans
            return;
        }
        
        try {
            // Utiliser la fonction sentry_init si disponible, sinon la classe
            if (function_exists('sentry_init')) {
                sentry_init([
                    'dsn' => $sentryDsn,
                    'environment' => $_ENV['APP_ENV'] ?? 'production',
                    'traces_sample_rate' => floatval($_ENV['SENTRY_TRACES_SAMPLE_RATE'] ?? 0.1),
                ]);
            } else {
                \Sentry\init([
                'dsn' => $sentryDsn,
                'environment' => $_ENV['APP_ENV'] ?? 'production',
                'traces_sample_rate' => floatval($_ENV['SENTRY_TRACES_SAMPLE_RATE'] ?? 0.1),
                'before_send' => function (\Sentry\Event $event, ?\Sentry\EventHint $hint): ?\Sentry\Event {
                    // Filtrer les erreurs sensibles
                    if (isset($event->getRequest()['url']) && 
                        strpos($event->getRequest()['url'], '/auth/') !== false) {
                        return null; // Ne pas logger les erreurs d'auth
                    }
                    
                    return $event;
                },
                'ignore_exceptions' => [
                    // Ignorer certaines exceptions non critiques
                ],
                ]);
            }
            
            self::$initialized = true;
            
            if (class_exists('Logger')) {
                Logger::info('Sentry initialisé pour le backend');
            }
        } catch (\Exception $e) {
            if (class_exists('Logger')) {
                Logger::warning('Erreur lors de l\'initialisation de Sentry', [
                    'error' => $e->getMessage()
                ]);
            }
        }
    }
    
    /**
     * Capture une exception
     */
    public static function captureException(\Throwable $exception, $context = []) {
        if (!self::$initialized) { 
            return;
        }
        
        // 🔥 FIX PROD : Vérifier que Sentry est disponible avant d'appeler
        if (!function_exists('\Sentry\captureException') && !function_exists('sentry_capture_exception')) {
            return;
        }
        
        try {
            if (function_exists('\Sentry\captureException')) {
                \Sentry\captureException($exception);
            } elseif (function_exists('sentry_capture_exception')) {
                sentry_capture_exception($exception);
            }
            if (!empty($context)) {
                if (function_exists('\Sentry\configureScope')) {
                    \Sentry\configureScope(function (\Sentry\State\Scope $scope) use ($context): void {
                        $scope->setContext('custom', $context);
                    });
                }
            }
        } catch (\Exception $e) {
            // Ne pas faire échouer si Sentry échoue
        } catch (\Error $e) {
            // Ne pas faire échouer si Sentry échoue (PHP 7+)
        }
    }
    
    /**
     * Capture un message
     */
    public static function captureMessage($message, $level = 'info', $context = []) {
        if (!self::$initialized) {
            return;
        }
        
        // 🔥 FIX PROD : Vérifier que Sentry est disponible avant d'appeler
        if (!function_exists('\Sentry\captureMessage') && !function_exists('sentry_capture_message')) {
            return;
        }
        
        try {
            // Mapper le niveau vers les constantes Sentry
            $levelMap = [
                'debug' => \Sentry\Severity::debug(),
                'info' => \Sentry\Severity::info(),
                'warning' => \Sentry\Severity::warning(),
                'error' => \Sentry\Severity::error(),
                'fatal' => \Sentry\Severity::fatal(),
            ];
            $sentryLevel = $levelMap[strtolower($level)] ?? \Sentry\Severity::info();
            
            if (function_exists('\Sentry\captureMessage')) {
                \Sentry\captureMessage($message, $sentryLevel);
            } elseif (function_exists('sentry_capture_message')) {
                sentry_capture_message($message, $sentryLevel);
            }
            if (!empty($context)) {
                if (function_exists('\Sentry\configureScope')) {
                    \Sentry\configureScope(function (\Sentry\State\Scope $scope) use ($context): void {
                        $scope->setContext('custom', $context);
                    });
                }
            }
        } catch (\Exception $e) {
            // Ne pas faire échouer si Sentry échoue
        } catch (\Error $e) {
            // Ne pas faire échouer si Sentry échoue (PHP 7+)
        }
    }
    
    /**
     * Définit le contexte utilisateur
     */
    public static function setUser($user) {
        if (!self::$initialized) {
            return;
        }
        
        // 🔥 FIX PROD : Vérifier que Sentry est disponible avant d'appeler
        if (!function_exists('\Sentry\configureScope')) {
            return;
        }
        
        try {
            \Sentry\configureScope(function (\Sentry\State\Scope $scope) use ($user): void {
                $scope->setUser([
                    'id' => $user['id'] ?? null,
                    'username' => $user['username'] ?? null,
                    // Ne PAS inclure email, password, etc. (RGPD)
                ]);
            });
        } catch (\Exception $e) {
            // Ne pas faire échouer si Sentry échoue
        } catch (\Error $e) {
            // Ne pas faire échouer si Sentry échoue (PHP 7+)
        }
    }
    
    /**
     * Ajoute du contexte
     */
    public static function setContext($key, $context) {
        if (!self::$initialized) {
            return;
        }
        
        // 🔥 FIX PROD : Vérifier que Sentry est disponible avant d'appeler
        if (!function_exists('\Sentry\configureScope')) {
            return;
        }
        
        try {
            \Sentry\configureScope(function (\Sentry\State\Scope $scope) use ($key, $context): void {
                $scope->setContext($key, $context);
            });
        } catch (\Exception $e) {
            // Ne pas faire échouer si Sentry échoue
        } catch (\Error $e) {
            // Ne pas faire échouer si Sentry échoue (PHP 7+)
        }
    }
}

