<?php
// Routes admin
$router->get('/admin/audit-logs', 'AdminController@getAuditLogs', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/users/{id}/status', 'AdminController@updateUserStatus', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/pets/{id}/status', 'AdminController@updatePetStatus', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour le matching
$router->get('/admin/matching/stats', 'AdminController@getMatchingStats', ['Middleware::auth', 'Middleware::admin']);
$router->delete('/admin/matching/reset-all-likes', 'AdminController@resetAllLikes', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour analytics
$router->get('/admin/analytics', 'AnalyticsController@getStats', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour logs
$router->get('/admin/logs', 'AdminController@getLogs', ['Middleware::auth', 'Middleware::admin']);

