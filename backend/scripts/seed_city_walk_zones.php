<?php
/**
 * Script de seeding pour initialiser des zones candidates par ville
 * 
 * Crée 5-10 zones "neutres" pour chaque ville existante
 * Parcs, berges, quartiers calmes, grands trottoirs, places
 * 
 * Usage: php backend/scripts/seed_city_walk_zones.php
 */

// 🔥 FIX DEV/PROD : Charger les variables d'environnement explicitement
require_once __DIR__ . '/../config/load_env.php';

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../services/CityWalkZonesService.php';

// Fonction pour géocoder une ville (simplifiée, utilise une API ou base de données)
function geocodeCity($city, $country = 'FR') {
    // Pour l'instant, on utilise une base de données simple
    // En production, utiliser une API de géocodage (Nominatim, Google Maps, etc.)
    $commonCities = [
        'Poitiers' => ['lat' => 46.5800, 'lon' => 0.3400],
        'Paris' => ['lat' => 48.8566, 'lon' => 2.3522],
        'Lyon' => ['lat' => 45.7640, 'lon' => 4.8357],
        'Marseille' => ['lat' => 43.2965, 'lon' => 5.3698],
        'Toulouse' => ['lat' => 43.6047, 'lon' => 1.4442],
        'Nice' => ['lat' => 43.7102, 'lon' => 7.2620],
        'Nantes' => ['lat' => 47.2184, 'lon' => -1.5536],
        'Strasbourg' => ['lat' => 48.5734, 'lon' => 7.7521],
        'Montpellier' => ['lat' => 43.6108, 'lon' => 3.8767],
        'Bordeaux' => ['lat' => 44.8378, 'lon' => -0.5792],
    ];
    
    if (isset($commonCities[$city])) {
        return $commonCities[$city];
    }
    
    // Fallback : utiliser la base de données locations
    $db = Database::getInstance();
    $location = $db->fetchOne(
        "SELECT latitude, longitude FROM locations WHERE city = ? LIMIT 1",
        [$city]
    );
    
    if ($location) {
        // Décrypter si nécessaire
        try {
            require_once __DIR__ . '/../core/SecurityService.php';
            $lat = SecurityService::decrypt($location['latitude']);
            $lon = SecurityService::decrypt($location['longitude']);
            if ($lat !== false && $lon !== false && is_numeric($lat) && is_numeric($lon)) {
                return ['lat' => (float)$lat, 'lon' => (float)$lon];
            }
        } catch (Exception $e) {
            // Ignorer
        }
    }
    
    return null;
}

try {
    echo "🌱 Seeding des zones candidates par ville...\n\n";
    
    $db = Database::getInstance();
    $cityWalkZonesService = new CityWalkZonesService();
    
    // Récupérer toutes les villes uniques depuis locations
    $cities = $db->fetchAll(
        "SELECT DISTINCT city FROM locations WHERE city IS NOT NULL AND city != '' ORDER BY city"
    );
    
    if (empty($cities)) {
        echo "⚠️  Aucune ville trouvée dans locations. Utilisation de villes par défaut...\n";
        $cities = [
            ['city' => 'Poitiers'],
            ['city' => 'Paris'],
            ['city' => 'Lyon'],
        ];
    }
    
    $totalZones = 0;
    $citiesProcessed = 0;
    
    foreach ($cities as $cityRow) {
        $city = trim($cityRow['city']);
        if (empty($city)) {
            continue;
        }
        
        echo "📍 Traitement de la ville: $city\n";
        
        // Vérifier si des zones existent déjà
        $existingZones = $db->fetchOne(
            "SELECT COUNT(*) as count FROM city_walk_zones WHERE city = ?",
            [$city]
        );
        
        if (($existingZones['count'] ?? 0) > 0) {
            echo "   ⏭️  Zones déjà existantes, ignoré.\n";
            continue;
        }
        
        // Géocoder la ville
        $coords = geocodeCity($city);
        if (!$coords) {
            echo "   ⚠️  Impossible de géocoder $city, ignoré.\n";
            continue;
        }
        
        // Initialiser les zones par défaut
        $zones = $cityWalkZonesService->initializeDefaultZones(
            $city,
            $coords['lat'],
            $coords['lon'],
            7 // 7 zones par défaut
        );
        
        if (!empty($zones)) {
            $totalZones += count($zones);
            $citiesProcessed++;
            echo "   ✅ " . count($zones) . " zones créées\n";
        } else {
            echo "   ⚠️  Aucune zone créée\n";
        }
    }
    
    echo "\n✅ Seeding terminé!\n";
    echo "   - Villes traitées: $citiesProcessed\n";
    echo "   - Zones créées: $totalZones\n";
    
} catch (Exception $e) {
    echo "❌ Erreur lors du seeding: " . $e->getMessage() . "\n";
    if (class_exists('Logger')) {
        Logger::error('seed_city_walk_zones - Erreur', [
            'error' => $e->getMessage(),
            'trace' => $e->getTraceAsString()
        ]);
    }
    exit(1);
}
