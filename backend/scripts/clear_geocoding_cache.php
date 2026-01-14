<?php
/**
 * Script pour invalider le cache de géocodage
 * 
 * Utile après correction du géocodage pour supprimer les anciens résultats incorrects
 * 
 * Usage: php backend/scripts/clear_geocoding_cache.php
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../config/load_env.php';

require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';

echo "🔄 Invalidation du cache de géocodage...\n\n";

try {
    // Invalider toutes les clés de cache de géocodage
    // Le pattern doit correspondre au format utilisé par MemoryCache
    $pattern = 'geocode_city:*';
    $deleted = CacheService::deleteByPattern($pattern);
    
    echo "✅ Cache de géocodage invalidé\n";
    echo "📊 Nombre de clés supprimées : " . ($deleted ?? 0) . "\n\n";
    
    // Note : Le cache Redis L2 n'est pas invalidé automatiquement
    // Il expirera naturellement après 24h (TTL)
    echo "💡 Les prochaines recherches de villes utiliseront le nouveau système de géocodage\n";
    echo "   avec restriction par pays (FR par défaut) et validation géographique.\n\n";
    echo "⚠️  Note : Le cache Redis (L2) expirera automatiquement après 24h.\n";
    echo "   Pour forcer l'invalidation Redis, redémarrer le serveur Redis ou utiliser :\n";
    echo "   redis-cli KEYS 'geocode_city:*' | xargs redis-cli DEL\n";
    
} catch (Exception $e) {
    echo "❌ Erreur lors de l'invalidation du cache : " . $e->getMessage() . "\n";
    exit(1);
}

echo "\n✅ Terminé !\n";
