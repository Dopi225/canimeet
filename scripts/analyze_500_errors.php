<?php
/**
 * Script d'analyse spécifique des erreurs 500 dans les logs
 * Usage: php scripts/analyze_500_errors.php [jours]
 */

$days = isset($argv[1]) ? (int)$argv[1] : 1;
$logDir = 'backend/logs';
$errors = [];

echo "=========================================\n";
echo "ANALYSE DES ERREURS 500\n";
echo "Période: $days jour(s)\n";
echo "=========================================\n\n";

// Analyser les logs des X derniers jours
for ($i = 0; $i < $days; $i++) {
    $date = date('Y-m-d', strtotime("-$i days"));
    $logFile = "$logDir/$date.log";
    
    if (!file_exists($logFile)) {
        continue;
    }
    
    echo "Analyse de: $logFile\n";
    $lines = file($logFile);
    
    foreach ($lines as $lineNum => $line) {
        // Chercher les erreurs 500, fatal, exception
        if (preg_match('/\[ERROR\].*?(500|Fatal|Exception|fatal error|Parse error)/i', $line, $matches)) {
            $errors[] = [
                'file' => $logFile,
                'line' => $lineNum + 1,
                'content' => trim($line),
                'type' => $matches[1]
            ];
        }
        
        // Chercher les stack traces
        if (preg_match('/Stack trace|#0|Fatal error|Parse error/i', $line)) {
            $errors[] = [
                'file' => $logFile,
                'line' => $lineNum + 1,
                'content' => trim($line),
                'type' => 'stack_trace'
            ];
        }
    }
}

if (empty($errors)) {
    echo "\n✓ Aucune erreur 500 trouvée dans les logs analysés\n";
    echo "\nCela peut signifier:\n";
    echo "1. Les erreurs ne sont pas loggées (vérifier la configuration de logging)\n";
    echo "2. Les erreurs sont dans les logs PHP/Apache (pas dans les logs applicatifs)\n";
    echo "3. Les erreurs sont très récentes (vérifier les logs en temps réel)\n";
    echo "\nVérifier les logs PHP/Apache:\n";
    echo "  tail -100 /var/log/php-fpm/error.log\n";
    echo "  tail -100 /var/log/apache2/error.log\n";
} else {
    echo "\n" . count($errors) . " erreur(s) trouvée(s):\n\n";
    
    // Grouper par type
    $grouped = [];
    foreach ($errors as $error) {
        $type = $error['type'];
        if (!isset($grouped[$type])) {
            $grouped[$type] = [];
        }
        $grouped[$type][] = $error;
    }
    
    foreach ($grouped as $type => $typeErrors) {
        echo "--- Type: $type (" . count($typeErrors) . " occurrence(s)) ---\n";
        foreach (array_slice($typeErrors, 0, 5) as $error) {
            echo "  [" . basename($error['file']) . ":" . $error['line'] . "] " . substr($error['content'], 0, 150) . "\n";
        }
        if (count($typeErrors) > 5) {
            echo "  ... et " . (count($typeErrors) - 5) . " autre(s)\n";
        }
        echo "\n";
    }
}

// Analyser aussi les logs PHP/Apache si accessibles
echo "=========================================\n";
echo "VÉRIFICATION DES LOGS SYSTÈME\n";
echo "=========================================\n\n";

$systemLogs = [
    '/var/log/php-fpm/error.log',
    '/var/log/apache2/error.log',
    '/var/log/httpd/error_log',
    '/usr/local/apache/logs/error_log'
];

foreach ($systemLogs as $logPath) {
    if (file_exists($logPath) && is_readable($logPath)) {
        echo "✓ Trouvé: $logPath\n";
        echo "  Dernières lignes:\n";
        $lastLines = array_slice(file($logPath), -10);
        foreach ($lastLines as $line) {
            if (preg_match('/500|Fatal|Exception|error/i', $line)) {
                echo "    " . trim($line) . "\n";
            }
        }
    }
}

echo "\n=========================================\n";
echo "RECOMMANDATIONS\n";
echo "=========================================\n";

if (empty($errors)) {
    echo "1. Vérifier les logs PHP/Apache directement\n";
    echo "2. Tester un endpoint et surveiller les logs en temps réel:\n";
    echo "   tail -f backend/logs/" . date('Y-m-d') . ".log &\n";
    echo "   curl https://mattingmatch.simacogroup.com/api/healthz\n";
    echo "3. Vérifier la configuration de logging dans Logger.php\n";
    echo "4. Activer le mode debug temporairement pour voir les erreurs\n";
} else {
    echo "1. Analyser les erreurs listées ci-dessus\n";
    echo "2. Identifier le fichier/ligne source du problème\n";
    echo "3. Appliquer le correctif approprié\n";
    echo "4. Tester après correction\n";
}

echo "=========================================\n";

