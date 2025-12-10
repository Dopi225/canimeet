<?php
/**
 * Service Embedding - Génération d'embeddings pour les pets
 * 
 * Génère des embeddings vectoriels depuis les images et descriptions des pets.
 * Utilise un modèle ONNX local pour éviter les dépendances externes.
 * 
 * Format embedding: JSON array de floats (384 dimensions pour CLIP standard)
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/CacheService.php';

class EmbeddingService {
    private static $db = null;
    private static $embeddingDimension = 384; // Dimension CLIP standard
    private static $cacheType = 'embeddings';
    private static $cacheTTL = 86400; // 24 heures
    
    private static function getDb() {
        if (self::$db === null) {
            self::$db = Database::getInstance();
        }
        return self::$db;
    }
    
    /**
     * Génère un embedding pour un pet
     * 
     * @param int $petId ID du pet
     * @param bool $forceRegenerate Forcer la régénération même si existe
     * @return array|null Embedding (array de floats) ou null si erreur
     */
    public static function generateForPet($petId, $forceRegenerate = false) {
        $db = self::getDb();
        
        try {
            // Vérifier si embedding existe déjà
            if (!$forceRegenerate) {
                $existing = $db->fetchOne(
                    "SELECT embedding_v2 FROM pets WHERE id = ?",
                    [$petId]
                );
                
                if ($existing && $existing['embedding_v2'] !== null) {
                    $embedding = json_decode($existing['embedding_v2'], true);
                    if (is_array($embedding) && count($embedding) === self::$embeddingDimension) {
                        Logger::info('Using existing embedding', ['pet_id' => $petId]);
                        return $embedding;
                    }
                }
            }
            
            // Récupérer les données du pet
            $pet = $db->fetchOne(
                "SELECT id, name, description, type, breed, age, weight, gender, 
                        profile_picture_url, is_sterilized, is_dominant, is_pedigree
                 FROM pets WHERE id = ?",
                [$petId]
            );
            
            if (!$pet) {
                throw new Exception("Pet not found: {$petId}");
            }
            
            // Récupérer les images
            $images = $db->fetchAll(
                "SELECT image_url FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC LIMIT 5",
                [$petId]
            );
            
            // Construire le texte pour l'embedding
            $textParts = [];
            $textParts[] = $pet['name'] ?? '';
            if ($pet['description']) {
                $textParts[] = $pet['description'];
            }
            if ($pet['type']) {
                $textParts[] = "Type: {$pet['type']}";
            }
            if ($pet['breed']) {
                $textParts[] = "Race: {$pet['breed']}";
            }
            if ($pet['age']) {
                $textParts[] = "Âge: {$pet['age']}";
            }
            if ($pet['gender']) {
                $textParts[] = "Sexe: {$pet['gender']}";
            }
            if ($pet['is_sterilized']) {
                $textParts[] = "Stérilisé";
            }
            if ($pet['is_pedigree']) {
                $textParts[] = "LOF/Pedigree";
            }
            
            $text = implode(' ', array_filter($textParts));
            
            // Générer l'embedding
            // TODO: Intégrer modèle ONNX réel (CLIP ou équivalent)
            // Pour l'instant, on génère un embedding factice basé sur un hash
            // Dans la vraie implémentation, on appellerait:
            // $embedding = self::generateEmbeddingFromTextAndImages($text, $images);
            
            $embedding = self::generateEmbeddingPlaceholder($text, $images, $pet);
            
            // Sauvegarder dans la DB
            $db->query(
                "UPDATE pets SET embedding_v2 = ? WHERE id = ?",
                [json_encode($embedding), $petId]
            );
            
            // Mettre en cache
            $cacheKey = "embedding:pet:{$petId}";
            CacheService::set($cacheKey, $embedding, self::$cacheType, self::$cacheTTL);
            
            Logger::info('Embedding generated for pet', [
                'pet_id' => $petId,
                'dimension' => count($embedding)
            ]);
            
            return $embedding;
            
        } catch (Exception $e) {
            Logger::error('Failed to generate embedding', [
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return null;
        }
    }
    
    /**
     * Génère des embeddings pour plusieurs pets (batch)
     * 
     * @param array $petIds Liste des IDs de pets
     * @param bool $forceRegenerate Forcer la régénération
     * @return array Mapping pet_id => embedding
     */
    public static function generateBatch($petIds, $forceRegenerate = false) {
        $results = [];
        
        foreach ($petIds as $petId) {
            $embedding = self::generateForPet($petId, $forceRegenerate);
            if ($embedding !== null) {
                $results[$petId] = $embedding;
            }
        }
        
        return $results;
    }
    
    /**
     * Génère un embedding placeholder (sera remplacé par modèle ONNX réel)
     * 
     * @param string $text Texte descriptif
     * @param array $images Images du pet
     * @param array $pet Données du pet
     * @return array Embedding (384 floats)
     */
    private static function generateEmbeddingPlaceholder($text, $images, $pet) {
        // Générer un embedding factice basé sur un hash du texte
        // Dans la vraie implémentation, on utiliserait un modèle ONNX (CLIP)
        
        $hash = md5($text . json_encode($images) . json_encode($pet));
        
        // Convertir le hash en array de floats
        $embedding = [];
        for ($i = 0; $i < self::$embeddingDimension; $i++) {
            // Utiliser des parties du hash pour générer des valeurs pseudo-aléatoires
            $hashPart = substr($hash, ($i * 2) % 32, 2);
            $value = hexdec($hashPart) / 255.0; // Normaliser entre 0 et 1
            $embedding[] = ($value - 0.5) * 2; // Centrer entre -1 et 1
        }
        
        // Normaliser le vecteur (L2 norm)
        $norm = sqrt(array_sum(array_map(function($x) { return $x * $x; }, $embedding)));
        if ($norm > 0) {
            $embedding = array_map(function($x) use ($norm) { return $x / $norm; }, $embedding);
        }
        
        return $embedding;
    }
    
    /**
     * Récupère l'embedding d'un pet depuis le cache ou la DB
     * 
     * @param int $petId ID du pet
     * @return array|null Embedding ou null
     */
    public static function getEmbedding($petId) {
        // Essayer le cache d'abord
        $cacheKey = "embedding:pet:{$petId}";
        $cached = CacheService::get($cacheKey, self::$cacheType);
        if ($cached !== null) {
            return $cached;
        }
        
        // Sinon, récupérer depuis la DB
        $db = self::getDb();
        $pet = $db->fetchOne(
            "SELECT embedding_v2 FROM pets WHERE id = ?",
            [$petId]
        );
        
        if ($pet && $pet['embedding_v2'] !== null) {
            $embedding = json_decode($pet['embedding_v2'], true);
            if (is_array($embedding)) {
                // Mettre en cache
                CacheService::set($cacheKey, $embedding, self::$cacheType, self::$cacheTTL);
                return $embedding;
            }
        }
        
        return null;
    }
    
    /**
     * Calcule la similarité cosinus entre deux embeddings
     * 
     * @param array $embedding1 Premier embedding
     * @param array $embedding2 Deuxième embedding
     * @return float Similarité cosinus (entre -1 et 1)
     */
    public static function cosineSimilarity($embedding1, $embedding2) {
        if (count($embedding1) !== count($embedding2)) {
            return 0.0;
        }
        
        $dotProduct = 0;
        $norm1 = 0;
        $norm2 = 0;
        
        for ($i = 0; $i < count($embedding1); $i++) {
            $dotProduct += $embedding1[$i] * $embedding2[$i];
            $norm1 += $embedding1[$i] * $embedding1[$i];
            $norm2 += $embedding2[$i] * $embedding2[$i];
        }
        
        $norm1 = sqrt($norm1);
        $norm2 = sqrt($norm2);
        
        if ($norm1 == 0 || $norm2 == 0) {
            return 0.0;
        }
        
        return $dotProduct / ($norm1 * $norm2);
    }
}

