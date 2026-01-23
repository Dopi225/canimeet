<?php
// Routes historique des balades (Phase 2 - Feedback, Phase 3 - Historique)
$router->get('/walk-history', 'WalkHistoryController@getHistory', ['Middleware::auth']);
$router->get('/walk-history/weekly-stats', 'WalkHistoryController@getWeeklyStats', ['Middleware::auth']);
$router->post('/walk-history/{id}/feedback', 'WalkHistoryController@submitFeedback', ['Middleware::auth']);

