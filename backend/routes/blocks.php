<?php
// Routes blocage
$router->post('/blocks', 'BlockController@create', ['Middleware::auth']);
$router->get('/blocks', 'BlockController@getAll', ['Middleware::auth']);
$router->delete('/blocks/{id}', 'BlockController@delete', ['Middleware::auth']);

