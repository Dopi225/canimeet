<?php
// Routes autres
$router->post('/location', 'LocationController@updateLocation', ['Middleware::auth']);
$router->get('/location', 'LocationController@getLocation', ['Middleware::auth']);

// Routes captcha
$router->post('/captcha/challenge', 'CaptchaController@generateChallenge');
$router->get('/captcha/check', 'CaptchaController@check');

// Routes CSRF
$router->get('/csrf/token', 'CsrfController@getToken');

// Routes temps réel (SSE)
// SÉCURITÉ : Le token est maintenant dans un cookie HTTP-only au lieu de l'URL
$router->post('/realtime/setup', 'RealtimeController@setup', ['Middleware::auth']);
$router->get('/realtime/events', 'RealtimeController@streamEvents');

// Route pour les statistiques de cache (admin uniquement)
$router->get('/cache/stats', 'CacheController@getStats', ['Middleware::auth']);

// ============================================================
// PHASE 1 – Tracking produit (auth requis)
// ============================================================
// IMPORTANT: route nouvelle, sans impact sur l'existant.
$router->post('/tracking', 'TrackingController@track', ['Middleware::auth']);

