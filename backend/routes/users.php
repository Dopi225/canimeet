<?php
// Routes utilisateurs
// IMPORTANT: Les routes spécifiques doivent être définies AVANT les routes avec paramètres
$router->get('/users/profile', 'UserController@getProfile', ['Middleware::auth']);
$router->put('/users/profile', 'UserController@updateProfile', ['Middleware::auth']);
$router->get('/users/stats', 'UserController@getStats', ['Middleware::auth']);
$router->delete('/users/me', 'UserController@deleteAccount', ['Middleware::auth']);
$router->get('/users/me/export', 'UserController@exportData', ['Middleware::auth']);
$router->post('/users/profile-picture', 'UserController@updateProfilePicture', ['Middleware::auth']);
$router->get('/users/settings', 'UserController@getSettings', ['Middleware::auth']);
$router->put('/users/settings', 'UserController@updateSettings', ['Middleware::auth']);
$router->get('/users/rgpd-consents', 'UserController@getRgpdConsents', ['Middleware::auth']);
$router->put('/users/rgpd-consents', 'UserController@updateRgpdConsents', ['Middleware::auth']);
// HOTFIX 2025-12-11: Routes block/report avec ID utilisateur dans l'URL (avant la route générique)
$router->post('/users/{id}/block', 'BlockController@blockUserById', ['Middleware::auth']);
$router->post('/users/{id}/report', 'ReportController@reportUserById', ['Middleware::auth']);
// Route avec paramètre en dernier
$router->get('/users/{id}', 'UserController@getProfile', ['Middleware::auth']);

