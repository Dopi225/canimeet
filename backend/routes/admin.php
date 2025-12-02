<?php
// Routes admin
$router->get('/admin/audit-logs', 'AdminController@getAuditLogs', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/users/{id}/status', 'AdminController@updateUserStatus', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/pets/{id}/status', 'AdminController@updatePetStatus', ['Middleware::auth', 'Middleware::admin']);

