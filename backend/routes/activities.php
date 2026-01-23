<?php
// Routes activités
$router->get('/activities', 'ActivityController@getAll', ['Middleware::auth']);
$router->get('/activities/{id}', 'ActivityController@getOne', ['Middleware::auth']);
$router->post('/activities', 'ActivityController@create', ['Middleware::auth']);
$router->put('/activities/{id}', 'ActivityController@update', ['Middleware::auth']);
$router->delete('/activities/{id}', 'ActivityController@delete', ['Middleware::auth']);
$router->post('/activities/{id}/join', 'ActivityController@join', ['Middleware::auth']);
$router->post('/activities/{id}/leave', 'ActivityController@leave', ['Middleware::auth']);
$router->post('/activities/{id}/cancel', 'ActivityController@cancel', ['Middleware::auth']);

