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
// Note: Pas de middleware auth car EventSource ne supporte pas les headers personnalisés
// L'authentification est gérée directement dans RealtimeController via query string
$router->get('/realtime/events', 'RealtimeController@streamEvents');

