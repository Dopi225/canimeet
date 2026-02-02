<?php

// Routes notifications
$notificationController = new NotificationController();

// GET /api/notifications - Liste des notifications
$router->get('/notifications', [$notificationController, 'getAll'], ['Middleware::auth']);

// GET /api/notifications/unread-count - Nombre de notifications non lues
$router->get('/notifications/unread-count', [$notificationController, 'getUnreadCount'], ['Middleware::auth']);

// PUT /api/notifications/{id}/read - Marquer une notification comme lue
$router->put('/notifications/{id}/read', [$notificationController, 'markAsRead'], ['Middleware::auth']);

// PUT /api/notifications/read-all - Marquer toutes les notifications comme lues
$router->put('/notifications/read-all', [$notificationController, 'markAllAsRead'], ['Middleware::auth']);

// DELETE /api/notifications/{id} - Supprimer une notification
$router->delete('/notifications/{id}', [$notificationController, 'delete'], ['Middleware::auth']);

