<?php
/**
 * Tests unitaires pour MatchingService
 * Tests critiques pour le calcul de compatibilité
 */

require_once __DIR__ . '/../phpunit-stub.php';
require_once __DIR__ . '/../../backend/core/Database.php';
require_once __DIR__ . '/../../backend/services/MatchingService.php';

use PHPUnit\Framework\TestCase;

class MatchingServiceTest extends TestCase {
    private $db;
    private $matchingService;
    
    protected function setUp(): void {
        $this->db = Database::getInstance();
        $this->matchingService = new MatchingService(); 
    }
    
    /**
     * Test: Calcul de compatibilité avec animaux identiques
     */
    public function testCalculateCompatibilityIdenticalPets() {
        // Créer deux animaux identiques
        $pet1Id = $this->createTestPet([
            'type' => 'dog',
            'breed' => 'Golden Retriever',
            'age' => 3,
            'weight' => 25,
            'is_sterilized' => true,
            'is_dominant' => false
        ]);
        
        $pet2Id = $this->createTestPet([
            'type' => 'dog',
            'breed' => 'Golden Retriever',
            'age' => 3,
            'weight' => 25,
            'is_sterilized' => true,
            'is_dominant' => false
        ]);
        
        $score = $this->matchingService->calculateCompatibility($pet1Id, $pet2Id, 0);
        
        // Score devrait être élevé (proche de 100)
        $this->assertGreaterThan(80, $score);
        $this->assertLessThanOrEqual(100, $score);
        
        $this->cleanupTestPet($pet1Id);
        $this->cleanupTestPet($pet2Id);
    }
    
    /**
     * Test: Calcul de compatibilité avec animaux différents
     */
    public function testCalculateCompatibilityDifferentPets() {
        $pet1Id = $this->createTestPet([
            'type' => 'dog',
            'breed' => 'Golden Retriever',
            'age' => 3,
            'weight' => 25
        ]);
        
        $pet2Id = $this->createTestPet([
            'type' => 'cat',
            'breed' => 'Persian',
            'age' => 2,
            'weight' => 5
        ]);
        
        $score = $this->matchingService->calculateCompatibility($pet1Id, $pet2Id, 100);
        
        // Score devrait être faible (animaux différents)
        $this->assertLessThan(50, $score);
        
        $this->cleanupTestPet($pet1Id);
        $this->cleanupTestPet($pet2Id);
    }
    
    /**
     * Test: Distance affecte le score
     */
    public function testDistanceAffectsScore() {
        $pet1Id = $this->createTestPet(['type' => 'dog']);
        $pet2Id = $this->createTestPet(['type' => 'dog']);
        
        $scoreNear = $this->matchingService->calculateCompatibility($pet1Id, $pet2Id, 5);
        $scoreFar = $this->matchingService->calculateCompatibility($pet1Id, $pet2Id, 50);
        
        // Score proche devrait être supérieur
        $this->assertGreaterThan($scoreFar, $scoreNear);
        
        $this->cleanupTestPet($pet1Id);
        $this->cleanupTestPet($pet2Id);
    }
    
    /**
     * Test: Score avec animaux inexistants
     */
    public function testCalculateCompatibilityWithNonExistentPets() {
        $score = $this->matchingService->calculateCompatibility(99999, 99998);
        
        // Devrait retourner 0 pour animaux inexistants
        $this->assertEquals(0, $score);
    }
    
    /**
     * Helper: Créer un animal de test
     */
    private function createTestPet($data) {
        $this->db->query(
            "INSERT INTO pets (user_id, name, type, breed, age, weight, is_sterilized, is_dominant)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            [
                1, // user_id de test
                $data['name'] ?? 'Test Pet',
                $data['type'] ?? 'dog',
                $data['breed'] ?? null,
                $data['age'] ?? 1,
                $data['weight'] ?? 10,
                $data['is_sterilized'] ?? false,
                $data['is_dominant'] ?? false
            ]
        );
        return $this->db->lastInsertId();
    }
    
    /**
     * Helper: Nettoyer un animal de test
     */
    private function cleanupTestPet($petId) {
        $this->db->query("DELETE FROM pets WHERE id = ?", [$petId]);
    }
}

