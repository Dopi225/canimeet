<?php
/**
 * Service Hotdeck Cache - Cache en mémoire pour les decks de matching
 * 
 * Génère et stocke dans le cache en mémoire (CacheService) les hotdecks 
 * (listes de profils pré-calculés) pour chaque utilisateur, permettant 
 * un affichage instantané après like/pass.
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';

class HotdeckService {
    private static $db = null;
    private static $ttl = 300; // 5 minutes
    private static $cacheType = 'hotdeck'; // Type pour TTL automatique
    
    private static function getDb() {
        if (self::$db === null) {
            self::$db = Database::getInstance();
        }
        return self::$db;
    }
    
    /**
     * Génère et stocke un hotdeck pour un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $petId ID du pet actif
     * @param int $limit Nombre de profils dans le deck
     * @return array Liste des pet IDs dans le deck
     */
    public static function generateHotdeck($userId, $petId, $limit = 20) {
        $db = self::getDb();
        
        try {
            // Utiliser le MatchingService existant pour générer les profils
            require_once __DIR__ . '/MatchingService.php';
            $matchingService = new MatchingService();
            
            // Récupérer les profils potentiels (avec buffer)
            $result = $matchingService->findPotentialMatches(
                $petId,
                $limit * 2, // Générer plus pour avoir un buffer
                0,
                null,
                null,
                true // Force refresh
            );
            
            $pets = is_array($result) && isset($result['pets']) 
                ? $result['pets'] 
                : (is_array($result) ? $result : []);
            
            // Extraire les IDs
            $petIds = array_map(function($pet) {
                return $pet['id'];
            }, array_slice($pets, 0, $limit));
            
            // Stocker dans Redis
            self::storeHotdeck($userId, $petIds);
            
            Logger::info('Hotdeck generated', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'count' => count($petIds)
            ]);
            
            return $petIds;
            
        } catch (Exception $e) {
            Logger::error('Failed to generate hotdeck', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
    
    /**
     * Récupère le hotdeck d'un utilisateur depuis le cache
     * 
     * @param int $userId ID de l'utilisateur
     * @return array|null Liste des pet IDs ou null si pas de deck
     */
    public static function getHotdeck($userId) {
        $key = CacheKeyBuilder::hotdeck($userId);
        
        try {
            $data = CacheService::get($key, self::$cacheType);
            return $data !== null ? $data : null;
            
        } catch (Exception $e) {
            Logger::error('Failed to get hotdeck from cache', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return null;
        }
    }
    
    /**
     * Stocke un hotdeck dans le cache
     * 
     * @param int $userId ID de l'utilisateur
     * @param array $petIds Liste des pet IDs
     */
    private static function storeHotdeck($userId, $petIds) {
        $key = CacheKeyBuilder::hotdeck($userId);
        
        try {
            CacheService::set($key, $petIds, self::$cacheType, self::$ttl);
            
        } catch (Exception $e) {
            Logger::error('Failed to store hotdeck in cache', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Invalide le hotdeck d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     */
    public static function invalidateHotdeck($userId) {
        $key = CacheKeyBuilder::hotdeck($userId);
        
        try {
            CacheService::delete($key);
            Logger::info('Hotdeck invalidated', ['user_id' => $userId]);
            
        } catch (Exception $e) {
            Logger::error('Failed to invalidate hotdeck', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Récupère le prochain profil depuis le hotdeck
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $currentPetId ID du pet actuellement affiché (à exclure)
     * @return int|null ID du prochain pet ou null
     */
    public static function getNextFromHotdeck($userId, $currentPetId = null) {
        $petIds = self::getHotdeck($userId);
        
        if (empty($petIds)) {
            return null;
        }
        
        // Filtrer le pet actuel
        if ($currentPetId !== null) {
            $petIds = array_filter($petIds, function($id) use ($currentPetId) {
                return $id != $currentPetId;
            });
        }
        
        // Retourner le premier
        return !empty($petIds) ? reset($petIds) : null;
    }
    
    /**
     * Vérifie si le cache est disponible
     * 
     * @return bool
     */
    public static function isAvailable() {
        try {
            // Tester le cache en stockant et récupérant une valeur test
            $testKey = 'hotdeck:test:' . time();
            $testValue = [1, 2, 3];
            CacheService::set($testKey, $testValue, self::$cacheType, 1);
            $retrieved = CacheService::get($testKey, self::$cacheType);
            CacheService::delete($testKey);
            return $retrieved === $testValue;
        } catch (Exception $e) {
            return false;
        }
    }
}

