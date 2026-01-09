<?php
// backend/utils/Geo.php
function haversineDistanceKm(float $lat1, float $lon1, float $lat2, float $lon2): float {
    $earthRadiusKm = 6371.0;
    $dLat = deg2rad($lat2 - $lat1);
    $dLon = deg2rad($lon2 - $lon1);
    $a = sin($dLat/2) * sin($dLat/2) +
         cos(deg2rad($lat1)) * cos(deg2rad($lat2)) *
         sin($dLon/2) * sin($dLon/2);
    $c = 2 * atan2(sqrt($a), sqrt(1-$a));
    return $earthRadiusKm * $c;
}

/**
 * 🗺️ ZONES DE DENSITÉ : Calcule la cellule de grille pour une position donnée
 * 
 * @param float $lat Latitude
 * @param float $lon Longitude
 * @param float $cellSize Taille de la cellule en degrés (défaut: 0.0018 ≈ 200m)
 * @return array ['cell_lat' => float, 'cell_lon' => float, 'cell_key' => string]
 */
function getGridCell(float $lat, float $lon, float $cellSize = 0.0018): array {
    // Arrondir à la cellule la plus proche
    $cellLat = floor($lat / $cellSize) * $cellSize;
    $cellLon = floor($lon / $cellSize) * $cellSize;
    
    // Clé unique pour la cellule
    $cellKey = sprintf('%.4f,%.4f', $cellLat, $cellLon);
    
    return [
        'cell_lat' => $cellLat,
        'cell_lon' => $cellLon,
        'cell_key' => $cellKey,
        'cell_size' => $cellSize
    ];
}

/**
 * 🗺️ ZONES DE DENSITÉ : Agrège des positions en zones de densité
 * 
 * @param array $positions Array de ['lat' => float, 'lon' => float, ...]
 * @param float $cellSize Taille de la cellule en degrés (défaut: 0.0018 ≈ 200m)
 * @param int|null $zoom Niveau de zoom pour adapter la taille des cellules
 * @return array Array de zones avec ['lat' => float, 'lon' => float, 'count' => int, 'users' => array]
 */
function aggregateToDensityZones(array $positions, float $cellSize = 0.0018, ?int $zoom = null): array {
    // 🗺️ FLOU INTELLIGENT : Grille géographique adaptative basée sur l'activité réelle
    // Plus le zoom est élevé, plus les cellules sont petites, mais jamais plus précis que 200m
    // 200m = 0.0018° (200 / 111000)
    if ($zoom !== null) {
        // Zoom 6-8: 0.1° (≈11km) - Vue très large
        // Zoom 9-11: 0.05° (≈5.5km) - Vue large
        // Zoom 12-13: 0.01° (≈1.1km) - Vue moyenne
        // Zoom 14: 0.0018° (≈200m) - Vue proche (MAX, jamais plus précis que 200m)
        if ($zoom <= 8) {
            $cellSize = 0.1;
        } elseif ($zoom <= 11) {
            $cellSize = 0.05;
        } elseif ($zoom <= 13) {
            $cellSize = 0.01;
        } else {
            // Zoom 14 max : jamais plus précis que 200m (0.0018°)
            $cellSize = 0.0018;
        }
    }
    
    $zones = [];
    
    foreach ($positions as $pos) {
        if (!isset($pos['lat']) || !isset($pos['lon'])) {
            continue;
        }
        
        $lat = (float)$pos['lat'];
        $lon = (float)$pos['lon'];
        
        // Vérifier que les coordonnées sont valides
        if ($lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            continue;
        }
        
        $cell = getGridCell($lat, $lon, $cellSize);
        $cellKey = $cell['cell_key'];
        
        if (!isset($zones[$cellKey])) {
            // Centre de la cellule (milieu de la cellule)
            $zones[$cellKey] = [
                'lat' => $cell['cell_lat'] + ($cellSize / 2),
                'lon' => $cell['cell_lon'] + ($cellSize / 2),
                'count' => 0,
                'users' => [],
                'cell_size' => $cellSize
            ];
        }
        
        $zones[$cellKey]['count']++;
        // Stocker les infos de l'utilisateur (sans position exacte)
        $userInfo = $pos;
        unset($userInfo['lat'], $userInfo['lon']);
        $zones[$cellKey]['users'][] = $userInfo;
    }
    
    // Convertir en array indexé numériquement
    return array_values($zones);
}

/**
 * 🗺️ ZONES DE DENSITÉ : Floute une position pour la privacy
 * 
 * @param float $lat Latitude exacte
 * @param float $lon Longitude exacte
 * @param float $blurRadius Radius de floutage en degrés (défaut: 0.001 ≈ 111m)
 * @return array ['lat' => float, 'lon' => float]
 */
function blurPosition(float $lat, float $lon, float $blurRadius = 0.001): array {
    // Arrondir à la précision du blur radius
    $blurredLat = round($lat / $blurRadius) * $blurRadius;
    $blurredLon = round($lon / $blurRadius) * $blurRadius;
    
    return [
        'lat' => $blurredLat,
        'lon' => $blurredLon
    ];
}