<?php
/**
 * Service Vector DB - Intégration avec Milvus pour recherche vectorielle
 * 
 * Gère l'upsert et la recherche de similarité dans Milvus.
 * Fallback automatique vers heuristique si Milvus indisponible.
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';

class VectorDBService {
    private static $db = null;
    private static $milvusClient = null;
    private static $collectionName = 'pets_embeddings';
    private static $dimension = 384;
    private static $isAvailable = null;
    
    // Cache mémoire statique pour résultats de recherche (ultra-rapide < 1ms)
    private static $searchCache = [];
    private static $searchCacheTimestamps = [];
    private static $searchCacheTTL = 30; // 30 secondes pour les résultats de recherche
    
    private static function getDb() {
        if (self::$db === null) {
            self::$db = Database::getInstance();
        }
        return self::$db;
    }
    
    /**
     * Initialise la connexion Milvus
     * 
     * @return object|null Client Milvus ou null si indisponible
     */
    private static function initMilvus() {
        if (self::$milvusClient !== null) {
            return self::$milvusClient;
        }
        
        try {
            $config = require __DIR__ . '/../config/config.php';
            $milvusConfig = $config['milvus'] ?? [
                'host' => $_ENV['MILVUS_HOST'] ?? 'localhost',
                'port' => $_ENV['MILVUS_PORT'] ?? 19530,
            ];
            
            // TODO: Intégrer client Milvus réel (SDK PHP)
            // Pour l'instant, on simule avec un fallback
            // Dans la vraie implémentation:
            // use Milvus\Client;
            // self::$milvusClient = new Client([
            //     'host' => $milvusConfig['host'],
            //     'port' => $milvusConfig['port'],
            // ]);
            
            // Vérifier la disponibilité
            self::$isAvailable = self::checkAvailability($milvusConfig);
            
            if (!self::$isAvailable) {
                Logger::warning('Milvus not available, using fallback', $milvusConfig);
                return null;
            }
            
            return self::$milvusClient;
            
        } catch (Exception $e) {
            Logger::error('Failed to initialize Milvus', ['error' => $e->getMessage()]);
            self::$isAvailable = false;
            return null;
        }
    }
    
    /**
     * Vérifie la disponibilité de Milvus
     * 
     * @param array $config Configuration Milvus
     * @return bool
     */
    private static function checkAvailability($config) {
        // TODO: Vérifier réellement la connexion Milvus
        // Pour l'instant, on retourne false pour forcer le fallback
        // Dans la vraie implémentation:
        // try {
        //     $client = new Milvus\Client([...]);
        //     $client->hasCollection(['collection_name' => self::$collectionName]);
        //     return true;
        // } catch (Exception $e) {
        //     return false;
        // }
        
        return false; // Fallback par défaut
    }
    
    /**
     * Crée la collection Milvus si elle n'existe pas
     */
    private static function ensureCollection() {
        if (!self::isAvailable()) {
            return false;
        }
        
        try {
            // TODO: Créer collection Milvus
            // $client = self::initMilvus();
            // if (!$client->hasCollection(['collection_name' => self::$collectionName])) {
            //     $client->createCollection([
            //         'collection_name' => self::$collectionName,
            //         'dimension' => self::$dimension,
            //         'metric_type' => 'L2', // ou COSINE
            //     ]);
            // }
            
            return true;
        } catch (Exception $e) {
            Logger::error('Failed to ensure Milvus collection', ['error' => $e->getMessage()]);
            return false;
        }
    }
    
    /**
     * Upsert un embedding dans Milvus
     * 
     * @param int $petId ID du pet
     * @param array $embedding Embedding vectoriel
     * @return bool Succès
     */
    public static function upsertEmbedding($petId, $embedding) {
        if (!self::isAvailable()) {
            return false;
        }
        
        try {
            self::ensureCollection();
            
            // TODO: Upsert réel dans Milvus
            // $client = self::initMilvus();
            // $client->insert([
            //     'collection_name' => self::$collectionName,
            //     'data' => [
            //         ['id' => $petId, 'vector' => $embedding]
            //     ]
            // ]);
            
            Logger::info('Embedding upserted to Milvus', ['pet_id' => $petId]);
            return true;
            
        } catch (Exception $e) {
            Logger::error('Failed to upsert embedding to Milvus', [
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Recherche des pets similaires via vector DB
     * 
     * @param array $queryEmbedding Embedding de requête
     * @param int $limit Nombre de résultats
     * @param array $excludeIds IDs à exclure
     * @return array Liste de pet IDs avec scores de similarité
     */
    public static function searchSimilar($queryEmbedding, $limit = 20, $excludeIds = []) {
        if (!self::isAvailable()) {
            return [];
        }
        
        try {
            // Générer une clé de cache basée sur l'embedding (hash du premier vecteur)
            $embeddingHash = md5(json_encode(array_slice($queryEmbedding, 0, 10)) . $limit . json_encode($excludeIds));
            $cacheKey = "vector_search_{$embeddingHash}";
            
            // 1. Vérifier le cache mémoire statique (ultra-rapide)
            if (isset(self::$searchCache[$cacheKey])) {
                $timestamp = self::$searchCacheTimestamps[$cacheKey] ?? 0;
                if ((time() - $timestamp) < self::$searchCacheTTL) {
                    return self::$searchCache[$cacheKey];
                } else {
                    unset(self::$searchCache[$cacheKey], self::$searchCacheTimestamps[$cacheKey]);
                }
            }
            
            // 2. Vérifier CacheService
            $cached = CacheService::get($cacheKey, 'vector_search');
            if ($cached !== null) {
                self::$searchCache[$cacheKey] = $cached;
                self::$searchCacheTimestamps[$cacheKey] = time();
                return $cached;
            }
            
            self::ensureCollection();
            
            // TODO: Recherche réelle dans Milvus
            // $client = self::initMilvus();
            // $results = $client->search([
            //     'collection_name' => self::$collectionName,
            //     'vectors' => [$queryEmbedding],
            //     'top_k' => $limit * 2, // Récupérer plus pour filtrer
            //     'metric_type' => 'L2',
            // ]);
            
            // Pour l'instant, retourner vide (fallback vers heuristique)
            $results = [];
            
            // Mettre en cache si résultats non vides
            if (!empty($results)) {
                CacheService::set($cacheKey, $results, 'vector_search', self::$searchCacheTTL);
                self::$searchCache[$cacheKey] = $results;
                self::$searchCacheTimestamps[$cacheKey] = time();
            }
            
            return $results;
            
        } catch (Exception $e) {
            Logger::error('Failed to search in Milvus', ['error' => $e->getMessage()]);
            return [];
        }
    }
    
    /**
     * Vérifie si Milvus est disponible
     * 
     * @return bool
     */
    public static function isAvailable() {
        if (self::$isAvailable === null) {
            self::initMilvus();
        }
        return self::$isAvailable === true;
    }
    
    /**
     * Supprime un embedding de Milvus
     * 
     * @param int $petId ID du pet
     * @return bool Succès
     */
    public static function deleteEmbedding($petId) {
        if (!self::isAvailable()) {
            return false;
        }
        
        try {
            // TODO: Suppression réelle dans Milvus
            // $client = self::initMilvus();
            // $client->delete([
            //     'collection_name' => self::$collectionName,
            //     'ids' => [$petId]
            // ]);
            
            Logger::info('Embedding deleted from Milvus', ['pet_id' => $petId]);
            return true;
            
        } catch (Exception $e) {
            Logger::error('Failed to delete embedding from Milvus', [
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}

