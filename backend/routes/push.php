<?php
// Routes pour les Push Notifications natives
$pushController = new PushNotificationController();

// Récupérer la clé publique VAPID
$router->get('/push/vapid-public-key', [$pushController, 'getVapidPublicKey'], ['Middleware::auth']);

// S'abonner aux push notifications
$router->post('/push/subscribe', [$pushController, 'subscribe'], ['Middleware::auth']);

// Se désabonner des push notifications
$router->post('/push/unsubscribe', [$pushController, 'unsubscribe'], ['Middleware::auth']);

