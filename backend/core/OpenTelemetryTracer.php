<?php
/**
 * Service de tracing OpenTelemetry
 * 
 * Génère des traces pour le monitoring distribué.
 * 
 * Note: Implémentation simplifiée. Pour production, utiliser SDK OpenTelemetry PHP.
 */

class OpenTelemetryTracer {
    private static $spans = [];
    private static $enabled = false;
    
    /**
     * Active le tracing
     */
    public static function enable() {
        self::$enabled = true;
    }
    
    /**
     * Désactive le tracing
     */
    public static function disable() {
        self::$enabled = false;
    }
    
    /**
     * Démarre un span
     */
    public static function startSpan($name, $attributes = []) {
        if (!self::$enabled) {
            return null;
        }
        
        $span = [
            'name' => $name,
            'start_time' => microtime(true),
            'attributes' => $attributes,
            'trace_id' => self::generateTraceId(),
            'span_id' => self::generateSpanId(),
        ];
        
        self::$spans[] = $span;
        
        return $span['span_id'];
    }
    
    /**
     * Termine un span
     */
    public static function endSpan($spanId, $status = 'OK', $attributes = []) {
        if (!self::$enabled) {
            return;
        }
        
        foreach (self::$spans as &$span) {
            if ($span['span_id'] === $spanId) {
                $span['end_time'] = microtime(true);
                $span['duration'] = ($span['end_time'] - $span['start_time']) * 1000; // ms
                $span['status'] = $status;
                $span['attributes'] = array_merge($span['attributes'], $attributes);
                break;
            }
        }
    }
    
    /**
     * Ajoute un événement au span
     */
    public static function addEvent($spanId, $name, $attributes = []) {
        if (!self::$enabled) {
            return;
        }
        
        foreach (self::$spans as &$span) {
            if ($span['span_id'] === $spanId) {
                if (!isset($span['events'])) {
                    $span['events'] = [];
                }
                $span['events'][] = [
                    'name' => $name,
                    'time' => microtime(true),
                    'attributes' => $attributes,
                ];
                break;
            }
        }
    }
    
    /**
     * Génère un trace ID
     */
    private static function generateTraceId() {
        return bin2hex(random_bytes(16));
    }
    
    /**
     * Génère un span ID
     */
    private static function generateSpanId() {
        return bin2hex(random_bytes(8));
    }
    
    /**
     * Exporte les spans (pour envoi à OpenTelemetry Collector)
     */
    public static function export() {
        return self::$spans;
    }
    
    /**
     * Nettoie les spans exportés
     */
    public static function flush() {
        self::$spans = [];
    }
}

