<?php

/**
 * Logger asynchrone non bloquant pour améliorer les performances
 * Utilise une queue en mémoire pour éviter de bloquer les requêtes
 */
class AsyncLogger {
    private static $queue = [];
    private static $maxQueueSize = 100;
    private static $logDir = __DIR__ . '/../logs';
    private static $enabled = true;
    private static $isFlushing = false;

    public static function init() {
        if (!is_dir(self::$logDir)) {
            mkdir(self::$logDir, 0755, true);
        }
        
        // Enregistrer la fonction de flush au shutdown
        register_shutdown_function([self::class, 'flush']);
    }

    /**
     * Ajoute un log à la queue (non bloquant)
     */
    public static function log($level, $message, $context = []) {
        if (!self::$enabled) {
            return;
        }

        // Si la queue est pleine, flush immédiatement
        if (count(self::$queue) >= self::$maxQueueSize) {
            self::flush();
        }

        // Ajouter à la queue
        self::$queue[] = [
            'level' => $level,
            'message' => $message,
            'context' => $context,
            'timestamp' => date('Y-m-d H:i:s')
        ];
    }

    /**
     * Écrit tous les logs en attente (appelé au shutdown ou manuellement)
     */
    public static function flush() {
        if (self::$isFlushing || empty(self::$queue)) {
            return;
        }

        self::$isFlushing = true;
        $logs = self::$queue;
        self::$queue = [];

        $logFile = self::$logDir . '/' . date('Y-m-d') . '.log';
        $logContent = '';

        foreach ($logs as $log) {
            // Nettoyer le contexte des données personnelles
            $context = Logger::sanitizeContext($log['context']);
            $contextStr = !empty($context) ? ' ' . json_encode($context) : '';
            $logContent .= "[{$log['timestamp']}] [{$log['level']}] {$log['message']}$contextStr" . PHP_EOL;
        }

        // Écrire en une seule fois (plus performant)
        if (!empty($logContent)) {
            @file_put_contents($logFile, $logContent, FILE_APPEND | LOCK_EX);
        }

        self::$isFlushing = false;
    }

    /**
     * Vide la queue immédiatement (pour les logs critiques)
     */
    public static function flushImmediate() {
        self::flush();
    }
}

