<?php
// Routes animaux
$router->get('/pets', 'PetController@getAll', ['Middleware::auth']);
$router->get('/pets/{id}', 'PetController@getOne', ['Middleware::auth']);
$router->post('/pets', 'PetController@create', ['Middleware::auth']);
$router->put('/pets/{id}', 'PetController@update', ['Middleware::auth']);
$router->patch('/pets/{id}', 'PetController@patch', ['Middleware::auth']);
$router->delete('/pets/{id}', 'PetController@delete', ['Middleware::auth']);
$router->post('/pets/{id}/images', 'PetController@uploadImage', ['Middleware::auth']);
$router->delete('/pets/{id}/images/{imageId}', 'PetController@deleteImage', ['Middleware::auth']);
$router->put('/pets/{id}/preferences', 'PetController@updatePreferences', ['Middleware::auth']);
$router->put('/pets/{id}/heat-period', 'PetController@updateHeatPeriod', ['Middleware::auth']);

