<?php
// Routes likes
$router->post('/likes', 'LikeController@like', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/likes', 'LikeController@getLikes', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/likes/sent', 'LikeController@getSentLikes', ['Middleware::auth', 'Middleware::requireMatchingReady']);

