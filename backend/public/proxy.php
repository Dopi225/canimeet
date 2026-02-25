<?php
/**
 * Proxy interne pour masquer les endpoints sensibles
 * Toutes les requêtes sensibles passent par ce proxy
 */

@require_once __DIR__ . '/../config/load_env.php';
$proxyEnabled = filter_var($_ENV['ENABLE_PROXY_ENDPOINT'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
if (!$proxyEnabled) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/JWT.php';
require_once __DIR__ . '/../core/Middleware.php';
require_once __DIR__ . '/../core/Response.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Router.php';

// Initialiser la session pour CSRF
if (session_status() === PHP_SESSION_NONE) {
    session_start();
}

// Middleware de sécurité
Middleware::cors();
Middleware::json();
Middleware::securityHeaders();

// Endpoints sensibles qui doivent passer par le proxy
$sensitiveEndpoints = [
    '/auth',
    '/match',
    '/messages',
    '/reports',
    '/activities',
    '/admin',
    '/blocks',
];

$path = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$path = preg_replace('#^/backend/public/proxy\.php#', '', $path);
$path = preg_replace('#^/api/proxy#', '', $path);
$path = rtrim($path, '/') ?: '/';

// Vérifier si l'endpoint est sensible
$isSensitive = false;
foreach ($sensitiveEndpoints as $endpoint) {
    if (strpos($path, $endpoint) === 0) {
        $isSensitive = true;
        break;
    }
}

if (!$isSensitive) {
    // Rediriger vers l'API normale
    header('Location: /api' . $path);
    exit;
}

// Vérifier CSRF pour les requêtes modifiantes
if (in_array($_SERVER['REQUEST_METHOD'], ['POST', 'PUT', 'PATCH', 'DELETE'])) {
    $csrfToken = $_SERVER['HTTP_X_CSRF_TOKEN'] ?? $_POST['csrf_token'] ?? null;
    if (!$csrfToken || !SecurityService::verifyCsrfToken($csrfToken)) {
        Response::error('Invalid CSRF token', 403);
    }
}

// Vérifier l'authentification pour les endpoints protégés
if ($path !== '/auth/login' && $path !== '/auth/register') {
    Middleware::auth();
}

// Router vers le bon endpoint
$router = new Router();

// Charger toutes les routes
require_once __DIR__ . '/../routes/auth.php';
require_once __DIR__ . '/../routes/users.php';
require_once __DIR__ . '/../routes/pets.php';
require_once __DIR__ . '/../routes/matches.php';
require_once __DIR__ . '/../routes/chat.php';
require_once __DIR__ . '/../routes/likes.php';
require_once __DIR__ . '/../routes/other.php';
require_once __DIR__ . '/../routes/activities.php';
require_once __DIR__ . '/../routes/reports.php';
require_once __DIR__ . '/../routes/blocks.php';
require_once __DIR__ . '/../routes/admin.php';
require_once __DIR__ . '/../routes/notifications.php';
require_once __DIR__ . '/../routes/walk_status.php';
require_once __DIR__ . '/../routes/walk_history.php';
require_once __DIR__ . '/../routes/walk_experience.php';
require_once __DIR__ . '/../routes/push.php';

// Dispatch
$router->dispatch();

