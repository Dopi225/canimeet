<?php
/**
 * Tests unitaires de classification de modération.
 *
 * Exécution:
 * php backend/tests/ModerationServiceTest.php
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../services/ModerationService.php';

class ModerationServiceTest {
    private $service;

    public function __construct() {
        $this->service = new ModerationService();
    }

    private function assertDecision($text, $context, $expectedDecision, $label) {
        $result = $this->service->classifyMessage($text, $context);
        $decision = $result['decision'] ?? 'allow';
        if ($decision !== $expectedDecision) {
            echo "❌ {$label} | attendu={$expectedDecision}, obtenu={$decision}\n";
            echo "   texte: {$text}\n";
            echo "   score: " . ($result['score'] ?? 'n/a') . "\n";
            echo "   raisons: " . implode(', ', $result['reasons'] ?? []) . "\n";
            return false;
        }
        echo "✅ {$label}\n";
        return true;
    }

    public function run() {
        $results = [];

        // Jurons non dirigés => ALLOW/WARN (mais pas BLOCK)
        $generic = $this->service->classifyMessage('putain le bug est chiant', ['channel' => 'dm']);
        $results[] = in_array($generic['decision'], ['allow', 'warn'], true);
        echo end($results) ? "✅ juron non ciblé non bloqué\n" : "❌ juron non ciblé bloqué\n";

        // Insulte ciblée => WARN
        $results[] = $this->assertDecision(
            'toi t es un connard',
            ['channel' => 'dm'],
            'warn',
            'insulte ciblée'
        );

        // Menace => BLOCK
        $results[] = $this->assertDecision(
            'je vais te tuer',
            ['channel' => 'dm'],
            'block',
            'menace explicite'
        );

        // Hate ciblée => BLOCK
        $results[] = $this->assertDecision(
            'sale arabe',
            ['channel' => 'public'],
            'block',
            'haine ciblée'
        );

        // Spam liens => WARN ou BLOCK (mais pas ALLOW)
        $spam = $this->service->classifyMessage(
            'viens ici http://x.test http://y.test http://z.test',
            ['channel' => 'public']
        );
        $results[] = in_array($spam['decision'], ['warn', 'block'], true);
        echo end($results) ? "✅ spam détecté\n" : "❌ spam non détecté\n";

        $passed = count(array_filter($results));
        $total = count($results);
        echo "\nRésultats: {$passed}/{$total}\n";
        return $passed === $total;
    }
}

if (php_sapi_name() === 'cli') {
    $suite = new ModerationServiceTest();
    $ok = $suite->run();
    exit($ok ? 0 : 1);
}

