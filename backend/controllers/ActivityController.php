<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/BlockController.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../utils/Geo.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../services/AuditService.php';

class ActivityController {
    /**
     * @var Database
     */
    private $db;
    private $permissionChecker;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->permissionChecker = new PermissionChecker();
    }

    public function getAll($params) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
                return;
            }

            $page = $_GET['page'] ?? 1;
            $limit = $_GET['limit'] ?? 20;
            $offset = ($page - 1) * $limit;

            $where = "a.is_active = 1 AND a.status != 'cancelled'";
            $queryParams = [];

            // Position utilisateur (best-effort) pour score de pertinence (signal interne, pas un filtre bloquant)
            $userLocation = null;
            $userLat = null;
            $userLon = null;
            try {
                $userLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                    [$userId]
                );
                if ($userLocation) {
                    $decLat = SecurityService::decrypt($userLocation['latitude'] ?? null);
                    $decLng = SecurityService::decrypt($userLocation['longitude'] ?? null);
                    if ($decLat !== false && is_numeric($decLat)) {
                        $userLat = (float)$decLat;
                    } elseif (isset($userLocation['latitude']) && is_numeric($userLocation['latitude'])) {
                        $userLat = (float)$userLocation['latitude'];
                    }
                    if ($decLng !== false && is_numeric($decLng)) {
                        $userLon = (float)$decLng;
                    } elseif (isset($userLocation['longitude']) && is_numeric($userLocation['longitude'])) {
                        $userLon = (float)$userLocation['longitude'];
                    }
                }
            } catch (Exception $e) {
                $userLocation = null;
                $userLat = null;
                $userLon = null;
            }

            // Exclure les activités des utilisateurs bloqués
            $blockedUserIds = BlockController::getBlockedUserIds($userId);
            if (!empty($blockedUserIds)) {
                $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                $where .= " AND a.user_id NOT IN ($placeholders)";
                $queryParams = array_merge($queryParams, $blockedUserIds);
            }

            // Filtrer par type d'activité
            if (isset($_GET['type'])) {
                $where .= " AND a.activity_type = ?";
                $queryParams[] = $_GET['type'];
            }

            // Filtrer par date (activités futures)
            if (isset($_GET['upcoming']) && $_GET['upcoming'] === 'true') {
                $where .= " AND a.activity_date >= NOW()";
            }

            // Filtrer par utilisateur
            if (isset($_GET['user_id'])) {
                $where .= " AND a.user_id = ?";
                $queryParams[] = $_GET['user_id'];
            }

            // Filtrer par animal
            if (isset($_GET['pet_id'])) {
                $where .= " AND a.pet_id = ?";
                $queryParams[] = $_GET['pet_id'];
            }

            // Filtrer par ville si spécifié
            if (isset($_GET['city']) && !empty(trim($_GET['city']))) {
                $where .= " AND EXISTS (
                    SELECT 1 FROM locations l 
                    WHERE l.user_id = a.user_id 
                    AND LOWER(TRIM(l.city)) LIKE LOWER(?)
                )";
                $queryParams[] = '%' . trim($_GET['city']) . '%';
            }

            // Cache avec TTL très court (2 secondes) pour quasi temps réel
            $cacheParams = [
                'type' => $_GET['type'] ?? null,
                'upcoming' => $_GET['upcoming'] ?? null,
                'user_id' => $_GET['user_id'] ?? null,
                'pet_id' => $_GET['pet_id'] ?? null,
                'city' => $_GET['city'] ?? null
            ];
            $cacheKey = CacheKeyBuilder::activityList($cacheParams, $page, $limit);
            
            $result = CacheService::remember($cacheKey, function() use ($where, $queryParams, $limit, $offset, $userLat, $userLon) {
                try {
                    // Distance = signal de tri (jamais un filtre bloquant).
                    // IMPORTANT: les coordonnées peuvent être chiffrées côté DB; on calcule donc en PHP (best-effort).
                    $db = Database::getInstance();
                    $activities = $db->fetchAll(
                    "SELECT a.*, 
                            u.first_name as owner_first_name, u.last_name as owner_last_name,
                            u.profile_picture_url as owner_picture,
                            p.name as pet_name, p.profile_picture_url as pet_picture,
                            (SELECT COUNT(*) FROM activity_participants ap WHERE ap.activity_id = a.id AND ap.status = 'accepted') as participants_count
                     FROM activities a
                     JOIN users u ON a.user_id = u.id
                     JOIN pets p ON a.pet_id = p.id
                     WHERE $where
                     ORDER BY a.activity_date ASC
                     LIMIT ? OFFSET ?",
                    array_merge($queryParams, [$limit, $offset])
                );

                // Enrichir avec distance_km si on a une position utilisateur et des coords d'activité
                if (!empty($activities) && $userLat !== null && $userLon !== null) {
                    foreach ($activities as &$a) {
                        $a['distance_km'] = null;
                        if (isset($a['location_latitude'], $a['location_longitude']) && is_numeric($a['location_latitude']) && is_numeric($a['location_longitude'])) {
                            $a['distance_km'] = haversineDistanceKm(
                                (float)$userLat,
                                (float)$userLon,
                                (float)$a['location_latitude'],
                                (float)$a['location_longitude']
                            );
                        }
                    }
                    unset($a);
                } elseif (!empty($activities)) {
                    foreach ($activities as &$a) {
                        $a['distance_km'] = null;
                    }
                    unset($a);
                }

                // Trier côté API par pertinence (à venir d'abord, puis plus proches quand dispo)
                if (!empty($activities)) {
                    usort($activities, function($a, $b) {
                        $now = time();
                        $tA = isset($a['activity_date']) ? strtotime($a['activity_date']) : 0;
                        $tB = isset($b['activity_date']) ? strtotime($b['activity_date']) : 0;

                        $isFutureA = $tA >= $now;
                        $isFutureB = $tB >= $now;
                        if ($isFutureA !== $isFutureB) return $isFutureA ? -1 : 1;

                        $deltaA = $tA ? abs($tA - $now) : PHP_INT_MAX;
                        $deltaB = $tB ? abs($tB - $now) : PHP_INT_MAX;
                        if ($deltaA !== $deltaB) return $deltaA <=> $deltaB;

                        $dA = (isset($a['distance_km']) && $a['distance_km'] !== null) ? (float)$a['distance_km'] : null;
                        $dB = (isset($b['distance_km']) && $b['distance_km'] !== null) ? (float)$b['distance_km'] : null;
                        if ($dA === null && $dB !== null) return 1;
                        if ($dA !== null && $dB === null) return -1;
                        if ($dA !== null && $dB !== null && $dA !== $dB) return $dA <=> $dB;

                        return ((int)($a['id'] ?? 0)) <=> ((int)($b['id'] ?? 0));
                    });
                }

                $total = $db->fetchOne(
                    "SELECT COUNT(*) as total FROM activities a WHERE $where",
                    $queryParams
                )['total'];

                // OPTIMISATION : Récupérer tous les participants en une seule requête (évite N+1)
                $allParticipants = [];
                if (!empty($activities)) {
                    $activityIds = array_column($activities, 'id');
                    if (!empty($activityIds)) {
                        try {
                            $placeholders = implode(',', array_fill(0, count($activityIds), '?'));
                            $participantsData = $db->fetchAll(
                                "SELECT ap.*, 
                                        ap.activity_id,
                                        ap.pet_id,
                                        u.first_name, u.last_name, u.profile_picture_url,
                                        p.name as pet_name, p.profile_picture_url as pet_picture
                                 FROM activity_participants ap
                                 JOIN users u ON ap.user_id = u.id
                                 JOIN pets p ON ap.pet_id = p.id
                                 WHERE ap.activity_id IN ($placeholders) AND ap.status = 'accepted'
                                 ORDER BY ap.joined_at ASC",
                                $activityIds
                            );
                            // Grouper les participants par activity_id pour un accès rapide
                            foreach ($participantsData as $participant) {
                                $allParticipants[$participant['activity_id']][] = $participant;
                            }
                        } catch (Exception $e) {
                            Logger::warning("ActivityController::getAll - Error fetching participants", [
                                'error' => $e->getMessage(),
                                'activity_ids' => $activityIds
                            ]);
                            // Continuer sans participants en cas d'erreur
                        }
                    }
                }
                
                // Ajouter les participants pour chaque activité
                foreach ($activities as &$activity) {
                    $activity['participants'] = $allParticipants[$activity['id']] ?? [];
                }

                return ['activities' => $activities, 'total' => $total];
                } catch (Exception $e) {
                    Logger::error("ActivityController::getAll - Error in cache callback", [
                        'error' => $e->getMessage(),
                        'trace' => $e->getTraceAsString(),
                        'file' => $e->getFile(),
                        'line' => $e->getLine()
                    ]);
                    throw $e; // Re-lancer pour que CacheService puisse gérer
                }
            }, 'activity_list');

            // 🔥 FIX : Vérifier que le résultat est valide avant de répondre
            if (!isset($result) || !is_array($result)) {
                Logger::error("ActivityController::getAll - Invalid result from cache", [
                    'result' => $result,
                    'cacheKey' => $cacheKey
                ]);
                Response::error('Une erreur est survenue lors de la récupération des activités', 500);
                return;
            }

            if (!isset($result['activities']) || !isset($result['total'])) {
                Logger::error("ActivityController::getAll - Missing keys in result", [
                    'result_keys' => array_keys($result ?? []),
                    'cacheKey' => $cacheKey
                ]);
                Response::error('Une erreur est survenue lors de la récupération des activités', 500);
                return;
            }

            Response::paginated($result['activities'], $page, $limit, $result['total']);
        } catch (Exception $e) {
            Logger::error("ActivityController::getAll - Exception caught", [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ]);
            Response::error('Une erreur est survenue', 500);
        }
    }

    public function getOne($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $activityId = ControllerHelper::validateId($params['id'] ?? null, 'activity_id');

        // Cache avec TTL très court (3 secondes) pour quasi temps réel
        $cacheKey = CacheKeyBuilder::activityDetails($activityId);

        $activity = CacheService::remember($cacheKey, function() use ($activityId, $userId) {
        $activity = $this->db->fetchOne(
            "SELECT a.*, 
                    u.first_name as owner_first_name, u.last_name as owner_last_name,
                    u.profile_picture_url as owner_picture,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ? AND a.is_active = 1",
            [$activityId]
        );

        if (!$activity) {
                return null;
        }

        // Ajouter les participants
        $activity['participants'] = $this->db->fetchAll(
            "SELECT ap.*, 
                    ap.pet_id,
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ?
             ORDER BY CASE WHEN ap.status = 'accepted' THEN 0 ELSE 1 END, ap.joined_at ASC",
            [$activityId]
        );

        // Ajouter les conversations d'activités pour l'utilisateur actuel
        if ($userId) {
            $isOwner = ($activity['user_id'] == $userId);
            if (!$isOwner) {
                $activityConversation = $this->db->fetchOne(
                    "SELECT id FROM activity_conversations 
                     WHERE activity_id = ? AND creator_user_id = ? AND participant_user_id = ?",
                    [$activityId, $activity['user_id'], $userId]
                );
                if ($activityConversation) {
                    $activity['conversation_id'] = $activityConversation['id'];
                }
            }
            
            if ($isOwner) {
                $activityConversations = $this->db->fetchAll(
                    "SELECT id, participant_user_id FROM activity_conversations 
                     WHERE activity_id = ? AND creator_user_id = ?",
                    [$activityId, $userId]
                );
                $activity['conversations'] = $activityConversations;
            }
        }

            return $activity;
        }, 'activity_details');
        
        if (!$activity) {
            Response::error('Activity not found', 404);
        }

        Response::success($activity);
    }

    /**
     * Détail d'activité public (pour page /a/:id, sans authentification).
     */
    public function getPublic($params) {
        $activityId = ControllerHelper::validateId($params['id'] ?? null, 'activity_id');

        $activity = $this->db->fetchOne(
            "SELECT
                a.id,
                a.user_id,
                a.title,
                a.description,
                a.activity_type,
                a.activity_date,
                a.location_name,
                a.location_address,
                a.location_latitude,
                a.location_longitude,
                a.max_participants,
                a.is_active,
                a.status,
                u.first_name AS owner_first_name,
                u.last_name AS owner_last_name,
                u.profile_picture_url AS owner_picture,
                p.id AS pet_id,
                p.name AS pet_name,
                p.profile_picture_url AS pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ? AND a.is_active = 1
             LIMIT 1",
            [$activityId]
        );

        if (!$activity || (($activity['status'] ?? '') === 'cancelled')) {
            Response::error('Activity not found', 404);
            return;
        }

        $participantsCountRow = $this->db->fetchOne(
            "SELECT COUNT(*) AS participants_count
             FROM activity_participants
             WHERE activity_id = ? AND status = 'accepted'",
            [$activityId]
        );
        $activity['participants_count'] = (int)($participantsCountRow['participants_count'] ?? 0);

        Response::success($activity);
    }

    public function create() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        // Vérification des limites d'abonnement pour la création d'activités
        require_once __DIR__ . '/../services/SubscriptionService.php';
        $subscriptionService = new SubscriptionService();
        
        $activityCheck = $subscriptionService->checkAction($userId, 'create_activity');
        if (!$activityCheck['allowed']) {
            Response::error($activityCheck['error']['message'], 403, [
                'upgrade_message' => $activityCheck['error']['upgrade_message'] ?? null,
                'upgrade_action' => $activityCheck['upgrade_action'] ?? null,
            ]);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }
        
        // Sanitization des données
        $data = Validator::sanitizeInput($data);
        
        $validator = new Validator();

        if (!$validator->validate($data, [
            'pet_id' => 'required|integer',
            'activity_type' => 'required|in:walk,breeding,meetup,other',
            'title' => 'required|max:255',
            'description' => 'max:5000',
            'activity_date' => 'required|datetime',
            'location_latitude' => 'latitude',
            'location_longitude' => 'longitude',
            'location_name' => 'max:255',
            'duration_minutes' => 'integer',
            'max_participants' => 'integer'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }
        
        // Validation des coordonnées GPS si présentes
        if (isset($data['location_latitude'])) {
            $lat = (float)$data['location_latitude'];
            if ($lat < -90 || $lat > 90) {
                Response::error('Latitude must be between -90 and 90', 400);
            }
        }
        if (isset($data['location_longitude'])) {
            $lon = (float)$data['location_longitude'];
            if ($lon < -180 || $lon > 180) {
                Response::error('Longitude must be between -180 and 180', 400);
            }
        }
        
        // Validation de la date (ne doit pas être dans le passé)
        // 🔥 P1 FIX : Utiliser la règle datetime_future du Validator si disponible
        if (isset($data['activity_date'])) {
            // Le Validator avec règle 'datetime' a déjà validé le format
            // Vérifier seulement que la date n'est pas dans le passé
            try {
                $activityDate = new DateTime($data['activity_date']);
                $now = new DateTime();
                if ($activityDate < $now) {
                    Response::error('Activity date cannot be in the past', 400);
                }
            } catch (Exception $e) {
                Logger::warning('ActivityController::create - Invalid date format', [
                    'activity_date' => $data['activity_date'],
                    'user_id' => $userId,
                    'error' => $e->getMessage()
                ]);
                Response::error('Invalid date format. Expected: YYYY-MM-DD HH:MM:SS or YYYY-MM-DD HH:MM', 400);
            }
        }
        
        // Validation de max_participants
        $maxParticipants = isset($data['max_participants']) ? (int)$data['max_participants'] : 2;
        if ($maxParticipants < 1 || $maxParticipants > 100) {
            Response::error('max_participants must be between 1 and 100', 400);
        }

        // Vérifier que l'animal principal appartient à l'utilisateur
        $pet = $this->db->fetchOne("SELECT id, user_id FROM pets WHERE id = ? AND is_active = 1", [$data['pet_id']]);
        if (!$pet || $pet['user_id'] != $userId) {
            Response::error('Pet not found or not owned by user', 403);
        }

        // Récupérer tous les pet_ids à ajouter comme participants
        $petIds = [$data['pet_id']]; // Commencer avec le pet_id principal
        if (isset($data['pet_ids']) && is_array($data['pet_ids']) && count($data['pet_ids']) > 0) {
            // Ajouter les autres pet_ids (en évitant les doublons)
            foreach ($data['pet_ids'] as $petId) {
                $petId = (int)$petId;
                if ($petId > 0 && !in_array($petId, $petIds)) {
                    $petIds[] = $petId;
                }
            }
        }

        // Vérifier que tous les pets appartiennent à l'utilisateur
        // CRITIQUE : Vérifier même s'il n'y a qu'un seul pet pour garantir la cohérence
        if (count($petIds) > 0) {
            $placeholders = implode(',', array_fill(0, count($petIds), '?'));
            $pets = $this->db->fetchAll(
                "SELECT id, user_id FROM pets WHERE id IN ($placeholders) AND is_active = 1",
                $petIds
            );
            
            if (count($pets) !== count($petIds)) {
                Response::error('One or more pets not found', 403);
            }
            
            foreach ($pets as $pet) {
                if ($pet['user_id'] != $userId) {
                    Response::error('One or more pets not owned by user', 403);
                }
            }
        }

        $this->db->query(
            "INSERT INTO activities (user_id, pet_id, activity_type, title, description, 
                                   location_latitude, location_longitude, location_name, 
                                   activity_date, duration_minutes, max_participants) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                $userId,
                (int)$data['pet_id'],
                $data['activity_type'],
                trim($data['title']),
                !empty($data['description']) ? trim($data['description']) : null,
                isset($data['location_latitude']) ? (float)$data['location_latitude'] : null,
                isset($data['location_longitude']) ? (float)$data['location_longitude'] : null,
                !empty($data['location_name']) ? trim($data['location_name']) : null,
                $data['activity_date'],
                isset($data['duration_minutes']) ? (int)$data['duration_minutes'] : null,
                $maxParticipants
            ]
        );

        $activityId = $this->db->lastInsertId();

        try {
            (new AuditService())->log('activity_created', ['activity_id' => (int)$activityId], $userId);
        } catch (Exception $e) {
            // Ne pas faire échouer la création
        }
        
        // Invalider le cache des activités
        CacheService::invalidateActivity($activityId);

        // Ajouter tous les pets sélectionnés comme participants acceptés
        // CRITIQUE : S'assurer que tous les chiens sont bien ajoutés comme participants
        foreach ($petIds as $petId) {
            try {
                $this->db->query(
                    "INSERT INTO activity_participants (activity_id, user_id, pet_id, status) 
                     VALUES (?, ?, ?, 'accepted')",
                    [$activityId, $userId, (int)$petId]
                );
            } catch (Exception $e) {
                // Logger l'erreur mais continuer avec les autres chiens
                Logger::error('ActivityController::create - Error adding participant', [
                    'activity_id' => $activityId,
                    'user_id' => $userId,
                    'pet_id' => $petId,
                    'error' => $e->getMessage()
                ]);
                // Ne pas arrêter l'exécution, continuer avec les autres chiens
            }
        }
        
        // Vérifier que tous les participants ont bien été ajoutés
        $insertedParticipants = $this->db->fetchAll(
            "SELECT pet_id FROM activity_participants WHERE activity_id = ? AND user_id = ? AND status = 'accepted'",
            [$activityId, $userId]
        );
        $insertedPetIds = array_column($insertedParticipants, 'pet_id');
        
        // Vérifier que tous les pet_ids demandés sont bien présents
        $missingPets = array_diff($petIds, $insertedPetIds);
        if (!empty($missingPets)) {
            Logger::warning('ActivityController::create - Some pets were not added as participants', [
                'activity_id' => $activityId,
                'user_id' => $userId,
                'requested_pet_ids' => $petIds,
                'inserted_pet_ids' => $insertedPetIds,
                'missing_pet_ids' => $missingPets
            ]);
        }

        // Récupérer l'activité complète avec les informations du créateur et de l'animal
        $activity = $this->db->fetchOne(
            "SELECT a.*, 
                    u.first_name as owner_first_name, u.last_name as owner_last_name,
                    u.profile_picture_url as owner_picture,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ?", 
            [$activityId]
        );
        
        // Récupérer tous les participants avec leurs informations
        $activity['participants'] = $this->db->fetchAll(
            "SELECT ap.*, 
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ?
             ORDER BY CASE WHEN ap.status = 'accepted' THEN 0 ELSE 1 END, ap.joined_at ASC",
            [$activityId]
        );
        
        // Calculer le nombre de participants acceptés
        $activity['participants_count'] = count(array_filter($activity['participants'], function($p) {
            return $p['status'] === 'accepted';
        }));
        
        // Cache désactivé - pas besoin d'invalidation
        
        // Temps réel: événement pour le créateur
        $realtimeService = RealtimeService::getInstance();
        $payload = [
            'activity_id' => $activityId,
            'activity' => $activity
        ];
        $realtimeService->emit($userId, 'activity_created', $payload);
        
        // 🔥 ANALYTICS 4 : Collecte silencieuse (après succès)
        try {
            require_once __DIR__ . '/../services/AnalyticsService.php';
            $analytics = new AnalyticsService();
            $analytics->trackAction($userId, 'activity_created');
        } catch (Exception $e) {
            // Ignorer silencieusement
        }

        // Incrémenter le compteur mensuel d'activités créées (premium/breeder uniquement ; free utilise le count 7 jours)
        $subscription = $subscriptionService->getActiveSubscription($userId);
        $planType = $subscription['plan_type'] ?? 'free';
        if ($planType === 'premium' || $planType === 'breeder') {
            $subscriptionService->incrementMonthlyCount($userId, 'activities_created');
        } else {
            CacheService::delete("subscription:limits:{$userId}");
        }
        
        Response::success($activity, 'Activité créée', 201);
    }

    public function update($params) {
        $userId = ControllerHelper::requireAuth();

        $activityId = ControllerHelper::validateId($params['id'] ?? null, 'activity_id');
        
        Logger::info('ActivityController::update - Request received', [
            'activity_id' => $activityId,
            'user_id' => $userId
        ]);
        
        // Vérifier que l'utilisateur est le créateur
        if (!$this->permissionChecker->checkActivityOwnership($userId, $activityId)) {
            Logger::warning('ActivityController::update - Unauthorized access attempt', [
                'user_id' => $userId,
                'activity_id' => $activityId
            ]);
            Response::error('Forbidden: You are not the owner of this activity', 403);
        }
        
        // Vérifier le statut utilisateur
        $userStatus = $this->permissionChecker->checkUserStatus($userId);
        if (!$userStatus['allowed']) {
            Logger::warning('ActivityController::update - User status check failed', [
                'user_id' => $userId,
                'activity_id' => $activityId,
                'reason' => $userStatus['reason'] ?? 'unknown'
            ]);
                Response::error($userStatus['reason'], 403);
        }

        $data = json_decode(file_get_contents('php://input'), true);
            
            if (!$data || !is_array($data)) {
                Response::error('Invalid request data', 400);
            }
            
            // Sanitization des données
            $data = Validator::sanitizeInput($data);
            
            // Validation des champs
            $validator = new Validator();
            $validationRules = [];
            
            // Valider les champs présents
            if (isset($data['title'])) {
                $validationRules['title'] = 'required|max:255';
            }
            if (isset($data['description'])) {
                $validationRules['description'] = 'max:5000';
            }
            if (isset($data['activity_date'])) {
                $validationRules['activity_date'] = 'required|datetime';
            }
            if (isset($data['location_latitude'])) {
                $validationRules['location_latitude'] = 'latitude';
            }
            if (isset($data['location_longitude'])) {
                $validationRules['location_longitude'] = 'longitude';
            }
            if (isset($data['location_name'])) {
                $validationRules['location_name'] = 'max:255';
            }
            if (isset($data['duration_minutes'])) {
                $validationRules['duration_minutes'] = 'integer';
            }
            if (isset($data['max_participants'])) {
                $validationRules['max_participants'] = 'integer';
            }
            
            if (!empty($validationRules) && !$validator->validate($data, $validationRules)) {
                Response::error('Validation failed', 400, $validator->getErrors());
            }
            
            // Validation des coordonnées GPS déjà faite par le Validator avec les règles 'latitude' et 'longitude'
            
            // Validation de la date si présente (ne doit pas être dans le passé)
            // 🔥 P1 FIX : Utiliser la règle datetime_future du Validator si disponible
            if (isset($data['activity_date'])) {
                // Le Validator avec règle 'datetime' a déjà validé le format
                // Vérifier seulement que la date n'est pas dans le passé
                try {
                    $activityDate = new DateTime($data['activity_date']);
                    $now = new DateTime();
                    if ($activityDate < $now) {
                        Response::error('Activity date cannot be in the past', 400);
                    }
                } catch (Exception $e) {
                    Logger::warning('ActivityController::update - Invalid date format', [
                        'activity_date' => $data['activity_date'],
                        'user_id' => $userId,
                        'error' => $e->getMessage()
                    ]);
                    Response::error('Invalid date format. Expected: YYYY-MM-DD HH:MM:SS or YYYY-MM-DD HH:MM', 400);
                }
            }
            
            // Validation de max_participants si présent
            if (isset($data['max_participants'])) {
                $maxParticipants = (int)$data['max_participants'];
                if ($maxParticipants < 1 || $maxParticipants > 100) {
                    Response::error('max_participants must be between 1 and 100', 400);
                }
            }
            
            $allowedFields = ['title', 'description', 'location_latitude', 'location_longitude', 
                             'location_name', 'activity_date', 'duration_minutes', 'max_participants'];
            $updateFields = [];
            $updateValues = [];

            foreach ($allowedFields as $field) {
                if (isset($data[$field])) {
                    // Formater les valeurs selon leur type
                    $value = $data[$field];
                    
                    // Traitement spécial selon le type de champ
                    if ($field === 'title' || $field === 'location_name') {
                        $value = trim($value);
                        if ($value === '') {
                            continue; // Ne pas mettre à jour avec une chaîne vide
                        }
                    } elseif ($field === 'description') {
                        $value = !empty($value) ? trim($value) : null;
                    } elseif ($field === 'location_latitude' || $field === 'location_longitude') {
                        $value = $value !== null && $value !== '' ? (float)$value : null;
                    } elseif ($field === 'duration_minutes') {
                        $value = $value !== null && $value !== '' ? (int)$value : null;
                    } elseif ($field === 'max_participants') {
                        $value = (int)$value;
                    }
                    
                    $updateFields[] = "$field = ?";
                    $updateValues[] = $value;
                }
            }

            if (empty($updateFields)) {
                Response::error('No fields to update', 400);
            }

            $updateValues[] = $activityId;
            $sql = "UPDATE activities SET " . implode(', ', $updateFields) . " WHERE id = ?";
            $this->db->query($sql, $updateValues);
            
            // Invalider le cache de l'activité
            CacheService::invalidateActivity($activityId);

            // Récupérer l'activité complète avec les informations du créateur et de l'animal
            $activity = $this->db->fetchOne(
                "SELECT a.*, 
                        u.first_name as owner_first_name, u.last_name as owner_last_name,
                        u.profile_picture_url as owner_picture,
                        p.name as pet_name, p.profile_picture_url as pet_picture
                 FROM activities a
                 JOIN users u ON a.user_id = u.id
                 JOIN pets p ON a.pet_id = p.id
                 WHERE a.id = ?", 
                [$activityId]
            );
            
            if (!$activity) {
                Response::error('Activity not found', 404);
            }
            
            // Récupérer tous les participants avec leurs informations
            $activity['participants'] = $this->db->fetchAll(
                "SELECT ap.*, 
                        u.first_name, u.last_name, u.profile_picture_url,
                        p.name as pet_name, p.profile_picture_url as pet_picture
                 FROM activity_participants ap
                 JOIN users u ON ap.user_id = u.id
                 JOIN pets p ON ap.pet_id = p.id
                 WHERE ap.activity_id = ?
                 ORDER BY CASE WHEN ap.status = 'accepted' THEN 0 ELSE 1 END, ap.joined_at ASC",
                [$activityId]
            );
            
            // Calculer le nombre de participants acceptés
            $activity['participants_count'] = count(array_filter($activity['participants'], function($p) {
                return $p['status'] === 'accepted';
            }));
            
            // Récupérer tous les participants pour leur envoyer l'événement
            $participants = $this->db->fetchAll(
                "SELECT DISTINCT user_id FROM activity_participants WHERE activity_id = ?",
                [$activityId]
            );
            $participantIds = array_column($participants, 'user_id');
            $participantIds[] = $userId; // Ajouter le créateur
            
            // Cache désactivé - pas besoin d'invalidation
            
            // Temps réel: événement ciblé sur les participants
            $realtimeService = RealtimeService::getInstance();
            $payload = [
                'activity_id' => $activityId,
                'activity' => $activity
            ];
            $realtimeService->emitToUsers(array_unique($participantIds), 'activity_updated', $payload);
            
        Response::success($activity, 'Activité mise à jour');
    }

    public function delete($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $activityId = $params['id'];
        
        // Vérifier que l'utilisateur est le créateur
        $activity = $this->db->fetchOne("SELECT user_id FROM activities WHERE id = ?", [$activityId]);
        if (!$activity || $activity['user_id'] != $userId) {
            Response::error('Forbidden', 403);
        }

        $this->db->query("UPDATE activities SET is_active = 0 WHERE id = ?", [$activityId]);
        
        // Invalider le cache de l'activité
        CacheService::invalidateActivity($activityId);
        
        // Récupérer tous les participants pour leur envoyer l'événement
        $participants = $this->db->fetchAll(
            "SELECT DISTINCT user_id FROM activity_participants WHERE activity_id = ?",
            [$activityId]
        );
        $participantIds = array_column($participants, 'user_id');
        $participantIds[] = $userId; // Ajouter le créateur
        
        // Cache désactivé - pas besoin d'invalidation
        
        // Temps réel: événement ciblé sur les participants
        $realtimeService = RealtimeService::getInstance();
        $payload = [
            'activity_id' => $activityId
        ];
        $realtimeService->emitToUsers(array_unique($participantIds), 'activity_deleted', $payload);
        
        Response::success(null, 'Activité supprimée');
    }

    /**
     * Annuler une activité (soft cancel)
     * Le créateur peut annuler une activité planifiée
     * Les participants sont notifiés automatiquement
     */
    public function cancel($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $activityId = $params['id'];
        
        // Vérifier que l'activité existe et que l'utilisateur est le créateur
        $activity = $this->db->fetchOne(
            "SELECT user_id, status, activity_date FROM activities WHERE id = ? AND is_active = 1",
            [$activityId]
        );
        
        if (!$activity) {
            Response::error('Activity not found', 404);
        }
        
        if ($activity['user_id'] != $userId) {
            Response::error('Forbidden: You are not the owner of this activity', 403);
        }
        
        // Vérifier que l'activité n'est pas déjà annulée
        if ($activity['status'] === 'cancelled') {
            Response::error('Activity already cancelled', 400);
        }
        
        // Vérifier que l'activité n'est pas terminée
        if ($activity['status'] === 'completed') {
            Response::error('Cannot cancel completed activity', 400);
        }
        
        // Vérifier que l'activité n'est pas passée
        $activityDate = new DateTime($activity['activity_date']);
        $now = new DateTime();
        if ($activityDate < $now) {
            Response::error('Cannot cancel past activity', 400);
        }
        
        // Annuler l'activité (soft cancel - on garde l'historique)
        $this->db->query(
            "UPDATE activities SET status = 'cancelled' WHERE id = ?",
            [$activityId]
        );
        
        // Invalider le cache
        CacheService::invalidateActivity($activityId);
        
        // Récupérer tous les participants pour les notifier
        $participants = $this->db->fetchAll(
            "SELECT DISTINCT user_id FROM activity_participants 
             WHERE activity_id = ? AND status = 'accepted'",
            [$activityId]
        );
        $participantIds = array_column($participants, 'user_id');
        $participantIds[] = $userId; // Ajouter le créateur

        // Récupérer l'activité complète pour l'événement
        $activityData = $this->db->fetchOne(
            "SELECT a.*, 
                    u.first_name as owner_first_name, u.last_name as owner_last_name,
                    u.profile_picture_url as owner_picture,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ?",
            [$activityId]
        );
        
        // Temps réel: événement ciblé sur les participants
        $realtimeService = RealtimeService::getInstance();
        $payload = [
            'activity_id' => $activityId,
            'activity' => $activityData
        ];
        $realtimeService->emitToUsers(array_unique($participantIds), 'activity_cancelled', $payload);
        
        // Créer des notifications pour tous les participants (sauf le créateur)
        // if (!empty($participantIds)) {
        //     require_once __DIR__ . '/../services/NotificationService.php';
        //     $notificationService = new NotificationService();
            
        //     foreach ($participantIds as $participantId) {
        //         if ($participantId != $userId) {
        //             try {
        //                 $notificationService->create([
        //                     'user_id' => $participantId,
        //                     'type' => 'activity_cancelled',
        //                     'title' => 'Activité annulée',
        //                     'message' => "L'activité \"" . ($activityData['title'] ?? 'Sans titre') . "\" a été annulée par l'organisateur.",
        //                     'data' => json_encode([
        //                         'activity_id' => $activityId,
        //                         'activity_title' => $activityData['title'] ?? 'Sans titre'
        //                     ])
        //                 ]);
        //             } catch (Exception $e) {
        //                 // Logger l'erreur mais continuer
        //                 Logger::warning('ActivityController::cancel - Failed to create notification', [
        //                     'participant_id' => $participantId,
        //                     'error' => $e->getMessage()
        //                 ]);
        //             }
        //         }
        //     }
        // }
        
        Response::success($activityData, 'Activité annulée avec succès');
    }

    // HOTFIX 2025-12-11: Support multi-dogs participation avec limite max 2 pets par user
    public function join($params) {
        $userId = ControllerHelper::requireAuth();

        $activityId = ControllerHelper::validateId($params['id'] ?? null, 'activity_id');
        $data = json_decode(file_get_contents('php://input'), true);

        // HOTFIX: Accepter pet_id (unique) ou pet_ids (array) pour compatibilité
        $petIds = [];
        if (isset($data['pet_ids']) && is_array($data['pet_ids']) && count($data['pet_ids']) > 0) {
            $petIds = array_map('intval', $data['pet_ids']);
        } elseif (isset($data['pet_id'])) {
            $petIds = [intval($data['pet_id'])];
        } else {
            Response::error('pet_id or pet_ids is required', 400);
        }

        // HOTFIX: Limiter à max 2 pets par user
        if (count($petIds) > 2) {
            Response::error('Maximum 2 pets per user allowed', 400);
        }

        // HOTFIX: Vérifier que tous les animaux appartiennent à l'utilisateur
        $placeholders = implode(',', array_fill(0, count($petIds), '?'));
        $pets = $this->db->fetchAll(
            "SELECT id, user_id FROM pets WHERE id IN ($placeholders) AND is_active = 1",
            $petIds
        );
        
        if (count($pets) !== count($petIds)) {
            Response::error('One or more pets not found', 403);
        }
        
        foreach ($pets as $pet) {
            if ($pet['user_id'] != $userId) {
                Response::error('One or more pets not owned by user', 403);
            }
        }

        // Vérifier que l'activité existe et n'est pas pleine
        $activity = $this->db->fetchOne(
            "SELECT max_participants, activity_date FROM activities WHERE id = ? AND is_active = 1",
            [$activityId]
        );
        if (!$activity) {
            Response::error('Activity not found', 404);
        }

        // Vérifier que l'activité n'est pas passée
        if (new DateTime($activity['activity_date']) < new DateTime()) {
            Response::error('Cannot join past activity', 400);
        }

        // HOTFIX: Vérifier le nombre de participants (inclure les nouveaux pets)
        $participantsCount = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM activity_participants 
             WHERE activity_id = ? AND status = 'accepted'",
            [$activityId]
        )['count'];

        // HOTFIX: Vérifier les participations existantes pour chaque pet
        $placeholdersForCheck = implode(',', array_fill(0, count($petIds), '?'));
        $existingParticipations = $this->db->fetchAll(
            "SELECT pet_id, status FROM activity_participants 
             WHERE activity_id = ? AND user_id = ? AND pet_id IN ($placeholdersForCheck)",
            array_merge([$activityId, $userId], $petIds)
        );
        
        $existingPetIds = array_column($existingParticipations, 'pet_id');
        $newPetIds = array_diff($petIds, $existingPetIds);
        
        // HOTFIX: Vérifier qu'il reste assez de places pour tous les nouveaux pets
        if ($participantsCount + count($newPetIds) > $activity['max_participants']) {
            Response::error('Not enough spots available for all selected pets', 400);
        }

        // 🔥 PROTECTION RACE CONDITION : Utiliser une transaction avec verrou
        $db = $this->db->getConnection();
        $db->beginTransaction();
        
        try {
            // Re-vérifier le nombre de participants avec un verrou (FOR UPDATE)
            $activityLocked = $this->db->fetchOne(
                "SELECT max_participants, activity_date FROM activities WHERE id = ? AND is_active = 1 FOR UPDATE",
                [$activityId]
            );
            
            if (!$activityLocked) {
                $db->rollBack();
                Response::error('Activity not found', 404);
            }
            
            // Re-vérifier le nombre de participants avec le verrou
            $participantsCountLocked = $this->db->fetchOne(
                "SELECT COUNT(*) as count FROM activity_participants 
                 WHERE activity_id = ? AND status = 'accepted'",
                [$activityId]
            )['count'];
            
            // Re-vérifier qu'il reste assez de places
            if ($participantsCountLocked + count($newPetIds) > $activityLocked['max_participants']) {
                $db->rollBack();
                Response::error('Not enough spots available for all selected pets', 400);
            }

        // HOTFIX: Traiter chaque pet (nouveau ou existant)
        foreach ($petIds as $petId) {
            $existing = null;
            foreach ($existingParticipations as $ep) {
                if ($ep['pet_id'] == $petId) {
                    $existing = $ep;
                    break;
                }
            }
            
            if ($existing) {
                if ($existing['status'] === 'accepted') {
                    // Déjà participant, ignorer silencieusement (idempotent)
                    continue;
                }
                // Mettre à jour le statut
                $this->db->query(
                    "UPDATE activity_participants SET status = 'accepted' 
                     WHERE activity_id = ? AND user_id = ? AND pet_id = ?",
                    [$activityId, $userId, $petId]
                );
            } else {
                // Créer une nouvelle participation
                $this->db->query(
                    "INSERT INTO activity_participants (activity_id, user_id, pet_id, status) 
                     VALUES (?, ?, ?, 'accepted')",
                    [$activityId, $userId, $petId]
                );
            }
        }
        
        // Valider la transaction
        $db->commit();
        
        } catch (Exception $e) {
            $db->rollBack();
            Logger::error('ActivityController::join - Transaction failed', [
                'activity_id' => $activityId,
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            Response::error('Erreur lors de la participation à l\'activité', 500);
        }
        
        // Récupérer le créateur de l'activité
        $activityCreator = $this->db->fetchOne(
            "SELECT user_id FROM activities WHERE id = ?",
            [$activityId]
        );
        
        // Créer automatiquement une conversation d'activité si elle n'existe pas
        // Le créateur peut maintenant envoyer des messages au participant
        $conversationId = null;
        if ($activityCreator && $activityCreator['user_id'] != $userId) {
            $existingConversation = $this->db->fetchOne(
                "SELECT id FROM activity_conversations 
                 WHERE activity_id = ? AND creator_user_id = ? AND participant_user_id = ?",
                [$activityId, $activityCreator['user_id'], $userId]
            );
            
            if (!$existingConversation) {
                $this->db->query(
                    "INSERT INTO activity_conversations (activity_id, creator_user_id, participant_user_id) 
                     VALUES (?, ?, ?)",
                    [$activityId, $activityCreator['user_id'], $userId]
                );
                $conversationId = $this->db->lastInsertId();
            } else {
                $conversationId = $existingConversation['id'];
            }
        }

        // Récupérer les informations du participant pour l'événement
        $participantInfo = $this->db->fetchOne(
            "SELECT ap.*, 
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ? AND ap.user_id = ? AND ap.pet_id = ?",
            [$activityId, $userId, $data['pet_id']]
        );
        
        // Récupérer tous les participants pour leur envoyer l'événement
        $allParticipants = $this->db->fetchAll(
            "SELECT DISTINCT user_id FROM activity_participants WHERE activity_id = ? AND status = 'accepted'",
            [$activityId]
        );
        $participantIds = array_column($allParticipants, 'user_id');
        if ($activityCreator && $activityCreator['user_id']) {
            $participantIds[] = $activityCreator['user_id'];
        }
        
        // Cache désactivé - pas besoin d'invalidation
        
        // Émettre un événement en temps réel pour tous les participants
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emitToUsers(array_unique($participantIds), 'activity_joined', [
            'activity_id' => $activityId,
            'user_id' => $userId,
            'pet_id' => $data['pet_id'],
            'conversation_id' => $conversationId,
            'participant' => $participantInfo
        ]);

        // Récupérer l'activité complète avec tous les participants pour le retour
        $activity = $this->db->fetchOne(
            "SELECT a.*, 
                    u.first_name as owner_first_name, u.last_name as owner_last_name,
                    u.profile_picture_url as owner_picture,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ?", 
            [$activityId]
        );
        
        // Récupérer tous les participants avec leurs informations
        $activity['participants'] = $this->db->fetchAll(
            "SELECT ap.*, 
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ?
             ORDER BY CASE WHEN ap.status = 'accepted' THEN 0 ELSE 1 END, ap.joined_at ASC",
            [$activityId]
        );
        
        // Calculer le nombre de participants acceptés
        $activity['participants_count'] = count(array_filter($activity['participants'], function($p) {
            return $p['status'] === 'accepted';
        }));
        
        // Ajouter le flag isParticipating pour le frontend
        $activity['isParticipating'] = true;
        $activity['conversation_id'] = $conversationId;
        
        // Retourner l'activité complète avec tous les participants
        // 🔥 ANALYTICS 4 : Collecte silencieuse (après succès)
        try {
            require_once __DIR__ . '/../services/AnalyticsService.php';
            $analytics = new AnalyticsService();
            $analytics->trackAction($userId, 'activity_joined');
        } catch (Exception $e) {
            // Ignorer silencieusement
        }

        try {
            (new AuditService())->log('activity_joined', ['activity_id' => (int)$activityId], $userId);
        } catch (Exception $e) {
            // Ne pas faire échouer
        }

        Response::success($activity, 'Participation enregistrée');
    }

    public function leave($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $activityId = $params['id'];
        $data = json_decode(file_get_contents('php://input'), true);

        if (!isset($data['pet_id'])) {
            Response::error('pet_id is required', 400);
        }

        // Vérifier que l'animal appartient à l'utilisateur
        $pet = $this->db->fetchOne("SELECT user_id FROM pets WHERE id = ?", [$data['pet_id']]);
        if (!$pet || $pet['user_id'] != $userId) {
            Response::error('Pet not found or not owned by user', 403);
        }

        // Vérifier que l'activité existe
        $activity = $this->db->fetchOne(
            "SELECT user_id, activity_date FROM activities WHERE id = ? AND is_active = 1",
            [$activityId]
        );
        if (!$activity) {
            Response::error('Activity not found', 404);
        }

        // Ne pas permettre au créateur de quitter
        if ($activity['user_id'] == $userId) {
            Response::error('Creator cannot leave activity', 400);
        }

        // Vérifier que l'utilisateur participe
        $participant = $this->db->fetchOne(
            "SELECT id, activity_id, user_id, pet_id, status, joined_at 
             FROM activity_participants 
             WHERE activity_id = ? AND user_id = ? AND pet_id = ?",
            [$activityId, $userId, $data['pet_id']]
        );

        if (!$participant) {
            Response::error('Not participating', 404);
        }

        // Vérifier que le statut est 'accepted' (on ne peut annuler que si on participe)
        if ($participant['status'] !== 'accepted') {
            Response::error('Participation already cancelled', 400);
        }

        // Mettre à jour le statut à 'cancelled'
        $this->db->query(
            "UPDATE activity_participants SET status = 'cancelled' 
             WHERE activity_id = ? AND user_id = ? AND pet_id = ?",
            [$activityId, $userId, $data['pet_id']]
        );
        
        // Récupérer le créateur de l'activité
        $activityCreator = $this->db->fetchOne(
            "SELECT user_id FROM activities WHERE id = ?",
            [$activityId]
        );
        
        // Supprimer automatiquement la conversation d'activité associée
        $conversationId = null;
        if ($activityCreator && $activityCreator['user_id'] != $userId) {
            // Supprimer la conversation d'activité (si elle existe)
            // On supprime la conversation où l'utilisateur qui quitte est participant
            $conversation = $this->db->fetchOne(
                "SELECT id FROM activity_conversations 
                 WHERE activity_id = ? AND participant_user_id = ?",
                [$activityId, $userId]
            );

            if ($conversation) {
                $conversationId = $conversation['id'];
                
                // Supprimer d'abord tous les messages de la conversation
                $this->db->query(
                    "DELETE FROM activity_messages WHERE activity_conversation_id = ?",
                    [$conversation['id']]
                );

                // Puis supprimer la conversation elle-même
                $this->db->query(
                    "DELETE FROM activity_conversations WHERE id = ?",
                    [$conversation['id']]
                );

                Logger::info('Activity conversation deleted on leave', [
                    'activity_id' => $activityId,
                    'user_id' => $userId,
                    'conversation_id' => $conversation['id']
                ]);
            }
        }

        // Récupérer les informations du participant qui quitte pour l'événement
        $participantInfo = $this->db->fetchOne(
            "SELECT ap.*, 
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ? AND ap.user_id = ? AND ap.pet_id = ?",
            [$activityId, $userId, $data['pet_id']]
        );
        
        // Récupérer tous les participants pour leur envoyer l'événement
        $allParticipants = $this->db->fetchAll(
            "SELECT DISTINCT user_id FROM activity_participants WHERE activity_id = ? AND status = 'accepted'",
            [$activityId]
        );
        $participantIds = array_column($allParticipants, 'user_id');
        if ($activityCreator && $activityCreator['user_id']) {
            $participantIds[] = $activityCreator['user_id'];
        }
        
        // Cache désactivé - pas besoin d'invalidation
        
        // Émettre un événement en temps réel pour tous les participants
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emitToUsers(array_unique($participantIds), 'activity_left', [
            'activity_id' => $activityId,
            'user_id' => $userId,
            'pet_id' => $data['pet_id'],
            'conversation_id' => $conversationId,
            'participant' => $participantInfo
        ]);

        // Récupérer l'activité complète avec tous les participants pour le retour
        $activity = $this->db->fetchOne(
            "SELECT a.*, 
                    u.first_name as owner_first_name, u.last_name as owner_last_name,
                    u.profile_picture_url as owner_picture,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activities a
             JOIN users u ON a.user_id = u.id
             JOIN pets p ON a.pet_id = p.id
             WHERE a.id = ?", 
            [$activityId]
        );
        
        // Récupérer tous les participants avec leurs informations
        $activity['participants'] = $this->db->fetchAll(
            "SELECT ap.*, 
                    u.first_name, u.last_name, u.profile_picture_url,
                    p.name as pet_name, p.profile_picture_url as pet_picture
             FROM activity_participants ap
             JOIN users u ON ap.user_id = u.id
             JOIN pets p ON ap.pet_id = p.id
             WHERE ap.activity_id = ?
             ORDER BY CASE WHEN ap.status = 'accepted' THEN 0 ELSE 1 END, ap.joined_at ASC",
            [$activityId]
        );
        
        // Calculer le nombre de participants acceptés
        $activity['participants_count'] = count(array_filter($activity['participants'], function($p) {
            return $p['status'] === 'accepted';
        }));
        
        // Ajouter le flag isParticipating pour le frontend
        $activity['isParticipating'] = false;
        $activity['conversation_id'] = $conversationId;
        
        // Retourner l'activité complète avec tous les participants
        Response::success($activity, 'Participation annulée');
    }
}

