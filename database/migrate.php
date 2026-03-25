<?php
/**
 * Script de migration automatique pour MattingMatch
 * Usage: php database/migrate.php
 */

// Charger la configuration
$configPath = __DIR__ . '/../backend/config/config.php';
if (!file_exists($configPath)) {
    die("❌ Erreur: Fichier de configuration introuvable: $configPath\n");
}

$config = require $configPath;
$db = $config['database'];

// Connexion à la base de données
try {
    $dsn = "mysql:host={$db['host']};charset={$db['charset']}";
    $pdo = new PDO($dsn, $db['username'], $db['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION
    ]);
    
    // Créer la base de données si elle n'existe pas
    $pdo->exec("CREATE DATABASE IF NOT EXISTS `{$db['dbname']}` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");
    $pdo->exec("USE `{$db['dbname']}`");
    
    echo "✅ Connexion à la base de données réussie\n";
    echo "📦 Base de données: {$db['dbname']}\n\n";
    
} catch (PDOException $e) {
    die("❌ Erreur de connexion à la base de données: " . $e->getMessage() . "\n");
}

// Lire le fichier SQL
$sqlFile = __DIR__ . '/migration.sql';
if (!file_exists($sqlFile)) {
    die("❌ Erreur: Fichier SQL introuvable: $sqlFile\n");
}

$sql = file_get_contents($sqlFile);

// Exécuter les requêtes
try {
    echo "🔄 Exécution de la migration...\n";
    
    // Désactiver temporairement les vérifications de clés étrangères
    $pdo->exec("SET FOREIGN_KEY_CHECKS = 0");
    
    // Diviser le SQL en requêtes individuelles
    $statements = array_filter(
        array_map('trim', explode(';', $sql)),
        function($stmt) {
            return !empty($stmt) && !preg_match('/^--/', $stmt) && !preg_match('/^SET/', $stmt);
        }
    );
    
    $count = 0;
    foreach ($statements as $statement) {
        if (empty(trim($statement))) continue;
        
        try {
            $pdo->exec($statement);
            $count++;
            
            // Extraire le nom de la table créée (ignorer "IF" de "IF NOT EXISTS")
            if (preg_match('/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`"]?(\w+)[`"]?/i', $statement, $matches)) {
                $tableName = strtolower($matches[1]);
                if ($tableName !== 'if') {
                    echo "  ✅ Table créée: {$matches[1]}\n";
                }
            }
        } catch (PDOException $e) {
            // Ignorer les erreurs "table already exists"
            if (strpos($e->getMessage(), 'already exists') === false) {
                echo "  ⚠️  Avertissement: " . $e->getMessage() . "\n";
            }
        }
    }
    
    // Réactiver les vérifications de clés étrangères
    $pdo->exec("SET FOREIGN_KEY_CHECKS = 1");
    
    echo "\n✅ Migration terminée avec succès !\n";
    echo "📊 Nombre de tables créées/vérifiées: $count\n";
    
} catch (PDOException $e) {
    $pdo->exec("SET FOREIGN_KEY_CHECKS = 1");
    die("❌ Erreur lors de la migration: " . $e->getMessage() . "\n");
}

echo "\n🎉 Votre base de données est prête à être utilisée !\n";

