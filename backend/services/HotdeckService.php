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
    
    // Cache statique en mémoire PHP pour accès ultra-rapide (< 1ms)
    private static $memoryCache = [];
    private static $memoryCacheTimestamps = [];
    private static $memoryCacheTTL = 60; // 1 minute en mémoire (plus court que CacheService)
    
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
            // CRITIQUE : Exclure les profils récemment likés/passés (dans les 5 dernières minutes)
            // pour éviter qu'ils réapparaissent dans le nouveau hotdeck
            $recentlySwipedIds = self::getRecentlySwipedPets($petId, 5); // 5 minutes
            
            // Utiliser le MatchingService existant pour générer les profils
            require_once __DIR__ . '/MatchingService.php';
            $matchingService = new MatchingService();
            
            // Récupérer les profils potentiels (avec buffer)
            $result = $matchingService->findPotentialMatches(
                $petId,
                $limit * 3, // Générer plus pour avoir un buffer après filtrage
                0,
                null,
                null,
                true // Force refresh - ignore le cache
            );
            
            $pets = is_array($result) && isset($result['pets']) 
                ? $result['pets'] 
                : (is_array($result) ? $result : []);
            
            // CRITIQUE : Filtrer les profils récemment swipés AVANT de créer le hotdeck
            if (!empty($recentlySwipedIds)) {
                $pets = array_filter($pets, function($pet) use ($recentlySwipedIds) {
                    return !in_array($pet['id'], $recentlySwipedIds);
                });
                // Réindexer le tableau après filtrage
                $pets = array_values($pets);
            }
            
            // Extraire les IDs
            $petIds = array_map(function($pet) {
                return $pet['id'];
            }, array_slice($pets, 0, $limit));
            
            // Stocker dans le cache
            self::storeHotdeck($userId, $petIds);
            
            Logger::info('Hotdeck generated', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'count' => count($petIds),
                'excluded_recent' => count($recentlySwipedIds)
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
     * Récupère les IDs des profils récemment swipés (likés ou passés)
     * pour les exclure de la génération du hotdeck
     * 
     * @param int $petId ID du pet actif
     * @param int $minutes Nombre de minutes à considérer comme "récent"
     * @return array Liste des pet IDs récemment swipés
     */
    public static function getRecentlySwipedPets($petId, $minutes = 5) {
        $db = self::getDb();
        
        try {
            // Récupérer les likes et passes des X dernières minutes
            $cutoffTime = date('Y-m-d H:i:s', time() - ($minutes * 60));
            
            $recentSwipes = $db->fetchAll(
                "SELECT DISTINCT to_pet_id 
                 FROM likes 
                 WHERE from_pet_id = ? 
                 AND created_at >= ?",
                [$petId, $cutoffTime]
            );
            
            return array_column($recentSwipes, 'to_pet_id');
            
        } catch (Exception $e) {
            Logger::error('Failed to get recently swiped pets', [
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
        // 1. Vérifier d'abord le cache mémoire statique (ultra-rapide < 1ms)
        if (isset(self::$memoryCache[$userId])) {
            $timestamp = self::$memoryCacheTimestamps[$userId] ?? 0;
            if ((time() - $timestamp) < self::$memoryCacheTTL) {
                return self::$memoryCache[$userId];
            } else {
                // Expiré, nettoyer
                unset(self::$memoryCache[$userId], self::$memoryCacheTimestamps[$userId]);
            }
        }
        
        // 2. Vérifier CacheService (MemoryCache)
        $key = CacheKeyBuilder::hotdeck($userId);
        
        try {
            $data = CacheService::get($key, self::$cacheType);
            
            // Si trouvé dans CacheService, mettre aussi en cache mémoire pour accès ultra-rapide
            if ($data !== null) {
                self::$memoryCache[$userId] = $data;
                self::$memoryCacheTimestamps[$userId] = time();
                return $data;
            }
            
            // 3. Fallback minimal instantané : retourner les derniers profils populaires/likés
            return self::getFallbackMinimal($userId);
            
        } catch (Exception $e) {
            Logger::error('Failed to get hotdeck from cache', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            // Fallback minimal même en cas d'erreur
            return self::getFallbackMinimal($userId);
        }
    }
    
    /**
     * Fallback minimal instantané : retourne les derniers profils populaires ou récemment likés
     * Garantit qu'on a toujours quelque chose à afficher même si le deck n'est pas prêt
     * 
     * @param int $userId ID de l'utilisateur
     * @return array Liste de pet IDs (peut être vide)
     */
    private static function getFallbackMinimal($userId) {
        $db = self::getDb();
        
        try {
            // Récupérer l'animal actif de l'utilisateur
            $pet = $db->fetchOne(
                "SELECT id FROM pets WHERE user_id = ? AND is_active = 1 
                 AND COALESCE(is_matching_active, 0) = 1 
                 ORDER BY created_at ASC LIMIT 1",
                [$userId]
            );
            
            if (!$pet) {
                return [];
            }
            
            $petId = $pet['id'];
            
            // Récupérer les IDs exclus (likés, passés, bloqués, même user)
            $excludedIds = $db->fetchAll(
                "SELECT DISTINCT target_pet_id FROM likes WHERE source_pet_id = ?
                 UNION
                 SELECT DISTINCT target_pet_id FROM passes WHERE source_pet_id = ?
                 UNION
                 SELECT DISTINCT blocked_pet_id FROM blocks WHERE blocker_pet_id = ?
                 UNION
                 SELECT id FROM pets WHERE user_id = ?",
                [$petId, $petId, $petId, $userId]
            );
            
            $excludedPetIds = array_column($excludedIds, 'target_pet_id');
            $excludedPetIds = array_merge($excludedPetIds, array_column($excludedIds, 'blocked_pet_id'));
            $excludedPetIds = array_merge($excludedPetIds, array_column($excludedIds, 'id'));
            $excludedPetIds = array_filter(array_unique($excludedPetIds));
            
            $placeholders = !empty($excludedPetIds) 
                ? implode(',', array_fill(0, count($excludedPetIds), '?'))
                : '';
            
            $excludeClause = !empty($excludedPetIds) 
                ? "AND p.id NOT IN ($placeholders)"
                : '';
            
            // Récupérer les profils les plus populaires (avec le plus de likes) ou récents
            $params = !empty($excludedPetIds) ? $excludedPetIds : [];
            $params[] = $petId; // Exclure le pet actuel
            
            $fallbackPets = $db->fetchAll(
                "SELECT p.id, COUNT(l.id) as like_count
                 FROM pets p
                 LEFT JOIN likes l ON p.id = l.target_pet_id
                 WHERE p.is_active = 1 
                 AND COALESCE(p.is_matching_active, 0) = 1
                 AND p.id != ?
                 $excludeClause
                 GROUP BY p.id
                 ORDER BY like_count DESC, p.created_at DESC
                 LIMIT 20",
                $params
            );
            
            $petIds = array_column($fallbackPets, 'id');
            
            // Mettre en cache mémoire pour accès rapide
            if (!empty($petIds)) {
                self::$memoryCache[$userId] = $petIds;
                self::$memoryCacheTimestamps[$userId] = time();
            }
            
            return $petIds;
            
        } catch (Exception $e) {
            Logger::error('Failed to get fallback minimal hotdeck', [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return [];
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
            // Stocker dans CacheService (MemoryCache)
            CacheService::set($key, $petIds, self::$cacheType, self::$ttl);
            
            // Stocker aussi dans le cache mémoire statique pour accès ultra-rapide
            self::$memoryCache[$userId] = $petIds;
            self::$memoryCacheTimestamps[$userId] = time();
            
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
            // Invalider CacheService
            CacheService::delete($key);
            
            // Invalider aussi le cache mémoire statique
            unset(self::$memoryCache[$userId], self::$memoryCacheTimestamps[$userId]);
            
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

