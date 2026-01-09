<?php
/**
 * Helper pour standardiser la gestion d'erreurs et la validation dans les contrôleurs
 * 
 * Utilisation :
 * - ControllerHelper::handleRequest() : Wrapper pour gérer automatiquement les erreurs
 * - ControllerHelper::getJsonInput() : Récupère et valide le JSON input
 * - ControllerHelper::validateInput() : Valide les entrées avec sanitization
 */

class ControllerHelper {
    /**
     * Wrapper pour gérer automatiquement les erreurs dans un contrôleur
     * 
     * @param callable $callback Fonction à exécuter
     * @param array $context Contexte pour les logs (controller, method, etc.)
     * @return mixed Résultat du callback
     */
    public static function handleRequest(callable $callback, array $context = []) {
        try {
            return $callback();
        } catch (PDOException $e) {
            Logger::error('Database error in controller', array_merge($context, [
                'error' => $e->getMessage(),
                'error_code' => $e->getCode()
            ]));
            Response::error('Erreur de base de données', 500);
        } catch (Exception $e) {
            Logger::error('Exception in controller', array_merge($context, [
                'error' => $e->getMessage(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ]));
            Response::exception($e, 500);
        }
    }
    
    /**
     * Récupère et valide le JSON input depuis php://input
     * 
     * @param bool $required Si true, lance une erreur si le JSON est vide
     * @return array Données JSON décodées et validées
     * @throws Exception Si le JSON est invalide
     */
    public static function getJsonInput($required = true) {
        $rawInput = file_get_contents('php://input');
        
        if (empty($rawInput)) {
            if ($required) {
                Response::error('Invalid request data', 400);
            }
            return [];
        }
        
        $data = json_decode($rawInput, true);
        
        if (json_last_error() !== JSON_ERROR_NONE) {
            Logger::warning('Invalid JSON input', [
                'json_error' => json_last_error_msg(),
                'input_preview' => substr($rawInput, 0, 100)
            ]);
            Response::error('Invalid JSON format', 400);
        }
        
        if (!is_array($data)) {
            Response::error('Request data must be an object', 400);
        }
        
        return $data;
    }
    
    /**
     * Valide et sanitize les entrées utilisateur
     * 
     * @param array $data Données à valider
     * @param array $rules Règles de validation
     * @return array Données sanitizées
     * @throws Exception Si validation échoue
     */
    public static function validateInput(array $data, array $rules = []) {
        try {
            // Sanitization d'abord
            $sanitized = Validator::sanitizeInput($data);
            
            // Validation si des règles sont fournies
            if (!empty($rules)) {
                $validator = new Validator();
                if (!$validator->validate($sanitized, $rules)) {
                    Response::error('Validation failed', 400, $validator->getErrors());
                }
            }
            
            return $sanitized;
        } catch (Exception $e) {
            // Si sanitizeInput lance une exception (SQL injection, XSS), la propager
            Logger::warning('Input validation failed', [
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
    }
    
    /**
     * Valide un ID numérique depuis les paramètres
     * 
     * @param mixed $id ID à valider
     * @param string $fieldName Nom du champ pour le message d'erreur
     * @return int ID validé
     */
    public static function validateId($id, $fieldName = 'id') {
        if (empty($id) || !is_numeric($id)) {
            Response::error("Invalid {$fieldName}", 400);
        }
        
        $id = (int)$id;
        if ($id <= 0) {
            Response::error("{$fieldName} must be a positive integer", 400);
        }
        
        return $id;
    }
    
    /**
     * 🔥 CORRECTION : Valide les coordonnées GPS avec validation stricte
     * 
     * @param float|null $latitude Latitude
     * @param float|null $longitude Longitude
     * @return array ['latitude' => float, 'longitude' => float] ou null si non fourni
     */
    public static function validateCoordinates($latitude, $longitude) {
        if ($latitude === null && $longitude === null) {
            return null;
        }
        
        // 🔥 CORRECTION : Validation stricte - les deux doivent être fournis ensemble
        if (($latitude !== null && $longitude === null) || ($latitude === null && $longitude !== null)) {
            Response::error('Latitude and longitude must be provided together', 400);
        }
        
        // 🔥 CORRECTION : Validation que les valeurs sont numériques
        if ($latitude !== null && !is_numeric($latitude)) {
            Response::error('Latitude must be a valid number', 400);
        }
        
        if ($longitude !== null && !is_numeric($longitude)) {
            Response::error('Longitude must be a valid number', 400);
        }
        
        if ($latitude !== null) {
            $lat = (float)$latitude;
            // 🔥 CORRECTION : Validation stricte des plages
            if ($lat < -90 || $lat > 90 || is_nan($lat) || is_infinite($lat)) {
                Response::error('Latitude must be between -90 and 90', 400);
            }
        }
        
        if ($longitude !== null) {
            $lon = (float)$longitude;
            // 🔥 CORRECTION : Validation stricte des plages
            if ($lon < -180 || $lon > 180 || is_nan($lon) || is_infinite($lon)) {
                Response::error('Longitude must be between -180 and 180', 400);
            }
        }
        
        return [
            'latitude' => $latitude !== null ? (float)$latitude : null,
            'longitude' => $longitude !== null ? (float)$longitude : null
        ];
    }
    
    /**
     * Vérifie que l'utilisateur est authentifié
     * 
     * @return int User ID
     */
    public static function requireAuth() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        return $userId;
    }
}

