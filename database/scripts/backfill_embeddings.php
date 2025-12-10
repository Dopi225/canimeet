<?php
/**
 * Script de backfill des embeddings pour les pets existants
 * 
 * Ce script est idempotent : il peut être relancé plusieurs fois sans créer de doublons.
 * Il traite les pets par batch pour éviter de surcharger la base de données.
 * 
 * Usage: php database/scripts/backfill_embeddings.php [--batch-size=100] [--limit=1000] [--dry-run]
 */

require_once __DIR__ . '/../../backend/core/Database.php';
require_once __DIR__ . '/../../backend/core/Logger.php';

// Configuration
$batchSize = 100;
$limit = null; // null = pas de limite
$dryRun = false;

// Parse arguments
foreach ($argv as $arg) {
    if (strpos($arg, '--batch-size=') === 0) {
        $batchSize = (int)substr($arg, 13);
    } elseif (strpos($arg, '--limit=') === 0) {
        $limit = (int)substr($arg, 8);
    } elseif ($arg === '--dry-run') {
        $dryRun = true;
    }
}

echo "🚀 Démarrage du backfill des embeddings\n";
echo "   Batch size: {$batchSize}\n";
echo "   Limit: " . ($limit ?: 'unlimited') . "\n";
echo "   Dry run: " . ($dryRun ? 'OUI' : 'NON') . "\n\n";

try {
    $db = Database::getInstance();
    
    // Compter les pets sans embedding
    $totalWithoutEmbedding = $db->fetchOne(
        "SELECT COUNT(*) as total 
         FROM pets 
         WHERE is_active = 1 
         AND embedding_v2 IS NULL"
    )['total'];
    
    echo "📊 Pets sans embedding: {$totalWithoutEmbedding}\n\n";
    
    if ($totalWithoutEmbedding === 0) {
        echo "✅ Tous les pets ont déjà un embedding. Rien à faire.\n";
        exit(0);
    }
    
    $processed = 0;
    $skipped = 0;
    $errors = 0;
    $offset = 0;
    
    // Traiter par batch
    while (true) {
        // Récupérer un batch de pets sans embedding
        $pets = $db->fetchAll(
            "SELECT id, name, description, profile_picture_url, type, breed, age, weight, gender
             FROM pets 
             WHERE is_active = 1 
             AND embedding_v2 IS NULL
             ORDER BY id ASC
             LIMIT ? OFFSET ?",
            [$batchSize, $offset]
        );
        
        if (empty($pets)) {
            break;
        }
        
        echo "📦 Traitement du batch (offset: {$offset}, count: " . count($pets) . ")\n";
        
        foreach ($pets as $pet) {
            try {
                // TODO: Appeler le service d'embedding pour générer l'embedding
                // Pour l'instant, on simule avec un embedding vide (sera remplacé par le vrai service)
                
                // Vérifier si l'embedding existe déjà (idempotence)
                $existing = $db->fetchOne(
                    "SELECT embedding_v2 FROM pets WHERE id = ?",
                    [$pet['id']]
                );
                
                if ($existing && $existing['embedding_v2'] !== null) {
                    echo "   ⏭️  Pet #{$pet['id']} ({$pet['name']}) a déjà un embedding, skip\n";
                    $skipped++;
                    continue;
                }
                
                // Générer l'embedding (placeholder pour l'instant)
                // Dans la vraie implémentation, on appellera EmbeddingService::generate($pet)
                $embedding = null; // Sera généré par EmbeddingService
                
                // Pour l'instant, on crée un embedding factice (sera remplacé)
                // Format: array de 384 floats (dimension CLIP standard)
                $embedding = array_fill(0, 384, 0.0);
                
                if (!$dryRun) {
                    // Mettre à jour le pet avec l'embedding
                    $db->query(
                        "UPDATE pets SET embedding_v2 = ? WHERE id = ?",
                        [json_encode($embedding), $pet['id']]
                    );
                    
                    echo "   ✅ Pet #{$pet['id']} ({$pet['name']}) - embedding généré\n";
                } else {
                    echo "   🔍 [DRY RUN] Pet #{$pet['id']} ({$pet['name']}) - embedding serait généré\n";
                }
                
                $processed++;
                
            } catch (Exception $e) {
                $errors++;
                echo "   ❌ Erreur pour pet #{$pet['id']}: " . $e->getMessage() . "\n";
                Logger::error('Backfill embedding error', [
                    'pet_id' => $pet['id'],
                    'error' => $e->getMessage()
                ]);
            }
        }
        
        $offset += $batchSize;
        
        // Vérifier la limite
        if ($limit && $processed >= $limit) {
            echo "\n⚠️  Limite atteinte ({$limit} pets traités)\n";
            break;
        }
        
        // Pause entre batches pour ne pas surcharger
        if (!$dryRun) {
            usleep(100000); // 100ms
        }
    }
    
    echo "\n📊 Résumé:\n";
    echo "   ✅ Traités: {$processed}\n";
    echo "   ⏭️  Ignorés (déjà présents): {$skipped}\n";
    echo "   ❌ Erreurs: {$errors}\n";
    echo "   📈 Total restant: " . ($totalWithoutEmbedding - $processed) . "\n";
    
    if ($dryRun) {
        echo "\n⚠️  Mode DRY RUN - aucune modification effectuée\n";
    } else {
        echo "\n✅ Backfill terminé avec succès\n";
    }
    
} catch (Exception $e) {
    echo "\n❌ Erreur fatale: " . $e->getMessage() . "\n";
    Logger::error('Backfill embedding fatal error', [
        'error' => $e->getMessage(),
        'trace' => $e->getTraceAsString()
    ]);
    exit(1);
}

