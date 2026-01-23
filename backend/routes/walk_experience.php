<?php
// Routes expérience de balade (éviter les pièges UX)
$walkExperienceController = new WalkExperienceController();

// 🔥 PIÈGE 2 : Boucle de consolidation après balade
$router->post('/walk-experience/feedback', [$walkExperienceController, 'saveFeedback'], ['Middleware::auth']);

// 🔥 PIÈGE 3 : Carte vide - Statistiques ville
$router->get('/walk-experience/city-stats', [$walkExperienceController, 'getCityStats'], ['Middleware::auth']);

// 🔥 PIÈGE 7 : Premier bon souvenir
$router->get('/walk-experience/first-moment', [$walkExperienceController, 'getFirstGoodMoment'], ['Middleware::auth']);

// 🔥 PIÈGE 1 : Signal social léger
$router->post('/walk-experience/social-signal', [$walkExperienceController, 'updateSocialSignal'], ['Middleware::auth']);

// 🔥 PIÈGE 6 : Récompense GPS upgrade
$router->post('/walk-experience/gps-upgrade-reward', [$walkExperienceController, 'markGpsUpgradeRewardShown'], ['Middleware::auth']);
