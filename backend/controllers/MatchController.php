<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../core/SecurityService.php';

class MatchController {
    private $db;
    private $matchingService;
    private const MAX_SEARCH_RADIUS_KM = 200;
    // La distance n'est pas une barrière d'affichage : ces bornes ne servent qu'à borner un paramètre
    // de préférence (signal interne) pour le tri.
    private const MIN_FREE_RADIUS_KM = 0;
    private const MIN_PREMIUM_RADIUS_KM = 0;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->matchingService = new MatchingService();
    }

    /**
     * Indique si le compte utilisateur est récent (pour fallback "éviter matching vide").
     */
    private function isNewUser($userId, $days = 7) {
        if (!$userId) return false;
        $row = $this->db->fetchOne("SELECT created_at FROM users WHERE id = ?", [$userId]);
        if (!$row || empty($row['created_at'])) return false;
        $ageDays = (time() - strtotime($row['created_at'])) / (60 * 60 * 24);
        return $ageDays < (float) $days;
    }

    /**
     * Vérifie que l'utilisateur a une localisation valide (ville + coords).
     * Retourne [bool $isValid, array|null $location]
     */
    private function getValidUserLocation($userId) {
        if (!$userId) return [false, null];
        $location = $this->db->fetchOne(
            "SELECT latitude, longitude, city FROM locations WHERE user_id = ?",
            [$userId]
        );
        if (!$location) return [false, null];

        $city = isset($location['city']) ? trim((string)$location['city']) : '';

        $lat = null;
        $lng = null;
        $decLat = SecurityService::decrypt($location['latitude'] ?? null);
        $decLng = SecurityService::decrypt($location['longitude'] ?? null);
        if ($decLat !== false && is_numeric($decLat)) $lat = (float)$decLat;
        elseif (isset($location['latitude']) && is_numeric($location['latitude'])) $lat = (float)$location['latitude'];
        if ($decLng !== false && is_numeric($decLng)) $lng = (float)$decLng;
        elseif (isset($location['longitude']) && is_numeric($location['longitude'])) $lng = (float)$location['longitude'];

        $isValid = ($city !== '' && $lat !== null && $lng !== null);
        return [$isValid, ['city' => $city, 'latitude' => $lat, 'longitude' => $lng]];
    }

    public function getPotentialMatches() {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            // Préconditions matching garanties par Middleware::requireMatchingReady
            $activePetId = $GLOBALS['current_active_pet_id'] ?? null;
            if (!$activePetId) {
                Response::error([
                    'message' => 'Aucun animal actif. Activez un profil animal avant de matcher.',
                    'action' => 'select_active_pet',
                    'action_label' => 'Choisir un animal actif',
                    'action_url' => '/pets'
                ], 409);
            }
            $pet = ['id' => (int)$activePetId];

            $page = $_GET['page'] ?? 1;
            $limit = $_GET['limit'] ?? 10;
            $offset = ($page - 1) * $limit;
            $cityFilter = $_GET['city'] ?? null; // Filtre par ville optionnel
            $requestedRadius = isset($_GET['max_distance']) ? (int)$_GET['max_distance'] : null;
            
            require_once __DIR__ . '/../services/SubscriptionService.php';
            $subscriptionService = new SubscriptionService();
            $isPremiumUser = $subscriptionService->isPremium($userId);
            $maxDistanceFilter = null;

            // ============================================================
            // Orchestration interne (flag)
            // ============================================================
            // - bornes de préférence harmonisées
            // - plafond de profils par réponse (sécurité)
            if (defined('PHASE_1') && PHASE_1 === true) {
                $limit = min(max((int)$limit, 1), 10);
                $page = 1;
                $offset = 0;
                if ($requestedRadius !== null) {
                    $maxDistanceFilter = min(max($requestedRadius, 0), self::MAX_SEARCH_RADIUS_KM);
                } else {
                    $maxDistanceFilter = self::MAX_SEARCH_RADIUS_KM;
                }
            } else {
                $minRadius = $isPremiumUser ? self::MIN_PREMIUM_RADIUS_KM : self::MIN_FREE_RADIUS_KM;
                if ($requestedRadius !== null) {
                    $maxDistanceFilter = min(max($requestedRadius, $minRadius), self::MAX_SEARCH_RADIUS_KM);
                }
            }

            // Cache avec TTL très court (3 secondes) pour garantir l'instantanéité
            $cacheParams = [
                'page' => $page,
                'limit' => $limit,
                'city' => $cityFilter,
                'max_distance' => $maxDistanceFilter,
            ];
            $cacheKey = CacheKeyBuilder::potentialMatches($pet['id'], $cacheParams);
            
            $result = CacheService::remember($cacheKey, function() use ($pet, $limit, $offset, $cityFilter, $maxDistanceFilter) {
                return $this->matchingService->findPotentialMatches($pet['id'], $limit, $offset, $cityFilter, $maxDistanceFilter, false);
            }, 'potential_matches');

            // Gérer la nouvelle structure avec métadonnées
            $matches = is_array($result) && isset($result['pets']) ? $result['pets'] : $result;
            $metadata = is_array($result) && isset($result['metadata']) ? $result['metadata'] : null;

            // Tracking Phase 1 (silencieux) – sans impacter l'UX
            if (defined('PHASE_1') && PHASE_1 === true) {
                try {
                    require_once __DIR__ . '/../services/AnalyticsService.php';
                    $analytics = new AnalyticsService();
                    $analytics->trackAction($userId, 'profiles_shown');
                    if (is_array($metadata) && !empty($metadata['local_selected'])) {
                        $analytics->trackAction($userId, 'local_profiles_shown');
                    }
                } catch (Exception $e) {
                    // Ignorer silencieusement
                }
            }

            // Fallback nouveau utilisateur : si aucun résultat et compte récent, réessayer avec critères élargis
            if (empty($matches) && $this->isNewUser($userId)) {
                $fallbackMaxDistance = self::MAX_SEARCH_RADIUS_KM;
                $fallbackResult = $this->matchingService->findPotentialMatches(
                    $pet['id'],
                    $limit,
                    $offset,
                    $cityFilter,
                    $fallbackMaxDistance,
                    true,
                    (defined('PHASE_1') && PHASE_1 === true) ? false : true
                );
                $fallbackMatches = is_array($fallbackResult) && isset($fallbackResult['pets']) ? $fallbackResult['pets'] : $fallbackResult;
                if (!empty($fallbackMatches)) {
                    $matches = $fallbackMatches;
                    $metadata = is_array($fallbackResult) && isset($fallbackResult['metadata']) ? $fallbackResult['metadata'] : $metadata;
                }
            }

            // Si aucun résultat (après éventuel fallback), renvoyer un état clair
            if (empty($matches)) {
                $payload = [
                    'success' => true,
                    'data' => [],
                    'empty' => true,
                    // Micro-copy chaleureuse et actionnable (sans mentionner de contrainte distance)
                    'message' => 'Aucun profil à afficher pour le moment. Essayez d\'élargir le rayon ou de rafraîchir.',
                    'metadata' => $metadata
                ];
                // Upsell doux uniquement quand la logique de distance Free peut expliquer l'absence
                // (et jamais lorsque l’orchestration "expérience locale" est active).
                $isLocalExperience = (defined('PHASE_1') && PHASE_1 === true);
                if (!$isPremiumUser && !$isLocalExperience) {
                    $payload['upgrade_hint'] = true;
                    $payload['upgrade_message'] = 'Premium ajoute du confort (swipes illimités, filtres) et de la clarté (voir qui vous a liké).';
                }
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode($payload);
                exit;
            }

            // Renvoyer les matches avec métadonnées
            $response = ['data' => $matches];
            if ($metadata) {
                $response['metadata'] = $metadata;
            }
            // Upsell doux et contextualisé (éviter les messages trop agressifs)
            $isLocalExperience = (defined('PHASE_1') && PHASE_1 === true);
            if (!$isPremiumUser && !$isLocalExperience) {
                $response['upgrade_hint'] = true;
                $response['upgrade_message'] = 'Premium vous fait gagner du temps (qui vous a liké, filtres) et améliore votre visibilité.';
            }
            Response::success($response);
        } catch (PDOException $e) {
            Logger::error('MatchController::getPotentialMatches - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération des matches potentiels', 500);
        } catch (Exception $e) {
            Logger::error('MatchController::getPotentialMatches - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Endpoint prefetch pour deck N+M (instantanéité)
     * Retourne limit + buffer profils pour affichage immédiat après like/pass
     */
    public function getPotentialMatchesPrefetch() {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            require_once __DIR__ . '/../services/HotdeckService.php';

            // Préconditions matching garanties par Middleware::requireMatchingReady
            $activePetId = $GLOBALS['current_active_pet_id'] ?? null;
            if (!$activePetId) {
                Response::error([
                    'message' => 'Aucun animal actif. Activez un profil animal avant de matcher.',
                    'action' => 'select_active_pet',
                    'action_label' => 'Choisir un animal actif',
                    'action_url' => '/pets'
                ], 409);
            }
            $pet = ['id' => (int)$activePetId];

            $limit = isset($_GET['limit']) ? (int)$_GET['limit'] : 20;
            $buffer = isset($_GET['buffer']) ? (int)$_GET['buffer'] : 10;
            $totalNeeded = $limit + $buffer;

            // PHASE 1: pas de hotdeck, max 10 profils par session
            if (defined('PHASE_1') && PHASE_1 === true) {
                $totalNeeded = min(max($totalNeeded, 1), 10);
                $result = $this->matchingService->findPotentialMatches($pet['id'], $totalNeeded, 0, null, self::MAX_SEARCH_RADIUS_KM, true, false);
                $pets = is_array($result) && isset($result['pets']) ? $result['pets'] : (is_array($result) ? $result : []);

                Response::success([
                    'data' => array_slice($pets, 0, $totalNeeded),
                    'source' => 'matching_service_phase_1',
                    'has_more' => count($pets) > $totalNeeded
                ]);
                return;
            }

            // Essayer de récupérer depuis hotdeck cache
            $hotdeck = HotdeckService::getHotdeck($userId);
            
            if ($hotdeck && count($hotdeck) >= $totalNeeded) {
                // 🔥 FIX CRITIQUE : Filtrer les profils récemment swipés du hotdeck
                // Même si le hotdeck existe, il peut contenir des profils swipés récemment
                $recentlySwipedIds = HotdeckService::getRecentlySwipedPets($pet['id'], 10); // Augmenter à 10 pour plus de sécurité
                if (!empty($recentlySwipedIds)) {
                    $hotdeck = array_filter($hotdeck, function($petId) use ($recentlySwipedIds) {
                        return !in_array($petId, $recentlySwipedIds);
                    });
                    $hotdeck = array_values($hotdeck); // Réindexer
                }
                
                // 🔥 FIX CRITIQUE : Filtrer aussi les profils déjà likés/passés
                // Vérifier dans la table likes pour éviter toute réapparition
                if (!empty($hotdeck)) {
                    $placeholders = implode(',', array_fill(0, count($hotdeck), '?'));
                    $alreadyLikedOrPassed = $this->db->fetchAll(
                        "SELECT DISTINCT to_pet_id FROM likes WHERE from_pet_id = ? AND to_pet_id IN ($placeholders)",
                        array_merge([$pet['id']], $hotdeck)
                    );
                    $excludedIds = array_column($alreadyLikedOrPassed, 'to_pet_id');
                    if (!empty($excludedIds)) {
                        $hotdeck = array_filter($hotdeck, function($petId) use ($excludedIds) {
                            return !in_array($petId, $excludedIds);
                        });
                        $hotdeck = array_values($hotdeck); // Réindexer
                    }
                }
                
                // Si après filtrage on n'a plus assez, régénérer
                if (count($hotdeck) < $totalNeeded) {
                    HotdeckService::invalidateHotdeck($userId);
                    $hotdeck = null; // Forcer la régénération
                }
            }
            
            if ($hotdeck && count($hotdeck) >= $totalNeeded) {
                // Récupérer les profils complets depuis les IDs du hotdeck
                $petIds = array_slice($hotdeck, 0, $totalNeeded);
                $placeholders = implode(',', array_fill(0, count($petIds), '?'));
                
                $pets = $this->db->fetchAll(
                    "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                            p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                            p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                            COALESCE(p.is_matching_active, 0) as is_matching_active,
                            u.id as owner_user_id 
                     FROM pets p 
                     JOIN users u ON p.user_id = u.id 
                     WHERE p.id IN ($placeholders) AND p.is_active = 1
                     ORDER BY FIELD(p.id, $placeholders)",
                    array_merge($petIds, $petIds)
                );
                
                // Enrichir avec images et métadonnées
                foreach ($pets as &$petData) {
                    $petData['images'] = $this->db->fetchAll(
                        "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
                        [$petData['id']]
                    );
                    
                    if (!empty($petData['images'])) {
                        $primaryImage = null;
                        foreach ($petData['images'] as $img) {
                            if ($img['is_primary']) {
                                $primaryImage = $img;
                                break;
                            }
                        }
                        $petData['profile_picture_url'] = $primaryImage ? $primaryImage['image_url'] : $petData['images'][0]['image_url'];
                    }
                }
                unset($petData);
                
                Response::success([
                    'data' => $pets,
                    'source' => 'hotdeck',
                    'has_more' => count($hotdeck) > $totalNeeded
                ]);
                return;
            }

            // Pas de hotdeck ou insuffisant, générer et retourner
            // CRITIQUE : Toujours invalider avant de générer pour éviter l'ancien hotdeck
            HotdeckService::invalidateHotdeck($userId);
            $hotdeckIds = HotdeckService::generateHotdeck($userId, $pet['id'], $totalNeeded);
            
            if (empty($hotdeckIds)) {
                // Fallback: utiliser matching service normal
                $result = $this->matchingService->findPotentialMatches($pet['id'], $totalNeeded, 0, null, null, false, false);
                $pets = is_array($result) && isset($result['pets']) ? $result['pets'] : (is_array($result) ? $result : []);
                
                Response::success([
                    'data' => array_slice($pets, 0, $totalNeeded),
                    'source' => 'matching_service',
                    'has_more' => count($pets) > $totalNeeded
                ]);
                return;
            }

            // Récupérer les profils complets
            $placeholders = implode(',', array_fill(0, count($hotdeckIds), '?'));
            $pets = $this->db->fetchAll(
                "SELECT p.id, p.user_id, p.name, p.type, p.gender, p.breed, p.age, p.weight, p.height, 
                        p.color, p.description, p.is_sterilized, p.has_vaccines, p.is_dominant, 
                        p.is_active, p.is_pedigree, p.profile_picture_url, p.created_at, p.updated_at,
                        COALESCE(p.is_matching_active, 0) as is_matching_active,
                        u.id as owner_user_id 
                 FROM pets p 
                 JOIN users u ON p.user_id = u.id 
                 WHERE p.id IN ($placeholders) AND p.is_active = 1
                 ORDER BY FIELD(p.id, $placeholders)",
                array_merge($hotdeckIds, $hotdeckIds)
            );
            
            // Enrichir avec images
            foreach ($pets as &$petData) {
                $petData['images'] = $this->db->fetchAll(
                    "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
                    [$petData['id']]
                );
                
                if (!empty($petData['images'])) {
                    $primaryImage = null;
                    foreach ($petData['images'] as $img) {
                        if ($img['is_primary']) {
                            $primaryImage = $img;
                            break;
                        }
                    }
                    $petData['profile_picture_url'] = $primaryImage ? $primaryImage['image_url'] : $petData['images'][0]['image_url'];
                }
            }
            unset($petData);

            Response::success([
                'data' => array_slice($pets, 0, $totalNeeded),
                'source' => 'hotdeck_generated',
                'has_more' => count($pets) > $totalNeeded
            ]);

        } catch (Exception $e) {
            Logger::error('MatchController::getPotentialMatchesPrefetch - Error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération des profils', 500);
        }
    }

    public function getMatches() {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $page = $_GET['page'] ?? 1;
            $limit = $_GET['limit'] ?? 20;
            $offset = ($page - 1) * $limit;

            // Exclure les matches avec les utilisateurs bloqués
            $blockedUserIds = BlockController::getBlockedUserIds($userId);
            $whereClause = "(m.user1_id = ? OR m.user2_id = ?) AND m.is_active = 1";
            $params = [$userId, $userId];
            
            if (!empty($blockedUserIds)) {
                $blockedUserIds = array_values($blockedUserIds);
                $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                $whereClause .= " AND m.user1_id NOT IN ($placeholders) AND m.user2_id NOT IN ($placeholders)";
                $params = array_merge($params, $blockedUserIds, $blockedUserIds);
            }

            // Cache avec TTL très court (2 secondes) pour garantir l'instantanéité
            $cacheKey = CacheKeyBuilder::matchList($userId, $page, $limit);
            
            $matches = CacheService::remember($cacheKey, function() use ($userId, $blockedUserIds, $whereClause, $params, $limit, $offset) {
                return $this->fetchMatches($userId, $blockedUserIds, $whereClause, $params, $limit, $offset);
            }, 'match_list');
            
            // Cache du total (TTL 2 secondes) pour éviter requête DB supplémentaire
            $totalCacheKey = 'match:total:' . $userId;
            $total = CacheService::remember($totalCacheKey, function() use ($userId) {
                return $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM matches 
                 WHERE (user1_id = ? OR user2_id = ?) AND is_active = 1",
                [$userId, $userId]
            )['total'];
            }, 'match_list', 2);

            Response::paginated($matches, $page, $limit, $total);
        } catch (PDOException $e) {
            Logger::error('MatchController::getMatches - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération des matches', 500);
        } catch (Exception $e) {
            Logger::error('MatchController::getMatches - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }
    
    /**
     * Récupère les matches depuis la DB (méthode séparée pour le cache)
     */
    private function fetchMatches($userId, $blockedUserIds, $whereClause, $params, $limit, $offset) {
            $queryParams = array_values(array_merge($params, [$limit, $offset]));
            $matches = $this->db->fetchAll(
            "SELECT m.id, m.pet1_id, m.pet2_id, m.user1_id, m.user2_id, m.compatibility_score, 
                    COALESCE(m.match_date, m.created_at) as match_date, 
                    m.is_active, m.created_at,
                    p1.name as pet1_name,
                    p2.name as pet2_name,
                    u1.first_name as user1_first_name, u1.last_name as user1_last_name,
                    u2.first_name as user2_first_name, u2.last_name as user2_last_name
             FROM matches m
             JOIN pets p1 ON m.pet1_id = p1.id AND p1.is_active = 1
             JOIN pets p2 ON m.pet2_id = p2.id AND p2.is_active = 1
             JOIN users u1 ON m.user1_id = u1.id
             JOIN users u2 ON m.user2_id = u2.id
             WHERE $whereClause
             ORDER BY COALESCE(m.match_date, m.created_at) DESC
             LIMIT ? OFFSET ?",
            $queryParams
        );
        
        // 🔥 PHASE 2.1 : Optimisation N+1 - Récupérer toutes les images en une seule requête
        $allPetIds = [];
        foreach ($matches as $match) {
            $allPetIds[] = $match['pet1_id'];
            $allPetIds[] = $match['pet2_id'];
        }
        $allPetIds = array_values(array_unique($allPetIds));
        
        $petImages = [];
        if (!empty($allPetIds)) {
            $placeholders = implode(',', array_fill(0, count($allPetIds), '?'));
            $imagesData = $this->db->fetchAll(
                "SELECT pet_id, image_url, is_primary, created_at 
                 FROM pet_images 
                 WHERE pet_id IN ($placeholders) 
                 ORDER BY pet_id, is_primary DESC, created_at ASC",
                $allPetIds
            );
            
            // Grouper par pet_id et prendre la première (is_primary ou la plus ancienne)
            foreach ($imagesData as $img) {
                $petId = $img['pet_id'];
                if (!isset($petImages[$petId])) {
                    $petImages[$petId] = $img['image_url'];
                }
            }
        }
        
        // Ajouter les images pour chaque match
        foreach ($matches as &$match) {
            $match['pet1_picture'] = $petImages[$match['pet1_id']] ?? null;
            $match['pet2_picture'] = $petImages[$match['pet2_id']] ?? null;
            
            // S'assurer que match_date est toujours défini
            if (empty($match['match_date'])) {
                $match['match_date'] = $match['created_at'];
            }
        }
        unset($match); // Important : libérer la référence

        return $matches;
    }

    public function getOne($params) {
        $userId = null;
        $matchId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $matchId = ControllerHelper::validateId($params['id'] ?? null, 'match_id');

            // Cache avec TTL court (1 minute) pour les détails de match
            $cacheKey = CacheKeyBuilder::matchDetails($matchId);
            
            $match = CacheService::remember($cacheKey, function() use ($matchId, $userId) {
                return $this->fetchMatchDetails($matchId, $userId);
            }, 'match_details');
            
            if (!$match) {
                Response::error('Match not found', 404);
            }
            
            Response::success($match);
        } catch (PDOException $e) {
            Logger::error('MatchController::getOne - Database error', [
                'error' => $e->getMessage(),
                'match_id' => $matchId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération du match', 500);
        } catch (Exception $e) {
            Logger::error('MatchController::getOne - Exception', [
                'error' => $e->getMessage(),
                'match_id' => $matchId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }
    
    /**
     * Récupère les détails d'un match depuis la DB (méthode séparée pour le cache)
     */
    private function fetchMatchDetails($matchId, $userId) {
        $match = $this->db->fetchOne(
            "SELECT m.id, m.pet1_id, m.pet2_id, m.user1_id, m.user2_id, m.compatibility_score, 
                    m.match_date, m.is_active, m.created_at,
                    p1.id as pet1_id, p1.name as pet1_name, p1.type as pet1_type, 
                    p1.breed as pet1_breed, p1.age as pet1_age,
                    p1.description as pet1_description, p1.is_sterilized as pet1_is_sterilized,
                    p1.has_vaccines as pet1_has_vaccines, p1.is_dominant as pet1_is_dominant,
                    p2.id as pet2_id, p2.name as pet2_name, p2.type as pet2_type,
                    p2.breed as pet2_breed, p2.age as pet2_age,
                    p2.description as pet2_description, p2.is_sterilized as pet2_is_sterilized,
                    p2.has_vaccines as pet2_has_vaccines, p2.is_dominant as pet2_is_dominant,
                    u1.id as user1_id, u1.first_name as user1_first_name, u1.last_name as user1_last_name,
                    u1.email as user1_email, u1.city as user1_city, u1.profile_picture_url as user1_picture,
                    u2.id as user2_id, u2.first_name as user2_first_name, u2.last_name as user2_last_name,
                    u2.email as user2_email, u2.city as user2_city, u2.profile_picture_url as user2_picture
             FROM matches m
             JOIN pets p1 ON m.pet1_id = p1.id
             JOIN pets p2 ON m.pet2_id = p2.id
             JOIN users u1 ON m.user1_id = u1.id
             JOIN users u2 ON m.user2_id = u2.id
             WHERE m.id = ? AND (m.user1_id = ? OR m.user2_id = ?) AND m.is_active = 1",
            [$matchId, $userId, $userId]
        );

        if (!$match) {
            return null;
        }
        
        // Ajouter les images pour les deux pets
        $pet1Images = $this->db->fetchAll(
            "SELECT id, pet_id, image_url, is_primary, created_at 
             FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC LIMIT 1",
            [$match['pet1_id']]
        );
        $match['pet1_picture'] = !empty($pet1Images) ? $pet1Images[0]['image_url'] : null;
        
        $pet2Images = $this->db->fetchAll(
            "SELECT id, pet_id, image_url, is_primary, created_at 
             FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC LIMIT 1",
            [$match['pet2_id']]
        );
            $match['pet2_picture'] = !empty($pet2Images) ? $pet2Images[0]['image_url'] : null;

        return $match;
    }
}

