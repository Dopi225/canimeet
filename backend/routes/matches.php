<?php
// Routes matching
$router->get('/matches/potential', 'MatchController@getPotentialMatches', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/matches/potential/prefetch', 'MatchController@getPotentialMatchesPrefetch', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/matches', 'MatchController@getMatches', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/matches/{id}', 'MatchController@getOne', ['Middleware::auth', 'Middleware::requireMatchingReady']);

