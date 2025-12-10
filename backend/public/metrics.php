<?php
/**
 * Endpoint Prometheus Metrics
 * 
 * Expose les métriques au format Prometheus.
 * 
 * Usage: GET /metrics
 */

require_once __DIR__ . '/../core/PrometheusMetrics.php';

PrometheusMetrics::handleMetricsEndpoint();

