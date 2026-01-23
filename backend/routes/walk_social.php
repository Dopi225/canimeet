<?php
// Routes fonctionnalités sociales autour des balades
$walkSocialController = new WalkSocialController();

// Tracking des vues
$router->post('/walk-social/track-view', [$walkSocialController, 'trackView'], ['Middleware::auth']);
$router->get('/walk-social/view-count', [$walkSocialController, 'getViewCount'], ['Middleware::auth']);
$router->get('/walk-social/view-notifications', [$walkSocialController, 'getViewNotifications'], ['Middleware::auth']);

// Streaks
$router->get('/walk-social/streak', [$walkSocialController, 'getStreak'], ['Middleware::auth']);
$router->post('/walk-social/update-streak', [$walkSocialController, 'updateStreak'], ['Middleware::auth']);

// Badges
$router->get('/walk-social/badges', [$walkSocialController, 'getBadges'], ['Middleware::auth']);

// Statistiques sociales
$router->get('/walk-social/stats', [$walkSocialController, 'getSocialStats'], ['Middleware::auth']);
$router->get('/walk-social/zone-active', [$walkSocialController, 'isZoneActive'], ['Middleware::auth']);
$router->get('/walk-social/social-history', [$walkSocialController, 'getSocialHistory'], ['Middleware::auth']);

