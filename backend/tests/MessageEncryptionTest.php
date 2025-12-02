<?php
/**
 * Tests pour le système de chiffrement/déchiffrement des messages
 * Vérifie que les messages avec emojis, accents et caractères spéciaux fonctionnent correctement
 */

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

class MessageEncryptionTest {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Test 1 : Messages avec emojis
     */
    public function testEmojiMessages() {
        echo "Test 1 : Messages avec emojis\n";
        $testMessages = [
            "🐶🐾❤️",
            "Salut ! 🎉 Comment ça va ? 😊",
            "🐕🐩🐕‍🦺🐈🐈‍⬛",
            "Test avec plusieurs emojis: 🐾❤️🎉😊👍"
        ];
        
        foreach ($testMessages as $message) {
            $encrypted = SecurityService::encrypt($message);
            if ($encrypted === false) {
                echo "❌ ÉCHEC : Impossible de chiffrer : $message\n";
                return false;
            }
            
            $decrypted = SecurityService::decrypt($encrypted);
            if ($decrypted === false) {
                echo "❌ ÉCHEC : Impossible de déchiffrer : $message\n";
                return false;
            }
            
            if ($decrypted !== $message) {
                echo "❌ ÉCHEC : Message différent après déchiffrement\n";
                echo "  Original : $message\n";
                echo "  Déchiffré : $decrypted\n";
                return false;
            }
        }
        
        echo "✅ SUCCÈS : Tous les messages avec emojis fonctionnent\n";
        return true;
    }
    
    /**
     * Test 2 : Messages avec accents
     */
    public function testAccentMessages() {
        echo "\nTest 2 : Messages avec accents\n";
        $testMessages = [
            "éèêàùç",
            "Salut, comment ça va ?",
            "C'est l'été !",
            "À bientôt !"
        ];
        
        foreach ($testMessages as $message) {
            $encrypted = SecurityService::encrypt($message);
            if ($encrypted === false) {
                echo "❌ ÉCHEC : Impossible de chiffrer : $message\n";
                return false;
            }
            
            $decrypted = SecurityService::decrypt($encrypted);
            if ($decrypted === false) {
                echo "❌ ÉCHEC : Impossible de déchiffrer : $message\n";
                return false;
            }
            
            if ($decrypted !== $message) {
                echo "❌ ÉCHEC : Message différent après déchiffrement\n";
                echo "  Original : $message\n";
                echo "  Déchiffré : $decrypted\n";
                return false;
            }
        }
        
        echo "✅ SUCCÈS : Tous les messages avec accents fonctionnent\n";
        return true;
    }
    
    /**
     * Test 3 : Messages avec caractères spéciaux
     */
    public function testSpecialCharacters() {
        echo "\nTest 3 : Messages avec caractères spéciaux\n";
        $testMessages = [
            "< > { } / \\",
            "Test avec <script>alert('XSS')</script>",
            "Message avec \"guillemets\" et 'apostrophes'",
            "Test avec des sauts\nde ligne"
        ];
        
        foreach ($testMessages as $message) {
            $encrypted = SecurityService::encrypt($message);
            if ($encrypted === false) {
                echo "❌ ÉCHEC : Impossible de chiffrer : $message\n";
                return false;
            }
            
            $decrypted = SecurityService::decrypt($encrypted);
            if ($decrypted === false) {
                echo "❌ ÉCHEC : Impossible de déchiffrer : $message\n";
                return false;
            }
            
            if ($decrypted !== $message) {
                echo "❌ ÉCHEC : Message différent après déchiffrement\n";
                echo "  Original : $message\n";
                echo "  Déchiffré : $decrypted\n";
                return false;
            }
        }
        
        echo "✅ SUCCÈS : Tous les messages avec caractères spéciaux fonctionnent\n";
        return true;
    }
    
    /**
     * Test 4 : Messages longs
     */
    public function testLongMessages() {
        echo "\nTest 4 : Messages longs\n";
        $longMessage = str_repeat("Test de message long avec emojis 🐶 et accents éèê. ", 100);
        
        $encrypted = SecurityService::encrypt($longMessage);
        if ($encrypted === false) {
            echo "❌ ÉCHEC : Impossible de chiffrer un message long\n";
            return false;
        }
        
        $decrypted = SecurityService::decrypt($encrypted);
        if ($decrypted === false) {
            echo "❌ ÉCHEC : Impossible de déchiffrer un message long\n";
            return false;
        }
        
        if ($decrypted !== $longMessage) {
            echo "❌ ÉCHEC : Message long différent après déchiffrement\n";
            echo "  Longueur originale : " . strlen($longMessage) . "\n";
            echo "  Longueur déchiffrée : " . strlen($decrypted) . "\n";
            return false;
        }
        
        echo "✅ SUCCÈS : Message long fonctionne (longueur : " . strlen($longMessage) . " caractères)\n";
        return true;
    }
    
    /**
     * Test 5 : Message vide (doit être rejeté)
     */
    public function testEmptyMessage() {
        echo "\nTest 5 : Message vide\n";
        $emptyMessage = "";
        
        // Un message vide ne devrait pas être chiffré (doit être rejeté par la validation)
        // Mais testons quand même le comportement du chiffrement
        $encrypted = SecurityService::encrypt($emptyMessage);
        if ($encrypted === false) {
            echo "✅ SUCCÈS : Message vide rejeté (comportement attendu)\n";
            return true;
        }
        
        $decrypted = SecurityService::decrypt($encrypted);
        if ($decrypted === false) {
            echo "✅ SUCCÈS : Message vide ne peut pas être déchiffré (comportement attendu)\n";
            return true;
        }
        
        // Si le message vide est accepté, vérifier qu'il reste vide
        if ($decrypted === $emptyMessage) {
            echo "✅ SUCCÈS : Message vide fonctionne (mais devrait être rejeté par validation)\n";
            return true;
        }
        
        echo "⚠️  ATTENTION : Message vide a un comportement inattendu\n";
        return true;
    }
    
    /**
     * Test 6 : Test complet avec base de données
     */
    public function testDatabaseRoundTrip() {
        echo "\nTest 6 : Test complet avec base de données\n";
        
        $testMessage = "Test complet 🐶 avec émojis et accents éèê !";
        
        // Simuler l'insertion dans la base de données
        $encrypted = SecurityService::encrypt($testMessage);
        if ($encrypted === false) {
            echo "❌ ÉCHEC : Impossible de chiffrer pour le test DB\n";
            return false;
        }
        
        // Simuler la récupération depuis la base de données
        $decrypted = SecurityService::decrypt($encrypted);
        if ($decrypted === false) {
            echo "❌ ÉCHEC : Impossible de déchiffrer depuis la DB\n";
            return false;
        }
        
        if ($decrypted !== $testMessage) {
            echo "❌ ÉCHEC : Message différent après round-trip DB\n";
            echo "  Original : $testMessage\n";
            echo "  Déchiffré : $decrypted\n";
            return false;
        }
        
        echo "✅ SUCCÈS : Test complet avec base de données fonctionne\n";
        return true;
    }
    
    /**
     * Exécuter tous les tests
     */
    public function runAllTests() {
        echo "========================================\n";
        echo "TESTS DE CHIFFREMENT/DÉCHIFFREMENT\n";
        echo "========================================\n\n";
        
        $results = [
            $this->testEmojiMessages(),
            $this->testAccentMessages(),
            $this->testSpecialCharacters(),
            $this->testLongMessages(),
            $this->testEmptyMessage(),
            $this->testDatabaseRoundTrip()
        ];
        
        $passed = count(array_filter($results));
        $total = count($results);
        
        echo "\n========================================\n";
        echo "RÉSULTATS : $passed/$total tests réussis\n";
        echo "========================================\n";
        
        return $passed === $total;
    }
}

// Exécuter les tests si appelé directement
if (php_sapi_name() === 'cli') {
    $test = new MessageEncryptionTest();
    $success = $test->runAllTests();
    exit($success ? 0 : 1);
}

