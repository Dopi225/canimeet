<?php
// Routes activités
$router->get('/activities', 'ActivityController@getAll', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/activities/{id}', 'ActivityController@getOne', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/activities', 'ActivityController@create', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->put('/activities/{id}', 'ActivityController@update', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->delete('/activities/{id}', 'ActivityController@delete', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/activities/{id}/join', 'ActivityController@join', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/activities/{id}/leave', 'ActivityController@leave', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/activities/{id}/cancel', 'ActivityController@cancel', ['Middleware::auth', 'Middleware::requireMatchingReady']);

