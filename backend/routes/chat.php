<?php
// Routes chat
$router->get('/conversations', 'ChatController@getConversations', ['Middleware::auth']);
$router->get('/conversations/{id}/messages', 'ChatController@getMessages', ['Middleware::auth']);
$router->post('/conversations/{id}/messages', 'ChatController@sendMessage', ['Middleware::auth']);
$router->delete('/conversations/{id}', 'ChatController@deleteConversation', ['Middleware::auth']);

