<?php
// Routes admin
$router->get('/admin/audit-logs', 'AdminController@getAuditLogs', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/likes', 'AdminController@getLikes', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/users', 'AdminController@getUsers', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/users/{id}/activity', 'AdminController@getUserActivity', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/users/{id}/subscription', 'AdminController@getUserSubscription', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/users/{id}/limits', 'AdminController@getUserLimitOverrides', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/users/{id}', 'AdminController@getUserDetail', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/users/{id}/status', 'AdminController@updateUserStatus', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/users/{id}/subscription', 'AdminController@updateUserSubscription', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/users/{id}/limits', 'AdminController@updateUserLimitOverrides', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/pets', 'AdminController@getPets', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/pets/{id}/status', 'AdminController@updatePetStatus', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour le matching
$router->delete('/admin/likes/{id}', 'AdminController@deleteLike', ['Middleware::auth', 'Middleware::admin']);
$router->put('/admin/matches/{id}', 'AdminController@updateMatchStatus', ['Middleware::auth', 'Middleware::admin']);
$router->delete('/admin/activities/{id}', 'AdminController@cancelActivity', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/conversations', 'AdminController@getConversations', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/conversations/{id}/messages', 'AdminController@getConversationMessages', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/export/users', 'AdminController@exportUsers', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/export/likes', 'AdminController@exportLikes', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/export/audit', 'AdminController@exportAudit', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/matching/stats', 'AdminController@getMatchingStats', ['Middleware::auth', 'Middleware::admin']);
$router->delete('/admin/matching/reset-all-likes', 'AdminController@resetAllLikes', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour analytics
$router->get('/admin/analytics', 'AnalyticsController@getStats', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour logs
$router->get('/admin/logs', 'AdminController@getLogs', ['Middleware::auth', 'Middleware::admin']);

// Routes admin pour le monitoring des paiements
$router->get('/admin/monitoring/conversions', 'AdminController@getConversionMetrics', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/monitoring/cancellations', 'AdminController@getCancellationStats', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/monitoring/payment-errors', 'AdminController@getPaymentErrors', ['Middleware::auth', 'Middleware::admin']);
$router->get('/admin/monitoring/payment-error-stats', 'AdminController@getPaymentErrorStats', ['Middleware::auth', 'Middleware::admin']);

