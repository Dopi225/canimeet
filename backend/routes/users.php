<?php
// Routes utilisateurs
// IMPORTANT: Les routes spécifiques doivent être définies AVANT les routes avec paramètres
$router->get('/users/profile', 'UserController@getProfile', ['Middleware::auth']);
$router->put('/users/profile', 'UserController@updateProfile', ['Middleware::auth']);
$router->get('/users/stats', 'UserController@getStats', ['Middleware::auth']);
$router->delete('/users/profile', 'UserController@deleteAccount', ['Middleware::auth']);
$router->post('/users/profile-picture', 'UserController@updateProfilePicture', ['Middleware::auth']);
$router->get('/users/settings', 'UserController@getSettings', ['Middleware::auth']);
$router->put('/users/settings', 'UserController@updateSettings', ['Middleware::auth']);
// Route avec paramètre en dernier
$router->get('/users/{id}', 'UserController@getProfile', ['Middleware::auth']);

