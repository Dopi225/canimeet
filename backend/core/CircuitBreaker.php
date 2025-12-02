<?php
/**
 * Circuit Breaker Pattern
 * Protège contre les appels répétés à des services défaillants
 * Après N échecs, le circuit s'ouvre et retourne immédiatement une erreur
 * Après un délai, le circuit passe en "half-open" pour tester la récupération
 */

// Les dépendances seront chargées via index.php
// Ne pas require ici pour éviter les problèmes de chargement circulaire

class CircuitBreaker {
    private static $states = [];
    private static $failureCounts = [];
    private static $lastFailureTimes = [];
    
    // Configuration par défaut
    private static $defaultConfig = [
        'failureThreshold' => 5,      // Nombre d'échecs avant ouverture
        'timeout' => 60,              // Délai avant tentative de récupération (secondes)
        'halfOpenMaxAttempts' => 3   // Nombre max de tentatives en half-open
    ];
    
    /**
     * Log un message si Logger est disponible
     */
    private static function log($level, $message, $context = []) {
        if (class_exists('Logger')) {
            Logger::$level($message, $context);
        }
    }
    
    /**
     * Vérifie si le circuit est ouvert (service indisponible)
     * @param string $service Nom du service
     * @param array $config Configuration personnalisée
     * @return bool True si le circuit est ouvert, false sinon
     */
    public static function isOpen($service, $config = []) {
        $config = array_merge(self::$defaultConfig, $config);
        
        // Si pas d'échecs enregistrés, circuit fermé (OK)
        if (!isset(self::$failureCounts[$service]) || self::$failureCounts[$service] < $config['failureThreshold']) {
            return false;
        }
        
        // Vérifier si on peut tenter une récupération (half-open)
        if (isset(self::$lastFailureTimes[$service])) {
            $timeSinceLastFailure = time() - self::$lastFailureTimes[$service];
            
            if ($timeSinceLastFailure >= $config['timeout']) {
                // Passer en half-open
                self::$states[$service] = 'half-open';
                return false; // Permettre une tentative
            }
        }
        
        // Circuit ouvert
        self::$states[$service] = 'open';
        return true;
    }
    
    /**
     * Enregistre un succès (ferme le circuit)
     * @param string $service Nom du service
     */
    public static function recordSuccess($service) {
        self::$failureCounts[$service] = 0;
        self::$states[$service] = 'closed';
        unset(self::$lastFailureTimes[$service]);
    }
    
    /**
     * Enregistre un échec (peut ouvrir le circuit)
     * @param string $service Nom du service
     * @param array $config Configuration personnalisée
     */
    public static function recordFailure($service, $config = []) {
        $config = array_merge(self::$defaultConfig, $config);
        
        if (!isset(self::$failureCounts[$service])) {
            self::$failureCounts[$service] = 0;
        }
        
        self::$failureCounts[$service]++;
        self::$lastFailureTimes[$service] = time();
        
        // Si en half-open et échec, rouvrir le circuit
        if (isset(self::$states[$service]) && self::$states[$service] === 'half-open') {
            self::$states[$service] = 'open';
            self::log('warning', "CircuitBreaker: Circuit reopened for service $service after half-open failure");
        }
        
        // Si seuil atteint, ouvrir le circuit
        if (self::$failureCounts[$service] >= $config['failureThreshold']) {
            self::$states[$service] = 'open';
            self::log('error', "CircuitBreaker: Circuit opened for service $service", [
                'failure_count' => self::$failureCounts[$service],
                'threshold' => $config['failureThreshold']
            ]);
        }
    }
    
    /**
     * Exécute une fonction avec protection circuit breaker
     * @param string $service Nom du service
     * @param callable $callback Fonction à exécuter
     * @param mixed $fallback Valeur de fallback si circuit ouvert
     * @param array $config Configuration
     * @return mixed Résultat de la fonction ou fallback
     */
    public static function execute($service, $callback, $fallback = null, $config = []) {
        // Vérifier si le circuit est ouvert
        if (self::isOpen($service, $config)) {
            self::log('warning', "CircuitBreaker: Circuit open for $service, using fallback");
            return $fallback;
        }
        
        try {
            $result = $callback();
            // Succès : fermer le circuit
            self::recordSuccess($service);
            return $result;
        } catch (Exception $e) {
            // Échec : enregistrer et potentiellement ouvrir le circuit
            self::recordFailure($service, $config);
            self::log('warning', "CircuitBreaker: Failure for $service", [
                'error' => $e->getMessage()
            ]);
            
            // Si circuit ouvert maintenant, retourner fallback
            if (self::isOpen($service, $config)) {
                return $fallback;
            }
            
            // Sinon, propager l'exception
            throw $e;
        }
    }
    
    /**
     * Retourne l'état actuel du circuit
     * @param string $service Nom du service
     * @return string 'closed', 'open', ou 'half-open'
     */
    public static function getState($service) {
        return self::$states[$service] ?? 'closed';
    }
    
    /**
     * Réinitialise le circuit breaker pour un service
     * @param string $service Nom du service
     */
    public static function reset($service) {
        unset(self::$states[$service]);
        unset(self::$failureCounts[$service]);
        unset(self::$lastFailureTimes[$service]);
    }
}

