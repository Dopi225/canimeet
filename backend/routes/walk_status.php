<?php
// Routes statuts de balade temps réel (Phase 1 - Rétention)
$walkStatusController = new WalkStatusController();

$router->get('/walk-status/my', [$walkStatusController, 'getMyStatus'], ['Middleware::auth']);
$router->get('/walk-status/my/all', [$walkStatusController, 'getAllMyWalks'], ['Middleware::auth']); // 🔥 NOUVEAU : Toutes les balades actives de l'utilisateur
$router->post('/walk-status/update', [$walkStatusController, 'updateStatus'], ['Middleware::auth']);
$router->get('/walk-status/nearby', [$walkStatusController, 'getNearby'], ['Middleware::auth']);
$router->get('/walk-status/all', [$walkStatusController, 'getAll'], ['Middleware::auth']);
$router->post('/walk-status/end', [$walkStatusController, 'endWalk'], ['Middleware::auth']);

// NOUVEAU : Endpoint optimisé pour la carte vivante
$router->get('/walk-status/map-data', [$walkStatusController, 'getMapData'], ['Middleware::auth']);

