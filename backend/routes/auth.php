<?php
// Routes d'authentification
$router->post('/auth/register', 'AuthController@register');
$router->post('/auth/login', 'AuthController@login', ['Middleware::rateLimit']);
$router->post('/auth/refresh', 'AuthController@refresh', ['Middleware::rateLimit']);
$router->post('/auth/logout', 'AuthController@logout', ['Middleware::auth']);
$router->get('/auth/me', 'AuthController@me', ['Middleware::auth']);

