<?php
/**
 * Service Ranker - Scoring et ranking des candidats de matching
 * 
 * Score les candidats de matching avec un modèle ML simple.
 * Fallback automatique vers heuristique si indisponible.
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/MatchingService.php';

class RankerService {
    private static $db = null;
    
    private static function getDb() {
        if (self::$db === null) {
            self::$db = Database::getInstance();
        }
        return self::$db;
    }
    
    /**
     * Score un batch de candidats pour un pet
     * 
     * @param int $petId ID du pet de référence
     * @param array $candidates Liste de candidats (avec embeddings ou données)
     * @return array Candidats triés par score décroissant
     */
    public static function scoreBatch($petId, $candidates) {
        try {
            // Récupérer l'embedding du pet de référence
            require_once __DIR__ . '/EmbeddingService.php';
            $referenceEmbedding = EmbeddingService::getEmbedding($petId);
            
            if (!$referenceEmbedding) {
                // Pas d'embedding, fallback vers heuristique
                Logger::warning('No embedding for reference pet, using heuristic fallback', ['pet_id' => $petId]);
                return self::fallbackToHeuristic($petId, $candidates);
            }
            
            // Scorer chaque candidat
            $scored = [];
            foreach ($candidates as $candidate) {
                $score = self::scoreCandidate($petId, $candidate, $referenceEmbedding);
                $candidate['ml_score'] = $score;
                $candidate['total_score'] = $score; // Pour compatibilité
                $scored[] = $candidate;
            }
            
            // Trier par score décroissant
            usort($scored, function($a, $b) {
                return ($b['ml_score'] ?? 0) <=> ($a['ml_score'] ?? 0);
            });
            
            return $scored;
            
        } catch (Exception $e) {
            Logger::error('Failed to score batch, using heuristic fallback', [
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return self::fallbackToHeuristic($petId, $candidates);
        }
    }
    
    /**
     * Score un candidat individuel
     * 
     * @param int $petId ID du pet de référence
     * @param array $candidate Candidat à scorer
     * @param array $referenceEmbedding Embedding de référence
     * @return float Score (0-100)
     */
    private static function scoreCandidate($petId, $candidate, $referenceEmbedding) {
        try {
            // Récupérer l'embedding du candidat
            require_once __DIR__ . '/EmbeddingService.php';
            $candidateEmbedding = null;
            
            if (isset($candidate['embedding_v2'])) {
                $candidateEmbedding = is_string($candidate['embedding_v2']) 
                    ? json_decode($candidate['embedding_v2'], true)
                    : $candidate['embedding_v2'];
            } elseif (isset($candidate['id'])) {
                $candidateEmbedding = EmbeddingService::getEmbedding($candidate['id']);
            }
            
            if (!$candidateEmbedding) {
                // Pas d'embedding, utiliser score heuristique seulement
                return self::getHeuristicScore($petId, $candidate);
            }
            
            // Calculer similarité cosinus
            $similarity = EmbeddingService::cosineSimilarity($referenceEmbedding, $candidateEmbedding);
            
            // Convertir similarité (-1 à 1) en score (0 à 100)
            $mlScore = (($similarity + 1) / 2) * 100; // Normaliser entre 0 et 100
            
            // Combiner avec score heuristique (poids: 70% ML, 30% heuristique)
            $heuristicScore = self::getHeuristicScore($petId, $candidate);
            $combinedScore = ($mlScore * 0.7) + ($heuristicScore * 0.3);
            
            return min(100, max(0, $combinedScore));
            
        } catch (Exception $e) {
            Logger::error('Failed to score candidate', [
                'pet_id' => $petId,
                'candidate_id' => $candidate['id'] ?? null,
                'error' => $e->getMessage()
            ]);
            return self::getHeuristicScore($petId, $candidate);
        }
    }
    
    /**
     * Récupère le score heuristique pour un candidat
     * 
     * @param int $petId ID du pet de référence
     * @param array $candidate Candidat
     * @return float Score heuristique (0-100)
     */
    private static function getHeuristicScore($petId, $candidate) {
        try {
            if (!isset($candidate['id'])) {
                return 0;
            }
            
            $matchingService = new MatchingService();
            
            // Calculer distance si disponible
            $distanceKm = $candidate['distance_km'] ?? null;
            
            return $matchingService->calculateCompatibility($petId, $candidate['id'], $distanceKm);
            
        } catch (Exception $e) {
            return 0;
        }
    }
    
    /**
     * Fallback vers heuristique si ML indisponible
     * 
     * @param int $petId ID du pet de référence
     * @param array $candidates Candidats
     * @return array Candidats triés par score heuristique
     */
    private static function fallbackToHeuristic($petId, $candidates) {
        $matchingService = new MatchingService();
        $scored = [];
        
        foreach ($candidates as $candidate) {
            if (!isset($candidate['id'])) {
                continue;
            }
            
            $distanceKm = $candidate['distance_km'] ?? null;
            $score = $matchingService->calculateCompatibility($petId, $candidate['id'], $distanceKm);
            
            $candidate['ml_score'] = $score;
            $candidate['total_score'] = $score;
            $candidate['fallback'] = true;
            $scored[] = $candidate;
        }
        
        // Trier par score décroissant
        usort($scored, function($a, $b) {
            return ($b['ml_score'] ?? 0) <=> ($a['ml_score'] ?? 0);
        });
        
        return $scored;
    }
    
    /**
     * Entraîne le modèle de ranking (pour plus tard)
     * 
     * @param array $dataset Dataset d'entraînement
     * @return bool Succès
     */
    public static function trainModel($dataset) {
        // TODO: Implémenter entraînement du modèle ML
        // Pour l'instant, on utilise un scoring hybride (ML + heuristique)
        Logger::info('Model training not yet implemented');
        return false;
    }
}

