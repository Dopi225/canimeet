<?php
// Routes autres
$router->post('/location', 'LocationController@updateLocation', ['Middleware::auth']);
$router->get('/location', 'LocationController@getLocation', ['Middleware::auth']);

// Routes captcha
$router->post('/captcha/challenge', 'CaptchaController@generateChallenge');
$router->get('/captcha/check', 'CaptchaController@check');

// Routes CSRF
$router->get('/csrf/token', 'CsrfController@getToken');

