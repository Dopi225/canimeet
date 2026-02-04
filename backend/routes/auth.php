<?php
// Routes d'authentification
$router->post('/auth/register', 'AuthController@register');
$router->post('/auth/login', 'AuthController@login', ['Middleware::rateLimit']);
$router->post('/auth/refresh', 'AuthController@refresh', ['Middleware::rateLimit']);
$router->post('/auth/logout', 'AuthController@logout', ['Middleware::auth']);
$router->get('/auth/me', 'AuthController@me', ['Middleware::auth']);
$router->get('/auth/verify-email', 'AuthController@verifyEmail');
$router->post('/auth/send-verification-email', 'AuthController@sendVerificationEmail', ['Middleware::auth']);

// Mot de passe oublié et réinitialisation
$router->post('/auth/forgot-password', 'AuthController@forgotPassword', ['Middleware::rateLimit']);
$router->post('/auth/reset-password', 'AuthController@resetPassword', ['Middleware::rateLimit']);
$router->post('/auth/change-password', 'AuthController@changePassword', ['Middleware::auth']);

