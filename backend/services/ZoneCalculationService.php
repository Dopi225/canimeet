<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../utils/Geo.php';

/**
 * 🔥 PHASE 1: ZoneCalculationService
 * 
 * Service isolé pour calculer les zones géographiques à partir de positions GPS
 * Privacy-by-design : Ne stocke JAMAIS de position exacte, uniquement des zones agrégées
 * 
 * Supporte 2 méthodes :
 * - Grille géographique (simple, rapide, recommandé)
 * - H3 (si bibliothèque disponible, plus précis)
 * 
 * RÈGLES STRICTES :
 * - Taille minimale cellule : 200m (privacy)
 * - Toutes les positions sont floutées avant agrégation
 * - Aucune position exacte n'est persistée
 */
class ZoneCalculationService {
    private $db;
    private $minCellSizeMeters;
    private $useH3;
    
    public function __construct() {
        $this->db = Database::getInstance();
        // 🔥 PHASE 1: Configuration depuis feature flags (défaut: 200m)
        $this->minCellSizeMeters = $this->getConfigValue('min_cell_size_meters', 200);
        $this->useH3 = $this->hasH3Support();
    }
    
    /**
     * Récupère une valeur de configuration depuis feature flags
     */
    public function getConfigValue($key, $default) {
        try {
            $config = $this->db->fetchOne(
                "SELECT metadata FROM feature_flags WHERE flag_key = 'zone_tracking_config'"
            );
            if ($config && $config['metadata']) {
                $metadata = json_decode($config['metadata'], true);
                return $metadata[$key] ?? $default;
            }
        } catch (Exception $e) {
            Logger::warning('ZoneCalculationService: Erreur récupération config', [
                'key' => $key,
                'error' => $e->getMessage()
            ]);
        }
        return $default;
    }
    
    /**
     * Vérifie si H3 est disponible (optionnel, fallback sur grille)
     */
    private function hasH3Support() {
        // Pour l'instant, on utilise uniquement la grille (plus simple, pas de dépendance)
        // H3 peut être ajouté plus tard si nécessaire
        return false;
    }
    
    /**
     * 🔥 PHASE 1: Calcule le zone_id pour une position GPS
     * 
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param int|null $resolution Résolution (niveau de zoom, optionnel)
     * @return string zone_id unique
     */
    public function calculateZoneId($lat, $lon, $resolution = null) {
        // Validation des coordonnées
        if (!is_numeric($lat) || !is_numeric($lon) || 
            $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            throw new InvalidArgumentException('Coordonnées GPS invalides');
        }
        
        if ($this->useH3) {
            return $this->calculateH3ZoneId($lat, $lon, $resolution);
        } else {
            return $this->calculateGridZoneId($lat, $lon, $resolution);
        }
    }
    
    /**
     * Calcule zone_id avec grille géographique (méthode recommandée)
     * 
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param int|null $resolution Résolution (niveau de zoom)
     * @return string zone_id
     */
    private function calculateGridZoneId($lat, $lon, $resolution = null) {
        // 🔥 PRIVACY: Taille minimale cellule = 200m (0.0018°)
        // Plus le zoom est élevé, plus les cellules sont petites, mais jamais < 200m
        $cellSizeDegrees = $this->minCellSizeMeters / 111000.0; // 200m ≈ 0.0018°
        
        // Adapter selon le zoom si fourni
        if ($resolution !== null) {
            // Zoom 6-8: 0.1° (≈11km)
            // Zoom 9-11: 0.05° (≈5.5km)
            // Zoom 12-13: 0.01° (≈1.1km)
            // Zoom 14+: 0.0018° (≈200m) - MINIMUM pour privacy
            if ($resolution <= 8) {
                $cellSizeDegrees = 0.1;
            } elseif ($resolution <= 11) {
                $cellSizeDegrees = 0.05;
            } elseif ($resolution <= 13) {
                $cellSizeDegrees = 0.01;
            } else {
                $cellSizeDegrees = 0.0018; // Minimum 200m
            }
        }
        
        // Calculer la cellule de grille
        $cell = getGridCell($lat, $lon, $cellSizeDegrees);
        
        // Zone ID = type:resolution:cell_key
        $resolutionStr = $resolution !== null ? (string)$resolution : 'default';
        return "grid:{$resolutionStr}:{$cell['cell_key']}";
    }
    
    /**
     * Calcule zone_id avec H3 (si disponible)
     * 
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param int|null $resolution Résolution H3 (0-15)
     * @return string zone_id
     */
    private function calculateH3ZoneId($lat, $lon, $resolution = null) {
        // 🔥 PHASE 1: H3 non implémenté pour l'instant (pas de dépendance)
        // Peut être ajouté plus tard si nécessaire
        // Pour l'instant, fallback sur grille
        return $this->calculateGridZoneId($lat, $lon, $resolution);
    }
    
    /**
     * 🔥 PHASE 1: Crée ou récupère une zone dans la base de données
     * 
     * @param string $zoneId Identifiant de la zone
     * @param float $lat Latitude du centre
     * @param float $lon Longitude du centre
     * @param int $cellSizeMeters Taille de la cellule en mètres
     * @param string $zoneType Type de zone ('grid' ou 'h3')
     * @param int $resolution Résolution
     * @return array Zone créée ou existante
     */
    public function getOrCreateZone($zoneId, $lat, $lon, $cellSizeMeters, $zoneType = 'grid', $resolution = 0) {
        // Vérifier si la zone existe déjà
        $existing = $this->db->fetchOne(
            "SELECT * FROM zones WHERE zone_id = ?",
            [$zoneId]
        );
        
        if ($existing) {
            return $existing;
        }
        
        // Créer la nouvelle zone
        try {
            $this->db->query(
                "INSERT INTO zones (zone_id, zone_type, resolution, center_lat, center_lon, cell_size_meters)
                 VALUES (?, ?, ?, ?, ?, ?)",
                [$zoneId, $zoneType, $resolution, $lat, $lon, $cellSizeMeters]
            );
            
            // Récupérer la zone créée
            $zone = $this->db->fetchOne(
                "SELECT * FROM zones WHERE zone_id = ?",
                [$zoneId]
            );
            
            Logger::debug('ZoneCalculationService: Zone créée', [
                'zone_id' => $zoneId,
                'type' => $zoneType,
                'cell_size_meters' => $cellSizeMeters
            ]);
            
            return $zone;
        } catch (Exception $e) {
            // Si erreur (concurrence), récupérer la zone existante
            Logger::warning('ZoneCalculationService: Erreur création zone (concurrence possible)', [
                'zone_id' => $zoneId,
                'error' => $e->getMessage()
            ]);
            
            $zone = $this->db->fetchOne(
                "SELECT * FROM zones WHERE zone_id = ?",
                [$zoneId]
            );
            
            if (!$zone) {
                throw new Exception("Impossible de créer ou récupérer la zone: {$zoneId}");
            }
            
            return $zone;
        }
    }
    
    /**
     * 🔥 PHASE 1: Valide qu'une position GPS est cohérente
     * 
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param float|null $previousLat Latitude précédente (optionnel)
     * @param float|null $previousLon Longitude précédente (optionnel)
     * @param int|null $previousTimestamp Timestamp précédent (optionnel)
     * @param float|null $speed Vitesse en m/s (optionnel)
     * @return bool True si valide, false si incohérent
     */
    public function validatePosition($lat, $lon, $previousLat = null, $previousLon = null, $previousTimestamp = null, $speed = null) {
        // Validation de base
        if (!is_numeric($lat) || !is_numeric($lon) || 
            $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
            return false;
        }
        
        // Si on a une position précédente, valider la cohérence
        if ($previousLat !== null && $previousLon !== null && $previousTimestamp !== null) {
            $distanceKm = haversineDistanceKm($previousLat, $previousLon, $lat, $lon);
            $timeDiffSeconds = time() - $previousTimestamp;
            
            if ($timeDiffSeconds <= 0) {
                return false; // Timestamp invalide
            }
            
            // Calculer la vitesse réelle
            $realSpeedMs = ($distanceKm * 1000) / $timeDiffSeconds;
            
            // 🔥 VALIDATION: Vitesse maximale réaliste = 5 m/s (18 km/h, marche rapide)
            // Ignorer les points avec vitesse irréaliste (GPS erroné, transport rapide)
            $maxSpeedMs = $this->getConfigValue('max_speed_ms', 5.0);
            
            if ($realSpeedMs > $maxSpeedMs) {
                Logger::debug('ZoneCalculationService: Position rejetée (vitesse irréaliste)', [
                    'distance_km' => $distanceKm,
                    'time_seconds' => $timeDiffSeconds,
                    'speed_ms' => $realSpeedMs,
                    'max_speed_ms' => $maxSpeedMs
                ]);
                return false;
            }
            
            // Si vitesse fournie, comparer avec vitesse réelle
            if ($speed !== null) {
                $speedDiff = abs($realSpeedMs - $speed);
                // Tolérance de 2 m/s pour erreurs GPS
                if ($speedDiff > 2.0) {
                    Logger::debug('ZoneCalculationService: Position rejetée (vitesse GPS incohérente)', [
                        'gps_speed_ms' => $speed,
                        'real_speed_ms' => $realSpeedMs,
                        'diff' => $speedDiff
                    ]);
                    return false;
                }
            }
        }
        
        return true;
    }
    
    /**
     * 🔥 PHASE 1: Extrait les informations d'une zone depuis son zone_id
     * 
     * @param string $zoneId Identifiant de la zone
     * @return array|null Informations de la zone ou null si invalide
     */
    public function parseZoneId($zoneId) {
        // Format: type:resolution:cell_key
        // Exemple: grid:13:46.5800,0.3400
        $parts = explode(':', $zoneId, 3);
        
        if (count($parts) !== 3) {
            return null;
        }
        
        [$type, $resolution, $cellKey] = $parts;
        
        // Parser cell_key (lat,lon)
        $coords = explode(',', $cellKey, 2);
        if (count($coords) !== 2) {
            return null;
        }
        
        return [
            'type' => $type,
            'resolution' => (int)$resolution,
            'cell_key' => $cellKey,
            'cell_lat' => (float)$coords[0],
            'cell_lon' => (float)$coords[1]
        ];
    }
}
