<?php
/**
 * Service de métriques Prometheus
 * 
 * Expose les métriques au format Prometheus pour monitoring.
 */

class PrometheusMetrics {
    private static $metrics = [];
    private static $initialized = false;
    
    /**
     * Initialise le système de métriques
     */
    public static function init() {
        if (self::$initialized) {
            return;
        }
        
        self::$metrics = [
            'matching_requests_total' => 0,
            'matching_requests_vector' => 0,
            'matching_requests_heuristic' => 0,
            'matching_fallback_total' => 0,
            'matching_latency_seconds' => [],
            'embedding_generation_total' => 0,
            'embedding_generation_errors' => 0,
            'event_outbox_processed_total' => 0,
            'event_outbox_failed_total' => 0,
            'hotdeck_cache_hits' => 0,
            'hotdeck_cache_misses' => 0,
        ];
        
        self::$initialized = true;
    }
    
    /**
     * Incrémente un compteur
     */
    public static function increment($metric, $labels = []) {
        self::init();
        
        $key = self::buildKey($metric, $labels);
        if (!isset(self::$metrics[$key])) {
            self::$metrics[$key] = 0;
        }
        self::$metrics[$key]++;
    }
    
    /**
     * Enregistre une valeur d'histogramme
     */
    public static function observe($metric, $value, $labels = []) {
        self::init();
        
        $key = self::buildKey($metric, $labels);
        if (!isset(self::$metrics[$key])) {
            self::$metrics[$key] = [];
        }
        self::$metrics[$key][] = $value;
    }
    
    /**
     * Construit une clé pour les métriques avec labels
     */
    private static function buildKey($metric, $labels) {
        if (empty($labels)) {
            return $metric;
        }
        
        $labelParts = [];
        foreach ($labels as $k => $v) {
            $labelParts[] = "{$k}=\"{$v}\"";
        }
        return $metric . '{' . implode(',', $labelParts) . '}';
    }
    
    /**
     * Exporte les métriques au format Prometheus
     */
    public static function export() {
        self::init();
        
        $output = "# HELP matching_requests_total Total number of matching requests\n";
        $output .= "# TYPE matching_requests_total counter\n";
        
        foreach (self::$metrics as $key => $value) {
            if (is_array($value)) {
                // Histogramme
                $count = count($value);
                $sum = array_sum($value);
                $output .= "{$key}_count {$count}\n";
                $output .= "{$key}_sum {$sum}\n";
            } else {
                // Compteur
                $output .= "{$key} {$value}\n";
            }
        }
        
        return $output;
    }
    
    /**
     * Endpoint HTTP pour Prometheus
     */
    public static function handleMetricsEndpoint() {
        header('Content-Type: text/plain; version=0.0.4');
        echo self::export();
        exit;
    }
}

