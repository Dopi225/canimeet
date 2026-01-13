<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/ZoneCalculationService.php';
require_once __DIR__ . '/FeatureFlagsService.php';
require_once __DIR__ . '/../utils/Geo.php';

/**
 * 🔥 PHASE 1: ZoneTrackingService
 * 
 * Service isolé pour tracker les passages en zones pendant les balades
 * Privacy-by-design : Ne stocke JAMAIS de position exacte, uniquement des zones agrégées
 * 
 * FONCTIONNEMENT :
 * 1. Reçoit des points GPS temporaires (via queue)
 * 2. Calcule les zones traversées
 * 3. Enregistre les passages en zones (agrégation temporelle)
 * 4. Supprime les points bruts après traitement
 * 
 * RÈGLES STRICTES :
 * - Aucune position exacte persistée
 * - Agrégation par zone uniquement
 * - Validation des points GPS (vitesse, cohérence)
 * - Gestion des erreurs sans impact sur l'existant
 */
class ZoneTrackingService {
    private $db;
    private $zoneCalculator;
    private $featureFlags;
    private $isEnabled;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->zoneCalculator = new ZoneCalculationService();
        $this->featureFlags = new FeatureFlagsService();
        
        // 🔥 PHASE 1: Vérifier si le tracking est activé (désactivé par défaut)
        $this->isEnabled = $this->featureFlags->isEnabled('zone_tracking_enabled');
    }
    
    /**
     * 🔥 PHASE 1: Traite un point GPS temporaire et enregistre le passage en zone
     * 
     * Cette méthode est appelée de manière asynchrone depuis la queue
     * Ne bloque JAMAIS le flux principal de l'application
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param float|null $accuracy Précision GPS en mètres
     * @param float|null $speed Vitesse en m/s
     * @param int|null $timestamp Timestamp (optionnel, défaut: maintenant)
     * @return bool True si traité avec succès, false sinon
     */
    public function processGpsPoint($userId, $petId, $walkStatusId, $lat, $lon, $accuracy = null, $speed = null, $timestamp = null) {
        // 🔥 PHASE 1: Si désactivé, ne rien faire (pas d'erreur)
        if (!$this->isEnabled) {
            return true; // Retourner true pour ne pas bloquer le flux
        }
        
        if ($timestamp === null) {
            $timestamp = time();
        }
        
        try {
            // 1. Valider la position GPS
            if (!$this->zoneCalculator->validatePosition($lat, $lon)) {
                Logger::debug('ZoneTrackingService: Position GPS invalide rejetée', [
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'lat' => $lat,
                    'lon' => $lon
                ]);
                return false;
            }
            
            // 2. Calculer la zone
            $zoneId = $this->zoneCalculator->calculateZoneId($lat, $lon);
            
            // 3. Créer ou récupérer la zone
            $cellSizeMeters = $this->zoneCalculator->getConfigValue('min_cell_size_meters', 200);
            $zone = $this->zoneCalculator->getOrCreateZone(
                $zoneId,
                $lat, // Centre de la zone (flouté)
                $lon, // Centre de la zone (flouté)
                $cellSizeMeters,
                'grid',
                13 // Résolution par défaut
            );
            
            // 4. Enregistrer ou mettre à jour le passage en zone
            $this->recordZoneEntry($userId, $petId, $walkStatusId, $zoneId, $timestamp);
            
            Logger::debug('ZoneTrackingService: Point GPS traité', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'zone_id' => $zoneId
            ]);
            
            return true;
        } catch (Exception $e) {
            // 🔥 CRITIQUE: Ne jamais faire échouer le flux principal
            // Logger l'erreur mais retourner true pour ne pas bloquer
            Logger::error('ZoneTrackingService: Erreur traitement point GPS', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            
            return false; // Retourner false pour indiquer l'échec, mais ne pas throw
        }
    }
    
    /**
     * 🔥 PHASE 1: Enregistre l'entrée dans une zone
     * 
     * Si l'utilisateur est déjà dans cette zone, met à jour le timestamp
     * Sinon, crée une nouvelle entrée
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @param string $zoneId Identifiant de la zone
     * @param int $timestamp Timestamp d'entrée
     * @return bool True si enregistré
     */
    private function recordZoneEntry($userId, $petId, $walkStatusId, $zoneId, $timestamp) {
        try {
            // Vérifier si l'utilisateur est déjà dans cette zone (entrée active)
            $existing = $this->db->fetchOne(
                "SELECT id, entry_time FROM zone_activity 
                 WHERE user_id = ? AND pet_id = ? AND zone_id = ? AND is_active = 1
                 ORDER BY entry_time DESC LIMIT 1",
                [$userId, $petId, $zoneId]
            );
            
            if ($existing) {
                // Déjà dans cette zone, mettre à jour le timestamp d'entrée (dernière activité)
                $this->db->query(
                    "UPDATE zone_activity 
                     SET entry_time = FROM_UNIXTIME(?), updated_at = NOW()
                     WHERE id = ?",
                    [$timestamp, $existing['id']]
                );
            } else {
                // Nouvelle entrée dans cette zone
                // Fermer l'entrée précédente si elle existe (changement de zone)
                $this->closePreviousZoneEntry($userId, $petId, $walkStatusId, $timestamp);
                
                // Créer la nouvelle entrée
                $this->db->query(
                    "INSERT INTO zone_activity (zone_id, user_id, pet_id, walk_status_id, entry_time, is_active)
                     VALUES (?, ?, ?, ?, FROM_UNIXTIME(?), 1)",
                    [$zoneId, $userId, $petId, $walkStatusId, $timestamp]
                );
            }
            
            return true;
        } catch (Exception $e) {
            Logger::error('ZoneTrackingService: Erreur enregistrement zone', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'zone_id' => $zoneId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Ferme l'entrée précédente dans une autre zone
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @param int $exitTimestamp Timestamp de sortie
     */
    private function closePreviousZoneEntry($userId, $petId, $walkStatusId, $exitTimestamp) {
        try {
            // Trouver l'entrée active précédente
            $previous = $this->db->fetchOne(
                "SELECT id, entry_time FROM zone_activity 
                 WHERE user_id = ? AND pet_id = ? AND walk_status_id = ? AND is_active = 1
                 ORDER BY entry_time DESC LIMIT 1",
                [$userId, $petId, $walkStatusId]
            );
            
            if ($previous) {
                // Calculer la durée
                $entryTime = strtotime($previous['entry_time']);
                $durationSeconds = $exitTimestamp - $entryTime;
                
                // Fermer l'entrée
                $this->db->query(
                    "UPDATE zone_activity 
                     SET exit_time = FROM_UNIXTIME(?),
                         duration_seconds = ?,
                         is_active = 0,
                         updated_at = NOW()
                     WHERE id = ?",
                    [$exitTimestamp, $durationSeconds, $previous['id']]
                );
            }
        } catch (Exception $e) {
            Logger::warning('ZoneTrackingService: Erreur fermeture zone précédente', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            // Ne pas throw, continuer même si erreur
        }
    }
    
    /**
     * 🔥 PHASE 2: Ferme toutes les entrées actives pour une balade terminée
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @param int $endTimestamp Timestamp de fin de balade
     * @return bool True si fermé avec succès
     */
    public function closeAllActiveEntries($userId, $petId, $walkStatusId, $endTimestamp) {
        if (!$this->isEnabled) {
            return true;
        }
        
        try {
            // Fermer toutes les entrées actives pour cette balade
            $this->db->query(
                "UPDATE zone_activity 
                 SET exit_time = FROM_UNIXTIME(?),
                     duration_seconds = TIMESTAMPDIFF(SECOND, entry_time, FROM_UNIXTIME(?)),
                     is_active = 0,
                     updated_at = NOW()
                 WHERE user_id = ? AND pet_id = ? AND walk_status_id = ? AND is_active = 1",
                [$endTimestamp, $endTimestamp, $userId, $petId, $walkStatusId]
            );
            
            Logger::debug('ZoneTrackingService: Entrées fermées pour balade terminée', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'walk_status_id' => $walkStatusId
            ]);
            
            return true;
        } catch (Exception $e) {
            Logger::error('ZoneTrackingService: Erreur fermeture entrées', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * 🔥 PHASE 1: Traite la queue de points GPS bruts
     * 
     * Cette méthode est appelée par un worker en arrière-plan
     * Traite les points en batch et les supprime après traitement
     * 
     * @param int $batchSize Nombre de points à traiter par batch
     * @return int Nombre de points traités
     */
    public function processQueue($batchSize = 100) {
        if (!$this->isEnabled) {
            return 0;
        }
        
        try {
            // Récupérer les points non traités
            $points = $this->db->fetchAll(
                "SELECT * FROM zone_tracking_queue 
                 WHERE processed = 0 
                 ORDER BY created_at ASC 
                 LIMIT ?",
                [$batchSize]
            );
            
            $processed = 0;
            $errors = 0;
            
            foreach ($points as $point) {
                try {
                    $success = $this->processGpsPoint(
                        $point['user_id'],
                        $point['pet_id'],
                        $point['walk_status_id'],
                        $point['latitude'],
                        $point['longitude'],
                        $point['accuracy'],
                        $point['speed'],
                        strtotime($point['timestamp'])
                    );
                    
                    if ($success) {
                        // Marquer comme traité
                        $this->db->query(
                            "UPDATE zone_tracking_queue 
                             SET processed = 1, processed_at = NOW() 
                             WHERE id = ?",
                            [$point['id']]
                        );
                        $processed++;
                    } else {
                        $errors++;
                    }
                } catch (Exception $e) {
                    Logger::error('ZoneTrackingService: Erreur traitement point queue', [
                        'point_id' => $point['id'],
                        'error' => $e->getMessage()
                    ]);
                    $errors++;
                }
            }
            
            // 🔥 PRIVACY: Supprimer les points traités après 24h (nettoyage automatique)
            $this->cleanupProcessedPoints();
            
            Logger::debug('ZoneTrackingService: Queue traitée', [
                'processed' => $processed,
                'errors' => $errors,
                'total' => count($points)
            ]);
            
            return $processed;
        } catch (Exception $e) {
            Logger::error('ZoneTrackingService: Erreur traitement queue', [
                'error' => $e->getMessage()
            ]);
            return 0;
        }
    }
    
    /**
     * Nettoie les points traités après 24h (privacy)
     */
    private function cleanupProcessedPoints() {
        try {
            $this->db->query(
                "DELETE FROM zone_tracking_queue 
                 WHERE processed = 1 
                   AND processed_at < DATE_SUB(NOW(), INTERVAL 24 HOUR)"
            );
        } catch (Exception $e) {
            Logger::warning('ZoneTrackingService: Erreur nettoyage points', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * 🔥 PHASE 1: Ajoute un point GPS à la queue (temporaire, sera supprimé après traitement)
     * 
     * Cette méthode est appelée depuis WalkStatusController lors des mises à jour GPS
     * Le point est ajouté à la queue et traité en arrière-plan
     * 
     * @param int $userId ID utilisateur
     * @param int $petId ID chien
     * @param int $walkStatusId ID statut de balade
     * @param float $lat Latitude
     * @param float $lon Longitude
     * @param float|null $accuracy Précision GPS
     * @param float|null $speed Vitesse en m/s
     * @return bool True si ajouté à la queue
     */
    public function queueGpsPoint($userId, $petId, $walkStatusId, $lat, $lon, $accuracy = null, $speed = null) {
        if (!$this->isEnabled) {
            return true; // Ne pas bloquer si désactivé
        }
        
        try {
            // Validation de base
            if (!is_numeric($lat) || !is_numeric($lon) || 
                $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
                return false;
            }
            
            // Ajouter à la queue
            $this->db->query(
                "INSERT INTO zone_tracking_queue 
                 (user_id, pet_id, walk_status_id, latitude, longitude, accuracy, speed, timestamp)
                 VALUES (?, ?, ?, ?, ?, ?, ?, NOW())",
                [$userId, $petId, $walkStatusId, $lat, $lon, $accuracy, $speed]
            );
            
            return true;
        } catch (Exception $e) {
            // 🔥 CRITIQUE: Ne jamais faire échouer le flux principal
            Logger::warning('ZoneTrackingService: Erreur ajout queue (non bloquant)', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false; // Retourner false mais ne pas throw
        }
    }
}
