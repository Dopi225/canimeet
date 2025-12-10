<?php
// Routes matching
$router->get('/matches/potential', 'MatchController@getPotentialMatches', ['Middleware::auth']);
$router->get('/matches/potential/prefetch', 'MatchController@getPotentialMatchesPrefetch', ['Middleware::auth']);
$router->get('/matches', 'MatchController@getMatches', ['Middleware::auth']);
$router->get('/matches/{id}', 'MatchController@getOne', ['Middleware::auth']);

