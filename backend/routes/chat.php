<?php
// Routes chat
$router->get('/conversations', 'ChatController@getConversations', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->get('/conversations/{id}/messages', 'ChatController@getMessages', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/conversations/{id}/messages', 'ChatController@sendMessage', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->post('/conversations/{id}/typing', 'ChatController@setTyping', ['Middleware::auth', 'Middleware::requireMatchingReady']);
$router->delete('/conversations/{id}', 'ChatController@deleteConversation', ['Middleware::auth', 'Middleware::requireMatchingReady']);

