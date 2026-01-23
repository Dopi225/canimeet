<?php
// IMPORTANT : Extraire le chemin AVANT tout pour détecter les fichiers de diagnostic
$path = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH);
// Nettoyer le chemin : enlever /backend/public ou /api si présent
$path = preg_replace('#^/backend/public#', '', $path);
$path = preg_replace('#^/api#', '', $path);
// Normaliser : garder le slash initial, enlever le trailing slash sauf pour la racine
$path = rtrim($path, '/') ?: '/';

// Liste des fichiers de diagnostic qui doivent afficher les erreurs détaillées
$diagnosticFiles = ['diagnostic', 'healthz', 'debug-errors', 'debug_errors', 'minimal-test', 'test-backend'];

// Vérifier si c'est un fichier de diagnostic
$isDiagnosticFile = false;
if ($path !== '/') {
    $filePath = ltrim($path, '/');
    foreach ($diagnosticFiles as $diagFile) {
        if ($filePath === $diagFile || $filePath === $diagFile . '.php' || strpos($filePath, $diagFile) === 0) {
            $isDiagnosticFile = true;
            break;
        }
    }
}

// Déterminer l'environnement de manière sécurisée (sans charger config.php)
$isProduction = true; // Par défaut en production pour sécurité
if (file_exists(__DIR__ . '/../config/.env')) {
    $envContent = @file_get_contents(__DIR__ . '/../config/.env');
    if ($envContent && preg_match('/APP_ENV\s*=\s*(\w+)/', $envContent, $matches)) {
        $isProduction = strtolower(trim($matches[1])) === 'production';
    }
}

// Gestionnaire d'erreurs global pour capturer toutes les erreurs fatales
// SAUF pour les fichiers de diagnostic qui gèrent leurs propres erreurs
if (!$isDiagnosticFile) {
    register_shutdown_function(function() use ($isProduction) {
        $error = error_get_last();
        if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
            http_response_code(500);
            header('Content-Type: application/json');
            // Ne pas charger config.php ici pour éviter les boucles d'erreurs
            echo json_encode([
                'success' => false,
                'error' => $isProduction ? 'Une erreur interne est survenue' : $error['message'],
                'file' => $isProduction ? null : $error['file'],
                'line' => $isProduction ? null : $error['line']
            ]);
            exit;
        }
    });

    // Gestionnaire d'exceptions non capturées
    // 🔥 FIX PROD : Gère aussi les Error (PHP 7+)
    set_exception_handler(function($exception) use ($isProduction) {
        // 🔥 FIX PROD : Capturer l'exception dans Sentry (seulement si configuré)
        if (class_exists('SentryIntegration')) {
            try {
                // Vérifier que Sentry est initialisé avant d'appeler
                SentryIntegration::captureException($exception);
            } catch (Exception $e) {
                // Ignorer si Sentry échoue
            } catch (Error $e) {
                // Ignorer si Sentry échoue (PHP 7+)
            }
        }
        
        // Utiliser Response::exception si disponible, sinon fallback
        if (class_exists('Response')) {
            try {
                Response::exception($exception, 500);
            } catch (Exception $e) {
                // Si Response::exception échoue, fallback simple
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'success' => false,
                    'error' => $isProduction ? 'Une erreur est survenue' : $exception->getMessage()
                ], JSON_UNESCAPED_UNICODE);
                exit;
            } catch (Error $e) {
                // Gérer aussi les Error
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'success' => false,
                    'error' => $isProduction ? 'Une erreur est survenue' : $exception->getMessage()
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        } else {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            // Ne pas charger config.php ici pour éviter les boucles d'erreurs
            $message = ($exception instanceof Exception || $exception instanceof Error) 
                ? $exception->getMessage() 
                : 'Une erreur est survenue';
            $file = ($exception instanceof Exception || $exception instanceof Error) 
                ? $exception->getFile() 
                : null;
            $line = ($exception instanceof Exception || $exception instanceof Error) 
                ? $exception->getLine() 
                : null;
            echo json_encode([
                'success' => false,
                'error' => $isProduction ? 'Une erreur est survenue' : $message,
                'file' => $isProduction ? null : $file,
                'line' => $isProduction ? null : $line
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    });
    
    // 🔥 FIX PROD : Gestionnaire d'erreurs fatales (Error, pas Exception)
    set_error_handler(function($errno, $errstr, $errfile, $errline) use ($isProduction) {
        // Ne capturer que les erreurs fatales
        if (!in_array($errno, [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR, E_USER_ERROR])) {
            return false; // Laisser PHP gérer les autres
        }
        
        // Créer une Error pour la traiter comme une exception
        $error = new Error($errstr, $errno);
        $error->file = $errfile;
        $error->line = $errline;
        
        // Utiliser le gestionnaire d'exceptions
        if (class_exists('Response')) {
            try {
                Response::exception($error, 500);
            } catch (Exception $e) {
                http_response_code(500);
                header('Content-Type: application/json; charset=utf-8');
                echo json_encode([
                    'success' => false,
                    'error' => $isProduction ? 'Une erreur est survenue' : $errstr
                ], JSON_UNESCAPED_UNICODE);
                exit;
            }
        } else {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            echo json_encode([
                'success' => false,
                'error' => $isProduction ? 'Une erreur est survenue' : $errstr,
                'file' => $isProduction ? null : $errfile,
                'line' => $isProduction ? null : $errline
            ], JSON_UNESCAPED_UNICODE);
            exit;
        }
    });
}

// PRIORITÉ 1 : Servir directement les fichiers PHP qui existent dans le dossier public
// Cela permet d'accéder à diagnostic.php, healthz.php, etc. SANS charger les fichiers core
// CRITIQUE : Faire cela AVANT le chargement des fichiers core pour éviter les erreurs 500
if ($path !== '/') {
    // Normaliser le chemin pour la recherche de fichier (enlever slash initial)
    $filePath = ltrim($path, '/');
    
    // Essayer avec extension .php
    $phpFile = __DIR__ . '/' . $filePath . '.php';
    if (file_exists($phpFile) && is_file($phpFile)) {
        require_once $phpFile;
        exit;
    }
    // Essayer aussi si le chemin se termine déjà par .php
    if (substr($filePath, -4) === '.php') {
        $phpFile = __DIR__ . '/' . $filePath;
        if (file_exists($phpFile) && is_file($phpFile)) {
            require_once $phpFile;
            exit;
        }
    }
}

// PRIORITÉ 2 : Servir les fichiers statiques (uploads) avant le routage
if (preg_match('#^/uploads/#', $path)) {
    // SÉCURITÉ : empêcher la traversée de répertoires via /api/uploads/../...
    // (Le path est normalisé plus haut mais peut encore contenir ".." en entrée)
    $decodedPath = urldecode($path);
    if (strpos($decodedPath, '..') !== false) {
        http_response_code(400);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Invalid path']);
        exit;
    }

    $uploadsRoot = realpath(__DIR__ . '/uploads');
    if ($uploadsRoot === false) {
        http_response_code(500);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'Uploads directory not available']);
        exit;
    }

    $filePath = __DIR__ . $path;
    
    // Si le fichier n'existe pas avec l'extension demandée, essayer WebP
    // Les images sont converties en WebP mais l'URL en DB garde l'extension originale
    if (!file_exists($filePath) || !is_file($filePath)) {
        // Essayer la version WebP
        $webpPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $filePath);
        if (file_exists($webpPath) && is_file($webpPath)) {
            $filePath = $webpPath;
        }
    }
    
    // SÉCURITÉ : vérifier que le fichier final est bien DANS le dossier uploads
    // (realpath résout les symlinks et neutralise les chemins relatifs)
    $realFilePath = (file_exists($filePath) && is_file($filePath)) ? realpath($filePath) : false;
    if ($realFilePath !== false) {
        $uploadsRootWithSep = rtrim($uploadsRoot, DIRECTORY_SEPARATOR) . DIRECTORY_SEPARATOR;
        $realFilePathWithSep = rtrim($realFilePath, DIRECTORY_SEPARATOR);
        if (strpos($realFilePathWithSep, $uploadsRootWithSep) !== 0) {
            http_response_code(403);
            header('Content-Type: application/json');
            echo json_encode(['error' => 'Access denied']);
            exit;
        }
    }

    if ($realFilePath !== false && is_file($realFilePath)) {
        // Déterminer le type MIME
        $mimeType = mime_content_type($realFilePath);
        if (!$mimeType) {
            $extension = pathinfo($realFilePath, PATHINFO_EXTENSION);
            $mimeTypes = [
                'jpg' => 'image/jpeg',
                'jpeg' => 'image/jpeg',
                'png' => 'image/png',
                'gif' => 'image/gif',
                'webp' => 'image/webp',
            ];
            $mimeType = $mimeTypes[strtolower($extension)] ?? 'application/octet-stream';
        }
        
        header('Content-Type: ' . $mimeType);
        header('Content-Length: ' . filesize($realFilePath));
        header('Cache-Control: public, max-age=31536000'); // Cache 1 an
        readfile($realFilePath);
        exit;
    } else {
        http_response_code(404);
        header('Content-Type: application/json');
        echo json_encode(['error' => 'File not found']);
        exit;
    }
}

// Charger l'autoloader Composer (pour les dépendances)
if (file_exists(__DIR__ . '/../vendor/autoload.php')) {
    require_once __DIR__ . '/../vendor/autoload.php';
}

// Initialiser Sentry tôt pour capturer toutes les erreurs
require_once __DIR__ . '/../core/SentryIntegration.php';
SentryIntegration::init();

// MAINTENANT charger les fichiers core (seulement si ce n'est pas un fichier PHP direct)
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/JWT.php';
require_once __DIR__ . '/../core/Router.php';
require_once __DIR__ . '/../core/Middleware.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../core/Validator.php';
require_once __DIR__ . '/../core/FileUpload.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/PermissionChecker.php';
require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/MemoryCache.php';
require_once __DIR__ . '/../core/ErrorMonitor.php';
require_once __DIR__ . '/../core/CircuitBreaker.php';
require_once __DIR__ . '/../core/AsyncLogger.php';

// Initialiser les loggers
Logger::init();
AsyncLogger::init();

// Valider l'environnement au démarrage
require_once __DIR__ . '/../core/EnvironmentValidator.php';
try {
    EnvironmentValidator::validateAll();
} catch (Exception $e) {
    Logger::error('Environment validation failed', [
        'error' => $e->getMessage()
    ]);
    // Ne pas bloquer le démarrage, mais logger l'erreur
}

// Charger les contrôleurs
spl_autoload_register(function ($class) {
    $paths = [
        __DIR__ . '/../controllers/',
        __DIR__ . '/../services/',
        __DIR__ . '/../models/',
        __DIR__ . '/../core/'
    ];
    
    foreach ($paths as $path) {
        $file = $path . $class . '.php';
        if (file_exists($file)) {
            require_once $file;
            return;
        }
    }
});

// Middleware CORS
Middleware::cors();
Middleware::json();
Middleware::securityHeaders();

// Rate limiting (avant les routes pour limiter toutes les requêtes)
// Le middleware gère automatiquement les exclusions et les limites selon l'authentification
Middleware::rateLimit($path);

// Créer le router
$router = new Router();

// Routes d'authentification
require_once __DIR__ . '/../routes/auth.php';

// Routes utilisateurs
require_once __DIR__ . '/../routes/users.php';

// Routes animaux
require_once __DIR__ . '/../routes/pets.php';

// Routes matching
require_once __DIR__ . '/../routes/matches.php';

// Routes chat
require_once __DIR__ . '/../routes/chat.php';

// Routes likes
require_once __DIR__ . '/../routes/likes.php';

// Routes autres
require_once __DIR__ . '/../routes/other.php';

// Routes activités
require_once __DIR__ . '/../routes/activities.php';

// Routes signalements
require_once __DIR__ . '/../routes/reports.php';

// Routes blocage
require_once __DIR__ . '/../routes/blocks.php';

// Routes admin
require_once __DIR__ . '/../routes/admin.php';

// Routes notifications
require_once __DIR__ . '/../routes/notifications.php';
require_once __DIR__ . '/../routes/feedback.php';

// Routes subscription
require_once __DIR__ . '/../routes/subscription.php';
require_once __DIR__ . '/../routes/walk_status.php';
require_once __DIR__ . '/../routes/walk_history.php';
require_once __DIR__ . '/../routes/walk_social.php';
require_once __DIR__ . '/../routes/walk_experience.php';
require_once __DIR__ . '/../routes/push.php';

// Routes support
require_once __DIR__ . '/../routes/support.php';

// Routes analytics
require_once __DIR__ . '/../routes/analytics.php';

// Dispatch
$router->dispatch();

