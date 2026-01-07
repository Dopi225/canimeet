<?php

require_once __DIR__ . '/../controllers/AnalyticsController.php';

$analyticsController = new AnalyticsController();

// Routes analytics (protégées, admin seulement)
$router->get('/analytics/metrics', function() use ($analyticsController) {
    $analyticsController->getMetrics($_GET);
}, ['Middleware::auth']);

$router->get('/analytics/conversion', function() use ($analyticsController) {
    $analyticsController->getConversionRate($_GET);
}, ['Middleware::auth']);

$router->get('/analytics/retention', function() use ($analyticsController) {
    $analyticsController->getRetentionRate($_GET);
}, ['Middleware::auth']);

$router->get('/analytics/match-rate', function() use ($analyticsController) {
    $analyticsController->getMatchRate($_GET);
}, ['Middleware::auth']);

$router->get('/analytics/engagement', function() use ($analyticsController) {
    $analyticsController->getEngagementRate($_GET);
}, ['Middleware::auth']);

