<?php
// Gestionnaire d'erreurs global pour capturer toutes les erreurs fatales
register_shutdown_function(function() {
    $error = error_get_last();
    if ($error && in_array($error['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
        http_response_code(500);
        header('Content-Type: application/json');
        $isProduction = (require __DIR__ . '/../config/config.php')['environment'] ?? 'production' === 'production';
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
set_exception_handler(function($exception) {
    http_response_code(500);
    header('Content-Type: application/json');
    $isProduction = (require __DIR__ . '/../config/config.php')['environment'] ?? 'production' === 'production';
    echo json_encode([
        'success' => false,
        'error' => $isProduction ? 'Une erreur est survenue' : $exception->getMessage(),
        'file' => $isProduction ? null : $exception->getFile(),
        'line' => $isProduction ? null : $exception->getLine()
    ]);
    exit;
});

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/JWT.php';
require_once __DIR__ . '/../core/Router.php';
require_once __DIR__ . '/../core/Middleware.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../core/Validator.php';
require_once __DIR__ . '/../core/FileUpload.php';
require_once __DIR__ . '/../core/Logger.php';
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

// Servir les fichiers statiques (uploads) avant le routage
$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
// Nettoyer le chemin : enlever /backend/public ou /api si présent
$path = preg_replace('#^/backend/public#', '', $path);
$path = preg_replace('#^/api#', '', $path);
// Normaliser : garder le slash initial, enlever le trailing slash sauf pour la racine
$path = rtrim($path, '/') ?: '/';

// Si la requête est pour un fichier upload, le servir directement
if (preg_match('#^/uploads/#', $path)) {
    $filePath = __DIR__ . $path;
    if (file_exists($filePath) && is_file($filePath)) {
        // Déterminer le type MIME
        $mimeType = mime_content_type($filePath);
        if (!$mimeType) {
            $extension = pathinfo($filePath, PATHINFO_EXTENSION);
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
        header('Content-Length: ' . filesize($filePath));
        header('Cache-Control: public, max-age=31536000'); // Cache 1 an
        readfile($filePath);
        exit;
    } else {
        http_response_code(404);
        echo json_encode(['error' => 'File not found']);
        exit;
    }
}

// Servir directement les fichiers PHP qui existent dans le dossier public
// Cela permet d'accéder à healthz.php et autres fichiers PHP directement
// PRIORITÉ : Vérifier AVANT le router pour éviter les 404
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

// Dispatch
$router->dispatch();

