<?php
/**
 * Endpoint Prometheus Metrics
 * 
 * Expose les métriques au format Prometheus.
 * 
 * Usage: GET /metrics
 */

@require_once __DIR__ . '/../config/load_env.php';
$metricsEnabled = filter_var($_ENV['ENABLE_METRICS_ENDPOINT'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
if (!$metricsEnabled) {
    http_response_code(404);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['success' => false, 'error' => 'Not found']);
    exit;
}

require_once __DIR__ . '/../core/PrometheusMetrics.php';

PrometheusMetrics::handleMetricsEndpoint();

