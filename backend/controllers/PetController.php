<?php

class PetController {
    private $db;
    private $permissionChecker;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->permissionChecker = new PermissionChecker();
    }

    public function getAll($params = []) {
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            $page = $_GET['page'] ?? 1;
            $limit = $_GET['limit'] ?? 20;
            $offset = ($page - 1) * $limit;

            $where = "is_active = 1";
            $queryParams = [];

            // Si user_id est fourni dans les paramètres GET, filtrer par cet utilisateur
            // Sinon, si aucun user_id n'est fourni, retourner tous les animaux actifs
            if (isset($_GET['user_id']) && $_GET['user_id'] !== null && $_GET['user_id'] !== '') {
                $where .= " AND user_id = ?";
                $queryParams[] = (int)$_GET['user_id'];
            }

            if (isset($_GET['type'])) {
                $where .= " AND type = ?";
                $queryParams[] = $_GET['type'];
            }

            // Exclure les pets des utilisateurs bloqués
            if ($userId) {
                $blockedUserIds = BlockController::getBlockedUserIds($userId);
                if (!empty($blockedUserIds)) {
                    $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                    $where .= " AND user_id NOT IN ($placeholders)";
                    $queryParams = array_merge($queryParams, $blockedUserIds);
                }
            }

            // Optimisation : sélectionner uniquement les colonnes nécessaires au lieu de SELECT *
            // Gestion des colonnes optionnelles (is_matching_active peut ne pas exister)
            $sqlWithMatching = "SELECT id, user_id, name, type, gender, breed, age, weight, height, color, description, 
                            is_sterilized, has_vaccines, is_dominant, is_active, is_pedigree, 
                            profile_picture_url, created_at, updated_at, 
                            COALESCE(is_matching_active, 0) as is_matching_active 
                     FROM pets WHERE $where ORDER BY created_at DESC LIMIT ? OFFSET ?";
            $sqlWithoutMatching = "SELECT id, user_id, name, type, gender, breed, age, weight, height, color, description, 
                            is_sterilized, has_vaccines, is_dominant, is_active, is_pedigree, 
                            profile_picture_url, created_at, updated_at 
                     FROM pets WHERE $where ORDER BY created_at DESC LIMIT ? OFFSET ?";
            
            $pets = $this->db->fetchAllSafe(
                $sqlWithMatching,
                $sqlWithoutMatching,
                array_merge($queryParams, [$limit, $offset]),
                'pets',
                'is_matching_active'
            );
            
            // Ajouter is_matching_active avec valeur par défaut si la colonne n'existe pas
            foreach ($pets as &$pet) {
                if (!isset($pet['is_matching_active'])) {
                    $pet['is_matching_active'] = false;
                }
            }
            unset($pet);

            $totalResult = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM pets WHERE $where",
                $queryParams
            );
            
            if (!$totalResult || !isset($totalResult['total'])) {
                Logger::error("PetController::getAll - Failed to get total count", [
                    'where' => $where,
                    'params' => $queryParams
                ]);
                $total = 0;
            } else {
                $total = (int)$totalResult['total'];
            }

            // OPTIMISATION : Récupérer toutes les images et préférences en une seule requête (évite N+1)
            $allImages = [];
            $allPreferences = [];
            if (!empty($pets)) {
                $petIds = array_column($pets, 'id');
                if (!empty($petIds)) {
                    try {
                        $placeholders = implode(',', array_fill(0, count($petIds), '?'));
                        
                        // Récupérer toutes les images en une requête
                        try {
                            $imagesData = $this->db->fetchAll(
                                "SELECT id, pet_id, image_url, is_primary, created_at 
                                 FROM pet_images 
                                 WHERE pet_id IN ($placeholders) 
                                 ORDER BY is_primary DESC, created_at ASC",
                                $petIds
                            );
                            // Grouper les images par pet_id pour un accès rapide
                            foreach ($imagesData as $img) {
                                $allImages[$img['pet_id']][] = [
                                    'id' => $img['id'],
                                    'pet_id' => $img['pet_id'],
                                    'image_url' => $img['image_url'],
                                    'is_primary' => (bool)$img['is_primary'],
                                    'created_at' => $img['created_at']
                                ];
                            }
                        } catch (Exception $e) {
                            Logger::warning("PetController::getAll - Error fetching images", [
                                'error' => $e->getMessage(),
                                'pet_ids' => $petIds
                            ]);
                            // Continuer sans images en cas d'erreur
                        }
                        
                        // Récupérer toutes les préférences en une requête
                        try {
                            $sqlPrefsWithActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                                        preferred_gender, preferred_breeds, preferred_activities, created_at 
                                 FROM pet_preferences WHERE pet_id IN ($placeholders)";
                            $sqlPrefsWithoutActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                                        preferred_gender, preferred_breeds, created_at 
                                 FROM pet_preferences WHERE pet_id IN ($placeholders)";
                            
                            $preferencesData = $this->db->fetchAllSafe(
                                $sqlPrefsWithActivities,
                                $sqlPrefsWithoutActivities,
                                $petIds,
                                'pet_preferences',
                                'preferred_activities'
                            );
                            // Grouper les préférences par pet_id pour un accès rapide
                            foreach ($preferencesData as $pref) {
                                $allPreferences[$pref['pet_id']] = $pref;
                            }
                        } catch (Exception $e) {
                            Logger::warning("PetController::getAll - Error fetching preferences", [
                                'error' => $e->getMessage(),
                                'pet_ids' => $petIds
                            ]);
                            // Continuer sans préférences en cas d'erreur
                        }
                    } catch (Exception $e) {
                        Logger::error("PetController::getAll - Error in optimization block", [
                            'error' => $e->getMessage(),
                            'trace' => $e->getTraceAsString()
                        ]);
                        // Continuer sans optimisations en cas d'erreur critique
                    }
                }
            }
            
            // Ajouter les images et préférences pour chaque animal
            foreach ($pets as &$pet) {
                // Convertir les booléens MySQL (0/1) en booléens PHP
                $pet['is_sterilized'] = (bool)$pet['is_sterilized'];
                $pet['has_vaccines'] = (bool)$pet['has_vaccines'];
                $pet['is_dominant'] = (bool)$pet['is_dominant'];
                $pet['is_active'] = (bool)$pet['is_active'];
                $pet['is_matching_active'] = isset($pet['is_matching_active']) ? (bool)$pet['is_matching_active'] : false;
                
                // OPTIMISATION : Utiliser les images déjà chargées (évite N+1)
                $pet['images'] = $allImages[$pet['id']] ?? [];
                
                // Définir profile_picture_url depuis l'image principale ou la première image
                if (!empty($pet['images'])) {
                    $primaryImage = null;
                    foreach ($pet['images'] as $img) {
                        if ($img['is_primary']) {
                            $primaryImage = $img;
                            break;
                        }
                    }
                    if (!$primaryImage) {
                        $primaryImage = $pet['images'][0];
                    }
                    $pet['profile_picture_url'] = $primaryImage['image_url'];
                } else {
                    $pet['profile_picture_url'] = null;
                }
                
                // OPTIMISATION : Utiliser les préférences déjà chargées (évite N+1)
                $pet['preferences'] = $allPreferences[$pet['id']] ?? null;
                
                // Ajouter preferred_activities avec valeur par défaut si la colonne n'existe pas
                if ($pet['preferences'] && !isset($pet['preferences']['preferred_activities'])) {
                    $pet['preferences']['preferred_activities'] = [];
                }
                
                // Décoder les champs JSON de préférences si ce sont des chaînes
                if ($pet['preferences']) {
                    if (isset($pet['preferences']['preferred_breeds']) && is_string($pet['preferences']['preferred_breeds'])) {
                        $pet['preferences']['preferred_breeds'] = json_decode($pet['preferences']['preferred_breeds'], true) ?: [];
                    }
                    if (isset($pet['preferences']['preferred_activities']) && is_string($pet['preferences']['preferred_activities'])) {
                        $pet['preferences']['preferred_activities'] = json_decode($pet['preferences']['preferred_activities'], true) ?: [];
                    }
                }
            }

            Response::paginated($pets, $page, $limit, $total);
        } catch (Exception $e) {
            Logger::error("PetController::getAll - Exception", [
                'message' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'user_id' => $userId ?? null,
                'get_params' => $_GET
            ]);
            Response::error('Une erreur est survenue lors de la récupération des animaux', 500);
        }
    }

    public function getOne($params = []) {
        $petId = $params['id'] ?? null;
        
        if (!$petId) {
            Response::error('Pet ID is required', 400);
        }
        
        $userId = $GLOBALS['current_user_id'] ?? null;

        $pet = $this->db->fetchOne(
            "SELECT p.*, 
                    u.first_name AS owner_first_name,
                    u.last_name AS owner_last_name,
                    u.city AS owner_city,
                    u.profile_picture_url AS owner_profile_picture_url
             FROM pets p
             JOIN users u ON p.user_id = u.id
             WHERE p.id = ? AND p.is_active = 1",
            [$petId]
        );

        if (!$pet) {
            Response::error('Pet not found', 404);
        }

        // Vérifier si le propriétaire du pet est bloqué
        if ($userId && BlockController::isBlocked($userId, $pet['user_id'])) {
            Response::error('Pet not found', 404);
        }

        // Convertir les booléens MySQL (0/1) en booléens PHP
        $pet['is_sterilized'] = (bool)$pet['is_sterilized'];
        $pet['has_vaccines'] = (bool)$pet['has_vaccines'];
        $pet['is_dominant'] = (bool)$pet['is_dominant'];
        $pet['is_active'] = (bool)$pet['is_active'];
        $pet['is_pedigree'] = isset($pet['is_pedigree']) ? (bool)$pet['is_pedigree'] : false;

        // Enregistrer la vue
        if ($userId) {
            $viewerPet = $this->db->fetchOne(
                "SELECT id FROM pets WHERE user_id = ? LIMIT 1",
                [$userId]
            );
            
            if ($viewerPet && $viewerPet['id'] != $petId) {
                $this->db->query(
                    "INSERT INTO pet_views (viewer_pet_id, viewed_pet_id, viewer_user_id, viewed_user_id) 
                     VALUES (?, ?, ?, ?)",
                    [$viewerPet['id'], $petId, $userId, $pet['user_id']]
                );
            }
        }

        $pet['images'] = $this->db->fetchAll(
            "SELECT id, pet_id, image_url, is_primary, created_at 
             FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
            [$petId]
        );
        
        // Convertir les booléens des images
        foreach ($pet['images'] as &$img) {
            $img['is_primary'] = (bool)$img['is_primary'];
        }
        unset($img);
        
        // Définir profile_picture_url depuis l'image principale ou la première image
        if (!empty($pet['images'])) {
            $primaryImage = null;
            foreach ($pet['images'] as $img) {
                if ($img['is_primary']) {
                    $primaryImage = $img;
                    break;
                }
            }
            if (!$primaryImage) {
                $primaryImage = $pet['images'][0];
            }
            $pet['profile_picture_url'] = $primaryImage['image_url'];
        } else {
            $pet['profile_picture_url'] = null;
        }
        
        $pet['preferences'] = $this->db->fetchOne(
            "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, 
                    preferred_type, preferred_gender, preferred_breeds, 
                    preferred_activities, created_at 
             FROM pet_preferences WHERE pet_id = ?",
            [$petId]
        );
        
        // Décoder les champs JSON de préférences si ce sont des chaînes
        if ($pet['preferences']) {
            if (isset($pet['preferences']['preferred_breeds']) && is_string($pet['preferences']['preferred_breeds'])) {
                $pet['preferences']['preferred_breeds'] = json_decode($pet['preferences']['preferred_breeds'], true) ?: [];
            }
            if (isset($pet['preferences']['preferred_activities']) && is_string($pet['preferences']['preferred_activities'])) {
                $pet['preferences']['preferred_activities'] = json_decode($pet['preferences']['preferred_activities'], true) ?: [];
            }
        }
        
        // Récupérer les informations de période de chaleurs UNIQUEMENT pour les femelles
        if ($pet['gender'] === 'female') {
            // Optimisation : sélectionner uniquement les colonnes nécessaires
            $pet['heat_period'] = $this->db->fetchOne(
                "SELECT id, pet_id, is_female, is_tracking, last_heat_period, next_heat_period, cycle_length, created_at, updated_at 
                 FROM heat_periods WHERE pet_id = ?",
                [$petId]
            );
            
            // Convertir les booléens de heat_period
            if ($pet['heat_period']) {
                $pet['heat_period']['is_female'] = (bool)$pet['heat_period']['is_female'];
                $pet['heat_period']['is_tracking'] = (bool)$pet['heat_period']['is_tracking'];
            }
        } else {
            // Par cohérence biologique, aucune info de chaleurs n'est exposée pour les mâles
            $pet['heat_period'] = null;
        }

        Response::success($pet);
    }

    public function create() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }
        
        // Sanitization des données
        $data = Validator::sanitizeInput($data);
        
        $validator = new Validator();

        if (!$validator->validate($data, [
            'name' => 'required|max:100',
            'type' => 'required|in:dog,cat,other',
            'gender' => 'in:male,female',
            'breed' => 'max:100',
            'age' => 'max:50',
            'weight' => 'numeric',
            'height' => 'numeric',
            'color' => 'max:100',
            'description' => 'max:5000'
        ])) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }

        // Validation et conversion des valeurs numériques
        $weight = isset($data['weight']) && is_numeric($data['weight']) ? (float)$data['weight'] : null;
        $height = isset($data['height']) && is_numeric($data['height']) ? (float)$data['height'] : null;
        
        // Validation des booléens
        $isSterilized = isset($data['is_sterilized']) ? (bool)$data['is_sterilized'] : false;
        $hasVaccines = isset($data['has_vaccines']) ? (bool)$data['has_vaccines'] : false;
        $isDominant = isset($data['is_dominant']) ? (bool)$data['is_dominant'] : false;
        $isPedigree = isset($data['is_pedigree']) ? (bool)$data['is_pedigree'] : false;

        $this->db->query(
            "INSERT INTO pets (user_id, name, type, gender, breed, age, weight, height, color, description, 
                             is_sterilized, has_vaccines, is_dominant, is_pedigree) 
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [
                $userId,
                trim($data['name']),
                $data['type'],
                !empty($data['gender']) ? $data['gender'] : null,
                !empty($data['breed']) ? trim($data['breed']) : null,
                !empty($data['age']) ? trim($data['age']) : null,
                $weight,
                $height,
                !empty($data['color']) ? trim($data['color']) : null,
                !empty($data['description']) ? trim($data['description']) : null,
                $isSterilized,
                $hasVaccines,
                $isDominant,
                $isPedigree
            ]
        );

        $petId = $this->db->lastInsertId();

        // Créer les préférences par défaut
        $this->db->query(
            "INSERT INTO pet_preferences (pet_id, preferred_gender) VALUES (?, ?)",
            [$petId, 'any']
        );

        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $pet = $this->db->fetchOne(
            "SELECT id, user_id, name, type, gender, breed, age, weight, height, color, description, 
                    is_sterilized, has_vaccines, is_dominant, is_active, is_pedigree, 
                    is_matching_active, profile_picture_url, created_at, updated_at 
             FROM pets WHERE id = ?", 
            [$petId]
        );
        
        // Convertir les booléens MySQL (0/1) en booléens PHP
        $pet['is_sterilized'] = (bool)$pet['is_sterilized'];
        $pet['has_vaccines'] = (bool)$pet['has_vaccines'];
        $pet['is_dominant'] = (bool)$pet['is_dominant'];
        $pet['is_active'] = (bool)$pet['is_active'];
        $pet['is_pedigree'] = isset($pet['is_pedigree']) ? (bool)$pet['is_pedigree'] : false;
        
        // Ajouter les images et préférences (vides pour un nouvel animal)
        $pet['images'] = [];
        $pet['profile_picture_url'] = null;
        $pet['preferences'] = $this->db->fetchOne(
            "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, 
                    preferred_type, preferred_gender, preferred_breeds, 
                    preferred_activities, created_at 
             FROM pet_preferences WHERE pet_id = ?",
            [$petId]
        );
        
        // Décoder les champs JSON de préférences si ce sont des chaînes
        if ($pet['preferences']) {
            if (isset($pet['preferences']['preferred_breeds']) && is_string($pet['preferences']['preferred_breeds'])) {
                $pet['preferences']['preferred_breeds'] = json_decode($pet['preferences']['preferred_breeds'], true) ?: [];
            }
            if (isset($pet['preferences']['preferred_activities']) && is_string($pet['preferences']['preferred_activities'])) {
                $pet['preferences']['preferred_activities'] = json_decode($pet['preferences']['preferred_activities'], true) ?: [];
            }
        }
        
        $pet['heat_period'] = null;
        
        Response::success($pet, 'Animal créé', 201);
    }

    public function update($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $params['id'];
        
        // Vérifier que l'utilisateur est propriétaire
        if (!$this->permissionChecker->checkPetOwnership($userId, $petId)) {
            Response::error('Forbidden: You are not the owner of this pet', 403);
        }
        
        // Vérifier le statut utilisateur
        $userStatus = $this->permissionChecker->checkUserStatus($userId);
        if (!$userStatus['allowed']) {
            Response::error($userStatus['reason'], 403);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }
        
        // Sanitization des données
        $data = Validator::sanitizeInput($data);
        
        $validator = new Validator();
        $validationRules = [];
        if (isset($data['name'])) $validationRules['name'] = 'max:100';
        if (isset($data['gender'])) $validationRules['gender'] = 'in:male,female';
        if (isset($data['breed'])) $validationRules['breed'] = 'max:100';
        if (isset($data['age'])) $validationRules['age'] = 'max:50';
        if (isset($data['weight'])) $validationRules['weight'] = 'numeric';
        if (isset($data['height'])) $validationRules['height'] = 'numeric';
        if (isset($data['color'])) $validationRules['color'] = 'max:100';
        if (isset($data['description'])) $validationRules['description'] = 'max:5000';
        
        if (!empty($validationRules) && !$validator->validate($data, $validationRules)) {
            Response::error('Validation failed', 400, $validator->getErrors());
        }
        
        $allowedFields = ['name', 'gender', 'breed', 'age', 'weight', 'height', 'color', 'description', 
                         'is_sterilized', 'has_vaccines', 'is_dominant', 'is_pedigree', 'is_matching_active'];
        $updateFields = [];
        $updateValues = [];

        // Si is_matching_active est défini à true, désactiver les autres animaux de l'utilisateur
        if (isset($data['is_matching_active']) && $data['is_matching_active'] === true) {
            $this->db->query(
                "UPDATE pets SET is_matching_active = 0 WHERE user_id = ? AND id != ?",
                [$userId, $petId]
            );
        }

        foreach ($allowedFields as $field) {
            if (isset($data[$field])) {
                $updateFields[] = "$field = ?";
                // Conversion appropriée selon le type
                if (in_array($field, ['weight', 'height']) && is_numeric($data[$field])) {
                    $updateValues[] = (float)$data[$field];
                } elseif (in_array($field, ['is_sterilized', 'has_vaccines', 'is_dominant', 'is_pedigree', 'is_matching_active'])) {
                    $updateValues[] = (bool)$data[$field];
                } else {
                    $updateValues[] = is_string($data[$field]) ? trim($data[$field]) : $data[$field];
                }
            }
        }

        if (empty($updateFields)) {
            Response::error('No fields to update', 400);
        }

        $updateValues[] = $petId;
        $sql = "UPDATE pets SET " . implode(', ', $updateFields) . " WHERE id = ?";
        $this->db->query($sql, $updateValues);

        // Si le sexe a été modifié, s'assurer que les périodes de chaleurs restent biologiquement cohérentes
        if (isset($data['gender'])) {
            if ($data['gender'] === 'male') {
                // Pour un mâle : désactiver tout suivi de chaleurs éventuel
                $this->db->query(
                    "UPDATE heat_periods SET is_tracking = 0, is_female = 0 WHERE pet_id = ?",
                    [$petId]
                );
            } elseif ($data['gender'] === 'female') {
                // Pour une femelle : marquer la fiche de chaleurs comme femelle
                $this->db->query(
                    "UPDATE heat_periods SET is_female = 1 WHERE pet_id = ?",
                    [$petId]
                );
            }
        }

        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $pet = $this->db->fetchOne(
            "SELECT id, user_id, name, type, gender, breed, age, weight, height, color, description, 
                    is_sterilized, has_vaccines, is_dominant, is_active, is_pedigree, 
                    is_matching_active, profile_picture_url, created_at, updated_at 
             FROM pets WHERE id = ?", 
            [$petId]
        );
        
        // Convertir les booléens MySQL (0/1) en booléens PHP
        $pet['is_sterilized'] = (bool)$pet['is_sterilized'];
        $pet['has_vaccines'] = (bool)$pet['has_vaccines'];
        $pet['is_dominant'] = (bool)$pet['is_dominant'];
        $pet['is_active'] = (bool)$pet['is_active'];
        $pet['is_pedigree'] = isset($pet['is_pedigree']) ? (bool)$pet['is_pedigree'] : false;
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $pet['images'] = $this->db->fetchAll(
            "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE pet_id = ? ORDER BY is_primary DESC, created_at ASC",
            [$petId]
        );
        
        // Convertir les booléens des images
        foreach ($pet['images'] as &$img) {
            $img['is_primary'] = (bool)$img['is_primary'];
        }
        unset($img);
        
        // Définir profile_picture_url depuis l'image principale ou la première image
        if (!empty($pet['images'])) {
            $primaryImage = null;
            foreach ($pet['images'] as $img) {
                if ($img['is_primary']) {
                    $primaryImage = $img;
                    break;
                }
            }
            if (!$primaryImage) {
                $primaryImage = $pet['images'][0];
            }
            $pet['profile_picture_url'] = $primaryImage['image_url'];
        } else {
            $pet['profile_picture_url'] = null;
        }
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        // Gestion de la colonne optionnelle preferred_activities
        $sqlPrefsWithActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, preferred_activities, created_at 
             FROM pet_preferences WHERE pet_id = ?";
        $sqlPrefsWithoutActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, created_at 
             FROM pet_preferences WHERE pet_id = ?";
        
        $pet['preferences'] = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$petId],
            'pet_preferences',
            'preferred_activities'
        );
        
        // Ajouter preferred_activities avec valeur par défaut si la colonne n'existe pas
        if ($pet['preferences'] && !isset($pet['preferences']['preferred_activities'])) {
            $pet['preferences']['preferred_activities'] = [];
        }
        
        // Décoder preferred_breeds si c'est une chaîne JSON
        if ($pet['preferences'] && isset($pet['preferences']['preferred_breeds']) && is_string($pet['preferences']['preferred_breeds'])) {
            $pet['preferences']['preferred_breeds'] = json_decode($pet['preferences']['preferred_breeds'], true) ?: [];
        }
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $pet['heat_period'] = $this->db->fetchOne(
            "SELECT id, pet_id, is_female, is_tracking, last_heat_period, next_heat_period, cycle_length, created_at, updated_at 
             FROM heat_periods WHERE pet_id = ?",
            [$petId]
        );
        
        // Convertir les booléens de heat_period
        if ($pet['heat_period']) {
            $pet['heat_period']['is_female'] = (bool)$pet['heat_period']['is_female'];
            $pet['heat_period']['is_tracking'] = (bool)$pet['heat_period']['is_tracking'];
        }
        
        // Émettre un événement en temps réel
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emit($userId, 'pet_updated', [
            'pet_id' => $petId,
            'pet' => $pet
        ]);
        
        Response::success($pet, 'Animal mis à jour');
    }

    public function patch($params) {
        // PATCH est identique à update mais permet des mises à jour partielles
        return $this->update($params);
    }

    public function delete($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $params['id'];
        
        // Vérifier que l'utilisateur est propriétaire
        if (!$this->permissionChecker->checkPetOwnership($userId, $petId)) {
            Response::error('Forbidden: You are not the owner of this pet', 403);
        }
        
        // Vérifier le statut utilisateur
        $userStatus = $this->permissionChecker->checkUserStatus($userId);
        if (!$userStatus['allowed']) {
            Response::error($userStatus['reason'], 403);
        }

        $this->db->query("UPDATE pets SET is_active = 0 WHERE id = ?", [$petId]);
        
        // Émettre un événement en temps réel
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emit($userId, 'pet_deleted', [
            'pet_id' => $petId
        ]);
        
        Response::success(null, 'Animal supprimé');
    }

    public function uploadImage($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $params['id'];
        
        // Vérifier que l'utilisateur est propriétaire
        $pet = $this->db->fetchOne("SELECT user_id FROM pets WHERE id = ?", [$petId]);
        if (!$pet || $pet['user_id'] != $userId) {
            Response::error('Forbidden', 403);
        }

        if (!isset($_FILES['image'])) {
            Response::error('No file uploaded', 400);
        }

        $fileUpload = new FileUpload();
        $filepath = $fileUpload->upload($_FILES['image'], 'pets/');

        $isPrimary = isset($_POST['is_primary']) && $_POST['is_primary'] === 'true';
        
        // Si c'est la photo principale, désactiver les autres
        if ($isPrimary) {
            $this->db->query("UPDATE pet_images SET is_primary = 0 WHERE pet_id = ?", [$petId]);
        }

        $this->db->query(
            "INSERT INTO pet_images (pet_id, image_url, is_primary) VALUES (?, ?, ?)",
            [$petId, $filepath, $isPrimary ? 1 : 0]
        );

        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $image = $this->db->fetchOne(
            "SELECT id, pet_id, image_url, is_primary, created_at FROM pet_images WHERE id = ?",
            [$this->db->lastInsertId()]
        );
        
        // Convertir les booléens
        if ($image) {
            $image['is_primary'] = (bool)$image['is_primary'];
        }

        Response::success($image, 'Image ajoutée', 201);
    }

    public function deleteImage($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $imageId = $params['imageId'];
        
        // Vérifier que l'utilisateur est propriétaire
        $image = $this->db->fetchOne(
            "SELECT pi.* FROM pet_images pi 
             JOIN pets p ON pi.pet_id = p.id 
             WHERE pi.id = ? AND p.user_id = ?",
            [$imageId, $userId]
        );

        if (!$image) {
            Response::error('Image not found', 404);
        }

        $fileUpload = new FileUpload();
        $fileUpload->delete($image['image_url']);

        $this->db->query("DELETE FROM pet_images WHERE id = ?", [$imageId]);
        Response::success(null, 'Image supprimée');
    }

    public function updatePreferences($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $params['id'];
        
        // Vérifier que l'utilisateur est propriétaire
        $pet = $this->db->fetchOne("SELECT user_id FROM pets WHERE id = ?", [$petId]);
        if (!$pet || $pet['user_id'] != $userId) {
            Response::error('Forbidden', 403);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            // Pour éviter tout warning / 500 si le body est vide ou invalide,
            // on considère simplement qu'il n'y a rien à mettre à jour.
            $data = [];
        }
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        // Gestion de la colonne optionnelle preferred_activities
        $sqlPrefsWithActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, preferred_activities, created_at 
             FROM pet_preferences WHERE pet_id = ?";
        $sqlPrefsWithoutActivities = "SELECT id, pet_id, preferred_size, preferred_age_min, preferred_age_max, preferred_type, 
                    preferred_gender, preferred_breeds, created_at 
             FROM pet_preferences WHERE pet_id = ?";
        
        $preferences = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$petId],
            'pet_preferences',
            'preferred_activities'
        );
        
        $hasActivitiesColumn = $this->db->columnExists('pet_preferences', 'preferred_activities');
        
        if ($preferences) {
            $updateFields = [];
            $updateValues = [];
            $allowedFields = [
                'preferred_size',
                'preferred_age_min',
                'preferred_age_max',
                'preferred_type',
                'preferred_gender',
                'preferred_breeds',
            ];
            
            // Ajouter preferred_activities seulement si la colonne existe
            if ($hasActivitiesColumn) {
                $allowedFields[] = 'preferred_activities';
            }
            
            foreach ($allowedFields as $field) {
                if (array_key_exists($field, $data)) {
                    $updateFields[] = "$field = ?";
                    $updateValues[] = is_array($data[$field]) ? json_encode($data[$field]) : $data[$field];
                }
            }

            if (!empty($updateFields)) {
                $updateValues[] = $petId;
                $sql = "UPDATE pet_preferences SET " . implode(', ', $updateFields) . " WHERE pet_id = ?";
                $this->db->query($sql, $updateValues);
            }
        } else {
            // INSERT avec ou sans preferred_activities selon l'existence de la colonne
            if ($hasActivitiesColumn) {
                $this->db->query(
                    "INSERT INTO pet_preferences (
                         pet_id,
                         preferred_size,
                         preferred_age_min,
                         preferred_age_max,
                         preferred_type,
                         preferred_gender,
                         preferred_breeds,
                         preferred_activities
                     ) 
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                    [
                        $petId,
                        $data['preferred_size'] ?? 'any',
                        $data['preferred_age_min'] ?? 0,
                        $data['preferred_age_max'] ?? 20,
                        $data['preferred_type'] ?? 'any',
                        $data['preferred_gender'] ?? 'any',
                        isset($data['preferred_breeds']) ? json_encode($data['preferred_breeds']) : null,
                        isset($data['preferred_activities']) ? json_encode($data['preferred_activities']) : null,
                    ]
                );
            } else {
                $this->db->query(
                    "INSERT INTO pet_preferences (
                         pet_id,
                         preferred_size,
                         preferred_age_min,
                         preferred_age_max,
                         preferred_type,
                         preferred_gender,
                         preferred_breeds
                     ) 
                     VALUES (?, ?, ?, ?, ?, ?, ?)",
                    [
                        $petId,
                        $data['preferred_size'] ?? 'any',
                        $data['preferred_age_min'] ?? 0,
                        $data['preferred_age_max'] ?? 20,
                        $data['preferred_type'] ?? 'any',
                        $data['preferred_gender'] ?? 'any',
                        isset($data['preferred_breeds']) ? json_encode($data['preferred_breeds']) : null,
                    ]
                );
            }
        }

        // Récupérer les préférences mises à jour
        $preferences = $this->db->fetchOneSafe(
            $sqlPrefsWithActivities,
            $sqlPrefsWithoutActivities,
            [$petId],
            'pet_preferences',
            'preferred_activities'
        );
        
        // Ajouter preferred_activities avec valeur par défaut si la colonne n'existe pas
        if ($preferences && !isset($preferences['preferred_activities'])) {
            $preferences['preferred_activities'] = [];
        }
        if ($preferences) {
            // Décoder les champs JSON
            if (isset($preferences['preferred_breeds']) && is_string($preferences['preferred_breeds'])) {
                $preferences['preferred_breeds'] = json_decode($preferences['preferred_breeds'], true) ?: [];
            }
            if (isset($preferences['preferred_activities']) && is_string($preferences['preferred_activities'])) {
                $preferences['preferred_activities'] = json_decode($preferences['preferred_activities'], true) ?: [];
            }
        }

        Response::success($preferences, 'Préférences mises à jour');
    }

    public function updateHeatPeriod($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $petId = $params['id'];
        
        // Vérifier que l'utilisateur est propriétaire
        $pet = $this->db->fetchOne("SELECT user_id, gender FROM pets WHERE id = ?", [$petId]);
        if (!$pet || $pet['user_id'] != $userId) {
            Response::error('Forbidden', 403);
        }

        // Sécurité : seuls les animaux femelles peuvent avoir une gestion de périodes de chaleurs
        if ($pet['gender'] !== 'female') {
            Response::error('Heat periods are only available for female pets', 400);
        }

        $data = json_decode(file_get_contents('php://input'), true);

        // On ne fait jamais confiance au client pour le sexe : forcé à femelle côté serveur
        $isTracking = isset($data['is_tracking']) ? (bool)$data['is_tracking'] : false;
        $lastHeat = !empty($data['last_heat_period']) ? $data['last_heat_period'] : null;
        $cycleLength = isset($data['cycle_length']) && (int)$data['cycle_length'] > 0
            ? (int)$data['cycle_length']
            : 21;

        // Calcul automatique de la prochaine période si possible
        $nextHeat = null;
        if ($isTracking && $lastHeat) {
            try {
                $lastDate = new DateTime($lastHeat);
                $nextDate = clone $lastDate;
                $nextDate->modify('+' . $cycleLength . ' days');
                $nextHeat = $nextDate->format('Y-m-d');
            } catch (Exception $e) {
                // En cas de date invalide, on laisse next_heat_period à null
                $nextHeat = null;
            }
        }
        
        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $heatPeriod = $this->db->fetchOne(
            "SELECT id, pet_id, is_female, is_tracking, last_heat_period, next_heat_period, cycle_length, created_at, updated_at 
             FROM heat_periods WHERE pet_id = ?", 
            [$petId]
        );
        
        if ($heatPeriod) {
            // Mise à jour stricte et cohérente biologiquement
            $this->db->query(
                "UPDATE heat_periods 
                 SET is_female = 1,
                     is_tracking = ?,
                     last_heat_period = ?,
                     next_heat_period = ?,
                     cycle_length = ?
                 WHERE pet_id = ?",
                [
                    $isTracking ? 1 : 0,
                    $lastHeat,
                    $nextHeat,
                    $cycleLength,
                    $petId
                ]
            );
        } else {
            $this->db->query(
                "INSERT INTO heat_periods (pet_id, is_female, is_tracking, last_heat_period, next_heat_period, cycle_length) 
                 VALUES (?, ?, ?, ?, ?, ?)",
                [
                    $petId,
                    1, // toujours femelle ici
                    $isTracking ? 1 : 0,
                    $lastHeat,
                    $nextHeat,
                    $cycleLength
                ]
            );
        }

        // Optimisation : sélectionner uniquement les colonnes nécessaires
        $heatPeriod = $this->db->fetchOne(
            "SELECT id, pet_id, is_female, is_tracking, last_heat_period, next_heat_period, cycle_length, created_at, updated_at 
             FROM heat_periods WHERE pet_id = ?", 
            [$petId]
        );
        
        // Convertir les booléens
        if ($heatPeriod) {
            $heatPeriod['is_female'] = (bool)$heatPeriod['is_female'];
            $heatPeriod['is_tracking'] = (bool)$heatPeriod['is_tracking'];
        }
        
        Response::success($heatPeriod, 'Période de chaleurs mise à jour');
    }
}

