<?php
/**
 * Routeur pour le serveur PHP intégré (php -S).
 * En dev, toutes les requêtes non-fichiers sont envoyées vers index.php.
 * Sans ce script, /api/... et /backend/public/... renverraient 404.
 */
$uri = urldecode(parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH));

// Servir les fichiers statiques qui existent (uploads, .php de diagnostic, etc.)
if ($uri !== '/' && $uri !== '') {
    $file = __DIR__ . $uri;
    if (is_file($file)) {
        return false; // Laisser le serveur servir le fichier
    }
    // Fichier avec .php explicite
    if (pathinfo($uri, PATHINFO_EXTENSION) !== 'php' && is_file(__DIR__ . $uri . '.php')) {
        return false;
    }
}

require __DIR__ . '/index.php';
