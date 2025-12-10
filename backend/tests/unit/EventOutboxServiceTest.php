<?php
/**
 * Tests unitaires pour EventOutboxService
 */

require_once __DIR__ . '/../../services/EventOutboxService.php';
require_once __DIR__ . '/../../core/Database.php';

class EventOutboxServiceTest {
    
    public function testPublishEvent() {
        // Test publication d'événement
        $eventId = EventOutboxService::publish('like', '123', [
            'from_pet_id' => 1,
            'to_pet_id' => 2,
        ]);
        
        assert($eventId > 0, "Event ID should be positive");
        echo "✅ testPublishEvent passed\n";
    }
    
    public function testProcessPending() {
        // Test traitement des événements en attente
        $result = EventOutboxService::processPending(10);
        
        assert(isset($result['processed']), "Result should have 'processed' key");
        assert(isset($result['failed']), "Result should have 'failed' key");
        echo "✅ testProcessPending passed\n";
    }
    
    public function runAll() {
        echo "🧪 Running EventOutboxService tests...\n\n";
        
        try {
            $this->testPublishEvent();
            $this->testProcessPending();
            
            echo "\n✅ All tests passed!\n";
        } catch (Exception $e) {
            echo "\n❌ Test failed: " . $e->getMessage() . "\n";
            exit(1);
        }
    }
}

// Exécuter si appelé directement
if (php_sapi_name() === 'cli') {
    $test = new EventOutboxServiceTest();
    $test->runAll();
}

