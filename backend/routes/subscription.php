<?php
// Routes subscription
$router->get('/subscription', 'SubscriptionController@getCurrent', ['Middleware::auth']);
$router->get('/subscription/limits', 'SubscriptionController@getLimits', ['Middleware::auth']);
$router->get('/subscription/success', 'SubscriptionController@successRedirect'); // Redirection après paiement Stripe (sans auth)
$router->post('/subscription/checkout', 'SubscriptionController@createCheckoutSession', ['Middleware::auth']);
$router->post('/subscription/webhook', 'SubscriptionController@webhook'); // Pas d'auth pour webhook Stripe
$router->post('/subscription/cancel', 'SubscriptionController@cancel', ['Middleware::auth']);
$router->get('/subscription/invoices', 'SubscriptionController@getInvoices', ['Middleware::auth']);
$router->post('/subscription/check-action', 'SubscriptionController@checkAction', ['Middleware::auth']);
$router->post('/subscription/use-rewind', 'SubscriptionController@useRewind', ['Middleware::auth']);

