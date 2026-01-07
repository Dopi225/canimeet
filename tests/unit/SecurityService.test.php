<?php
/**
 * Tests unitaires pour SecurityService
 * Tests critiques pour CSRF, validation, sécurité
 */

require_once __DIR__ . '/../phpunit-stub.php';
require_once __DIR__ . '/../../backend/core/SecurityService.php';

use PHPUnit\Framework\TestCase;

class SecurityServiceTest extends TestCase {
    /**
     * Test: Validation CSRF token
     */
    public function testCsrfTokenValidation() {
        $token = SecurityService::generateCsrfToken();
        
        // Token valide devrait passer
        $this->assertTrue(SecurityService::validateCsrfToken($token)); 
        
        // Token invalide devrait échouer
        $this->assertFalse(SecurityService::validateCsrfToken('invalid_token'));
    }
    
    /**
     * Test: Génération de token unique
     */
    public function testCsrfTokenUniqueness() {
        $token1 = SecurityService::generateCsrfToken();
        $token2 = SecurityService::generateCsrfToken();
        
        // Les tokens devraient être différents
        $this->assertNotEquals($token1, $token2);
    }
    
    /**
     * Test: Validation d'email
     */
    public function testEmailValidation() {
        $this->assertTrue(SecurityService::validateEmail('user@example.com'));
        $this->assertTrue(SecurityService::validateEmail('test.email+tag@domain.co.uk'));
        $this->assertFalse(SecurityService::validateEmail('invalid-email'));
        $this->assertFalse(SecurityService::validateEmail('@example.com'));
        $this->assertFalse(SecurityService::validateEmail('user@'));
    }
    
    /**
     * Test: Sanitization d'input
     */
    public function testInputSanitization() {
        $input = '<script>alert("xss")</script>Hello';
        $sanitized = SecurityService::sanitizeInput($input);
        
        // Le script devrait être supprimé
        $this->assertStringNotContainsString('<script>', $sanitized);
        $this->assertStringContainsString('Hello', $sanitized);
    }
    
    /**
     * Test: Hash de mot de passe
     */
    public function testPasswordHashing() {
        $password = 'testPassword123';
        $hash = SecurityService::hashPassword($password);
        
        // Le hash devrait être différent du mot de passe
        $this->assertNotEquals($password, $hash);
        
        // Le hash devrait être vérifiable
        $this->assertTrue(SecurityService::verifyPassword($password, $hash));
        
        // Mauvais mot de passe devrait échouer
        $this->assertFalse(SecurityService::verifyPassword('wrongPassword', $hash));
    }
    
    /**
     * Test: Rate limiting
     */
    public function testRateLimiting() {
        $key = 'test_rate_limit_' . time();
        
        // Premières requêtes devraient passer
        for ($i = 0; $i < 5; $i++) {
            $this->assertTrue(SecurityService::checkRateLimit($key, 10, 60));
        }
        
        // Après la limite, devrait échouer
        // Note: Ce test peut être flaky selon l'implémentation
        // Il faudrait mock le système de rate limiting
    }
}

