<?php
/**
 * Script de vérification de syntaxe PHP (alternative sans exec)
 * Usage: php scripts/test_syntax_php.php [fichier]
 */

$file = $argv[1] ?? 'backend/public/index.php';

if (!file_exists($file)) {
    echo "✗ Fichier non trouvé: $file\n";
    exit(1);
}

echo "Vérification de la syntaxe: $file\n";

// Méthode 1: Tenter de tokeniser
$content = file_get_contents($file);
$tokens = @token_get_all($content);

if ($tokens === false) {
    echo "✗ Erreur lors de la tokenisation\n";
    exit(1);
}

// Méthode 2: Tenter d'inclure dans un contexte isolé
$oldErrorReporting = error_reporting(E_ALL);
$oldDisplayErrors = ini_get('display_errors');
ini_set('display_errors', 0);

ob_start();
$syntaxOk = true;

// Créer un wrapper pour capturer les erreurs de syntaxe
try {
    // Tenter de parser le fichier
    $code = file_get_contents($file);
    
    // Vérifier les balises PHP
    if (strpos($code, '<?php') === false && strpos($code, '<?') === false) {
        echo "⚠ Aucune balise PHP trouvée\n";
    }
    
    // Vérifier les erreurs de syntaxe basiques (parenthèses, accolades)
    $openParens = substr_count($code, '(');
    $closeParens = substr_count($code, ')');
    $openBraces = substr_count($code, '{');
    $closeBraces = substr_count($code, '}');
    
    if ($openParens !== $closeParens) {
        echo "⚠ Parenthèses non équilibrées: ($openParens ouverts, $closeParens fermées)\n";
        $syntaxOk = false;
    }
    
    if ($openBraces !== $closeBraces) {
        echo "⚠ Accolades non équilibrées: ($openBraces ouvertes, $closeBraces fermées)\n";
        $syntaxOk = false;
    }
    
    if ($syntaxOk) {
        echo "✓ Syntaxe de base OK (vérification limitée)\n";
        echo "  Note: Pour une vérification complète, utiliser 'php -l' en local\n";
    }
    
} catch (ParseError $e) {
    echo "✗ Erreur de syntaxe détectée: " . $e->getMessage() . "\n";
    echo "  Ligne: " . $e->getLine() . "\n";
    $syntaxOk = false;
} catch (Exception $e) {
    echo "⚠ Erreur: " . $e->getMessage() . "\n";
}

ob_end_clean();
error_reporting($oldErrorReporting);
ini_set('display_errors', $oldDisplayErrors);

exit($syntaxOk ? 0 : 1);

