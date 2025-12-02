<?php
// Routes signalements
$router->post('/reports', 'ReportController@create', ['Middleware::auth']);

// Routes admin pour signalements
$router->get('/admin/reports', 'ReportController@getAll', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/reports/{id}', 'ReportController@getOne', ['Middleware::auth', 'Middleware::admin']);
$router->post('/admin/reports/{id}/action', 'ReportController@action', ['Middleware::auth', 'Middleware::admin']);

