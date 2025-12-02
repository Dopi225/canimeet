<?php
/**
 * Tests unitaires pour MatchingService
 * 
 * Tests de la logique de matching :
 * - Exclusion des animaux déjà swipés
 * - Calcul du score de compatibilité
 * - Filtrage par distance
 * - Gestion du cache
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../services/MatchingService.php';
require_once __DIR__ . '/../core/Cache.php';

class MatchingServiceTest {
    private $db;
    private $matchingService;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->matchingService = new MatchingService();
    }
    
    /**
     * Test : Un animal swipé ne doit plus apparaître dans les résultats
     */
    public function testSwipedPetExclusion() {
        echo "Test: Exclusion des animaux swipés\n";
        
        // Créer un animal de test
        $fromPetId = $this->createTestPet(1, 'TestPet1');
        $toPetId = $this->createTestPet(2, 'TestPet2');
        
        // Swiper l'animal (like)
        $this->db->query(
            "INSERT INTO likes (from_pet_id, to_pet_id, from_user_id, to_user_id, is_liked) 
             VALUES (?, ?, ?, ?, ?)",
            [$fromPetId, $toPetId, 1, 2, 1]
        );
        
        // Récupérer les matches potentiels
        $matches = $this->matchingService->findPotentialMatches($fromPetId, 10, 0);
        
        // Vérifier que l'animal swipé n'est pas dans les résultats
        $found = false;
        foreach ($matches as $match) {
            if ($match['id'] == $toPetId) {
                $found = true;
                break;
            }
        }
        
        if ($found) {
            echo "❌ ÉCHEC: L'animal swipé apparaît encore dans les résultats\n";
            return false;
        }
        
        echo "✅ SUCCÈS: L'animal swipé est correctement exclu\n";
        return true;
    }
    
    /**
     * Test : Le cache doit être invalidé après un swipe
     */
    public function testCacheInvalidation() {
        echo "Test: Invalidation du cache\n";
        
        $petId = $this->createTestPet(1, 'TestPet1');
        
        // Récupérer les matches (met en cache)
        $matches1 = $this->matchingService->findPotentialMatches($petId, 10, 0);
        
        // Vérifier que le cache existe
        $cacheKey = "potential_matches_{$petId}_10_0_" . md5('');
        $cached = Cache::get($cacheKey);
        
        if ($cached === null) {
            echo "⚠️  Le cache n'a pas été créé (peut être normal si aucun résultat)\n";
        } else {
            echo "✅ Cache créé\n";
        }
        
        // Invalider le cache
        Cache::deleteByPrefix("potential_matches_{$petId}_");
        
        // Vérifier que le cache est supprimé
        $cachedAfter = Cache::get($cacheKey);
        if ($cachedAfter !== null) {
            echo "❌ ÉCHEC: Le cache n'a pas été invalidé\n";
            return false;
        }
        
        echo "✅ SUCCÈS: Le cache est correctement invalidé\n";
        return true;
    }
    
    /**
     * Test : Vérifier que les animaux de l'utilisateur ne sont pas proposés
     */
    public function testOwnPetExclusion() {
        echo "Test: Exclusion des propres animaux\n";
        
        $userId = 1;
        $fromPetId = $this->createTestPet($userId, 'MyPet');
        $otherPetId = $this->createTestPet(2, 'OtherPet');
        
        $matches = $this->matchingService->findPotentialMatches($fromPetId, 10, 0);
        
        // Vérifier que notre propre animal n'est pas dans les résultats
        foreach ($matches as $match) {
            if ($match['id'] == $fromPetId) {
                echo "❌ ÉCHEC: Notre propre animal apparaît dans les résultats\n";
                return false;
            }
        }
        
        echo "✅ SUCCÈS: Les propres animaux sont correctement exclus\n";
        return true;
    }
    
    /**
     * Test : Vérifier le calcul du score de compatibilité
     */
    public function testCompatibilityScore() {
        echo "Test: Calcul du score de compatibilité\n";
        
        $pet1Id = $this->createTestPet(1, 'Pet1', 'dog', 'Labrador');
        $pet2Id = $this->createTestPet(2, 'Pet2', 'dog', 'Labrador');
        
        $score = $this->matchingService->calculateCompatibility($pet1Id, $pet2Id, 0);
        
        // Le score doit être entre 0 et 100
        if ($score < 0 || $score > 100) {
            echo "❌ ÉCHEC: Le score de compatibilité est hors limites ($score)\n";
            return false;
        }
        
        // Deux animaux du même type et de la même race devraient avoir un bon score
        if ($score < 20) {
            echo "⚠️  Score faible ($score) pour deux animaux similaires\n";
        }
        
        echo "✅ SUCCÈS: Score de compatibilité calculé ($score/100)\n";
        return true;
    }
    
    /**
     * Helper : Créer un animal de test
     */
    private function createTestPet($userId, $name, $type = 'dog', $breed = 'Mixed') {
        $this->db->query(
            "INSERT INTO pets (user_id, name, type, breed, is_active) 
             VALUES (?, ?, ?, ?, 1)",
            [$userId, $name, $type, $breed]
        );
        return $this->db->lastInsertId();
    }
    
    /**
     * Nettoyer les données de test
     */
    public function cleanup() {
        // Supprimer les animaux de test
        $this->db->query("DELETE FROM pets WHERE name LIKE 'Test%' OR name LIKE 'MyPet' OR name LIKE 'OtherPet' OR name LIKE 'Pet%'");
        $this->db->query("DELETE FROM likes WHERE from_pet_id IN (SELECT id FROM pets WHERE name LIKE 'Test%')");
    }
}

// Exécuter les tests si appelé directement
if (php_sapi_name() === 'cli') {
    $test = new MatchingServiceTest();
    
    echo "=== Tests MatchingService ===\n\n";
    
    $results = [];
    $results[] = $test->testSwipedPetExclusion();
    $results[] = $test->testCacheInvalidation();
    $results[] = $test->testOwnPetExclusion();
    $results[] = $test->testCompatibilityScore();
    
    $test->cleanup();
    
    echo "\n=== Résultats ===\n";
    $passed = count(array_filter($results));
    $total = count($results);
    echo "Tests réussis: $passed/$total\n";
    
    if ($passed === $total) {
        echo "✅ Tous les tests sont passés !\n";
        exit(0);
    } else {
        echo "❌ Certains tests ont échoué\n";
        exit(1);
    }
}

