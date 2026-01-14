<?php
/**
 * Script de migration automatique pour toutes les migrations
 * 
 * Exécute toutes les migrations dans l'ordre et de manière idempotente.
 * 
 * Usage: php database/migrate_all.php
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../backend/config/load_env.php';

require_once __DIR__ . '/../backend/core/Database.php';
require_once __DIR__ . '/../backend/core/Logger.php';

echo "🔄 Démarrage des migrations\n\n";

try {
    $db = Database::getInstance();
    
    // Créer table de suivi des migrations si elle n'existe pas
    $db->query("
        CREATE TABLE IF NOT EXISTS schema_migrations (
            id INT AUTO_INCREMENT PRIMARY KEY,
            migration_name VARCHAR(255) NOT NULL UNIQUE,
            executed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            INDEX idx_migration_name (migration_name)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
    ");
    
    // Liste des migrations à exécuter (dans l'ordre)
    $migrations = [
        '001_add_embedding_v2.sql',
        '002_add_event_outbox.sql',
        '003_add_indexes_embeddings.sql',
        '004_add_walk_views.sql',
        '005_add_walk_streaks.sql',
        '006_add_walk_badges.sql',
        '007_add_like_type.sql', // 🔥 NOUVEAU : Support likes différés vs temps réel
        '008_add_zone_tracking_tables.sql', // 🔥 PHASE 1: Système de tracking zones (sans impact)
        '009_add_walk_events_and_habit_zones.sql', // 🔥 NOUVEAU : Système intelligent de balades avec zones d'habitude
        '010_add_city_walk_zones.sql', // 🔥 OPTIMISATION : Zones candidates par ville (zones collectives)
        '011_add_social_signals_and_walk_experience.sql', // 🔥 NOUVEAU : Signaux sociaux et expérience de balade
    ];
    
    $migrationsDir = __DIR__ . '/migrations';
    $executed = 0;
    $skipped = 0;
    
    foreach ($migrations as $migration) {
        $migrationPath = $migrationsDir . '/' . $migration;
        
        if (!file_exists($migrationPath)) {
            echo "⚠️  Fichier de migration introuvable: {$migration}\n";
            continue;
        }
        
        // Vérifier si la migration a déjà été exécutée
        $existing = $db->fetchOne(
            "SELECT id FROM schema_migrations WHERE migration_name = ?",
            [$migration]
        );
        
        if ($existing) {
            echo "⏭️  Migration déjà exécutée: {$migration}\n";
            $skipped++;
            continue;
        }
        
        echo "📦 Exécution de: {$migration}\n";
        
        try {
            // Lire le fichier SQL
            $sql = file_get_contents($migrationPath);
            
            if (empty($sql)) {
                echo "   ⚠️  Fichier vide, skip\n";
                continue;
            }
            
            // Exécuter les requêtes (séparées par ;)
            // Note: PDO ne supporte pas les requêtes multiples par défaut
            // On doit les exécuter une par une
            $statements = array_filter(
                array_map('trim', explode(';', $sql)),
                function($stmt) {
                    return !empty($stmt) && 
                           !preg_match('/^(--|\/\*|SET|PREPARE|EXECUTE|DEALLOCATE)/i', $stmt);
                }
            );
            
            $db->getConnection()->beginTransaction();
            
            try {
                foreach ($statements as $statement) {
                    if (!empty(trim($statement))) {
                        $db->getConnection()->exec($statement);
                    }
                }
                
                // Enregistrer la migration comme exécutée
                $db->query(
                    "INSERT INTO schema_migrations (migration_name) VALUES (?)",
                    [$migration]
                );
                
                $db->getConnection()->commit();
                
                echo "   ✅ Migration exécutée avec succès\n";
                $executed++;
                
            } catch (Exception $e) {
                $db->getConnection()->rollBack();
                throw $e;
            }
            
        } catch (Exception $e) {
            echo "   ❌ Erreur lors de l'exécution: " . $e->getMessage() . "\n";
            Logger::error('Migration error', [
                'migration' => $migration,
                'error' => $e->getMessage()
            ]);
            
            // Demander confirmation pour continuer
            echo "   ⚠️  Continuer avec les migrations suivantes? (o/n): ";
            $handle = fopen("php://stdin", "r");
            $line = fgets($handle);
            fclose($handle);
            
            if (trim($line) !== 'o' && trim($line) !== 'O') {
                echo "\n❌ Arrêt des migrations\n";
                exit(1);
            }
        }
    }
    
    echo "\n📊 Résumé:\n";
    echo "   ✅ Exécutées: {$executed}\n";
    echo "   ⏭️  Ignorées (déjà exécutées): {$skipped}\n";
    echo "\n✅ Migrations terminées\n";
    
} catch (Exception $e) {
    echo "\n❌ Erreur fatale: " . $e->getMessage() . "\n";
    Logger::error('Migration fatal error', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    exit(1);
}

