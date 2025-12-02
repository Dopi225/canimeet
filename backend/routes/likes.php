<?php
// Routes likes
$router->post('/likes', 'LikeController@like', ['Middleware::auth']);
$router->get('/likes', 'LikeController@getLikes', ['Middleware::auth']);
$router->get('/likes/sent', 'LikeController@getSentLikes', ['Middleware::auth']);

