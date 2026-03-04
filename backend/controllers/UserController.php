<?php

require_once __DIR__ . '/../core/Cache.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../services/ConsentService.php';
require_once __DIR__ . '/../services/SubscriptionService.php';

class UserController {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    public function getProfile($params = []) {
        $currentUserId = null;
        $requestedUserId = null;
        try {
            $currentUserId = $GLOBALS['current_user_id'] ?? null;
            $requestedUserId = $params['id'] ?? $currentUserId;
            
            if ($requestedUserId !== null) {
                $requestedUserId = ControllerHelper::validateId($requestedUserId, 'user_id');
            } else {
                $requestedUserId = $currentUserId;
            }
            
            // Si on demande un autre utilisateur, vérifier qu'il n'est pas bloqué
            if ($currentUserId && $requestedUserId != $currentUserId) {
                if (BlockController::isBlocked($currentUserId, $requestedUserId)) {
                    Response::error('User not found', 404);
                }
            }

            // Cache avec TTL court pour garantir l'instantanéité (5 minutes)
            $cacheKey = CacheKeyBuilder::userProfile($requestedUserId);

            $user = CacheService::remember($cacheKey, function() use ($requestedUserId) {
                return $this->db->fetchOne(
                "SELECT id, email, first_name, last_name, phone_number, city, profile_picture_url, 
                        user_type, is_verified, created_at, is_active 
                 FROM users WHERE id = ?",
                [$requestedUserId]
            );
            }, 'user_profile');

            if (!$user) {
                Response::error('User not found', 404);
            }

            // Récupérer les animaux actifs de l'utilisateur
            $pets = $this->db->fetchAll(
                "SELECT id, user_id, name, type, gender, breed, age, weight, height, color, description, 
                        is_sterilized, has_vaccines, is_dominant, is_active, is_pedigree, 
                        is_matching_active, profile_picture_url, created_at, updated_at 
                 FROM pets WHERE user_id = ? AND is_active = 1",
                [$requestedUserId]
            );
            
            // Convertir les booléens pour chaque animal
            foreach ($pets as &$pet) {
                $pet['is_sterilized'] = (bool)$pet['is_sterilized'];
                $pet['has_vaccines'] = (bool)$pet['has_vaccines'];
                $pet['is_dominant'] = (bool)$pet['is_dominant'];
                $pet['is_active'] = (bool)$pet['is_active'];
            }

            $user['pets'] = $pets;

            Response::success($user);
        } catch (PDOException $e) {
            Logger::error('UserController::getProfile - Database error', [
                'error' => $e->getMessage(),
                'requested_user_id' => $requestedUserId ?? null
            ]);
            Response::error('Erreur lors de la récupération du profil', 500);
        } catch (Exception $e) {
            Logger::error('UserController::getProfile - Exception', [
                'error' => $e->getMessage(),
                'requested_user_id' => $requestedUserId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    public function updateProfile($params = []) {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $rawInput = file_get_contents('php://input');
            $data = json_decode($rawInput, true);
            
            if (!$data || !is_array($data)) {
                Logger::error('UserController::updateProfile - Invalid request data', [
                    'raw_input' => $rawInput,
                    'decoded' => $data
                ]);
                Response::error('Invalid request data', 400);
            }
            
            // Sanitization des données
            $data = Validator::sanitizeInput($data);
            
            $validator = new Validator();
            $validationRules = [];
            if (isset($data['first_name'])) $validationRules['first_name'] = 'max:100';
            if (isset($data['last_name'])) $validationRules['last_name'] = 'max:100';
            if (isset($data['phone_number'])) $validationRules['phone_number'] = 'max:20';
            if (isset($data['city'])) $validationRules['city'] = 'max:100';
            
            if (!empty($validationRules) && !$validator->validate($data, $validationRules)) {
                Response::error('Validation failed', 400, $validator->getErrors());
            }
            
            $allowedFields = ['first_name', 'last_name', 'phone_number', 'city'];
            $updateFields = [];
            $updateValues = [];

            foreach ($allowedFields as $field) {
                // Permettre la mise à jour même si la valeur est vide (pour permettre de vider un champ)
                if (array_key_exists($field, $data)) {
                    $updateFields[] = "$field = ?";
                    $value = $data[$field];
                    $updateValues[] = is_string($value) ? trim($value) : ($value === null ? null : $value);
                }
            }

            if (empty($updateFields)) {
                Logger::error('UserController::updateProfile - No fields to update', [
                    'data' => $data,
                    'allowedFields' => $allowedFields
                ]);
                Response::error('No fields to update', 400);
            }

            $updateValues[] = $userId;
            $sql = "UPDATE users SET " . implode(', ', $updateFields) . " WHERE id = ?";
            $this->db->query($sql, $updateValues);

            $user = $this->db->fetchOne(
                "SELECT id, email, first_name, last_name, phone_number, city, profile_picture_url, user_type 
                 FROM users WHERE id = ?",
                [$userId]
            );

            // Vérifier si la ville a changé (affecte les matches potentiels)
            $cityChanged = isset($data['city']);
            
            // 🔥 FIX : Synchroniser la ville avec la table locations et géocoder les coordonnées
            if ($cityChanged && isset($data['city']) && !empty(trim($data['city']))) {
                $newCity = trim($data['city']);
                require_once __DIR__ . '/LocationController.php';
                $locationController = new LocationController();
                
                // Vérifier si une location existe déjà
                $existingLocation = Database::getInstance()->fetchOne(
                    "SELECT id FROM locations WHERE user_id = ?",
                    [$userId]
                );
                
                // Géocoder la nouvelle ville pour obtenir les coordonnées
                $coords = $locationController->geocodeCity($newCity, 'FR');
                
                if ($coords && isset($coords['latitude']) && isset($coords['longitude'])) {
                    require_once __DIR__ . '/../core/SecurityService.php';
                    $encryptedLat = SecurityService::encrypt((string)$coords['latitude']);
                    $encryptedLng = SecurityService::encrypt((string)$coords['longitude']);
                    
                    if ($encryptedLat && $encryptedLng) {
                        if ($existingLocation) {
                            // Mettre à jour la location existante
                            Database::getInstance()->query(
                                "UPDATE locations SET city = ?, latitude = ?, longitude = ?, address_validated = 0, last_updated = NOW() 
                                 WHERE user_id = ?",
                                [$newCity, $encryptedLat, $encryptedLng, $userId]
                            );
                        } else {
                            // Créer une nouvelle location
                            Database::getInstance()->query(
                                "INSERT INTO locations (user_id, city, latitude, longitude, country, address_validated) 
                                 VALUES (?, ?, ?, ?, 'FR', 0)",
                                [$userId, $newCity, $encryptedLat, $encryptedLng]
                            );
                        }
                        
                        Logger::info('UserController::updateProfile - City synchronized with location', [
                            'user_id' => $userId,
                            'city' => $newCity
                        ]);
                    }
                }
            }
            
            // Invalider le cache du profil utilisateur pour garantir l'instantanéité
            // Si la ville change, invalider aussi les matches potentiels
            CacheService::invalidateUser($userId, $cityChanged);

            Response::success($user, 'Profil mis à jour');
        } catch (PDOException $e) {
            Logger::error('UserController::updateProfile - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la mise à jour du profil', 500);
        } catch (Exception $e) {
            Logger::error('UserController::updateProfile - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    public function updateProfilePicture($params = []) {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            if (!isset($_FILES['profile_picture'])) {
                Response::error('No file uploaded', 400);
            }

            // 🔥 FIX CRITIQUE : Validation taille image (max 5MB)
            $maxSize = 5 * 1024 * 1024; // 5MB
            if ($_FILES['profile_picture']['size'] > $maxSize) {
                Response::error('L\'image est trop grande. Taille maximale : 5MB', 400);
            }
            
            // 🔥 FIX CRITIQUE : Validation type MIME
            $allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mimeType = finfo_file($finfo, $_FILES['profile_picture']['tmp_name']);
            finfo_close($finfo);
            
            if (!in_array($mimeType, $allowedTypes)) {
                Response::error('Type de fichier non autorisé. Formats acceptés : JPEG, PNG, GIF, WebP', 400);
            }

            $fileUpload = new FileUpload();
            $filepath = $fileUpload->upload($_FILES['profile_picture'], 'profiles/');

            // Supprimer l'ancienne image si elle existe
            $oldUser = $this->db->fetchOne("SELECT profile_picture_url FROM users WHERE id = ?", [$userId]);
            if ($oldUser && $oldUser['profile_picture_url']) {
                $fileUpload->delete($oldUser['profile_picture_url']);
        }

        $this->db->query("UPDATE users SET profile_picture_url = ? WHERE id = ?", [$filepath, $userId]);
        
        $user = $this->db->fetchOne(
            "SELECT id, email, first_name, last_name, phone_number, city, profile_picture_url, user_type 
             FROM users WHERE id = ?",
            [$userId]
        );
        
        // Invalider le cache du profil utilisateur
        CacheService::invalidateUser($userId);
        
        // Émettre un événement en temps réel
        $realtimeService = RealtimeService::getInstance();
        $realtimeService->emit($userId, 'profile_updated', [
            'user_id' => $userId,
            'user' => $user
        ]);

            Response::success(['profile_picture_url' => $filepath], 'Photo de profil mise à jour');
        } catch (PDOException $e) {
            Logger::error('UserController::updateProfilePicture - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la mise à jour de la photo de profil', 500);
        } catch (Exception $e) {
            Logger::error('UserController::updateProfilePicture - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            // Modération image : retourner 400 avec le message pour affichage utilisateur
            if (strpos($e->getMessage(), 'Image non conforme') !== false) {
                Response::error($e->getMessage(), 400);
            }
            Response::exception($e, 500);
        }
    }

    public function getSettings() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Cache avec TTL modéré (10 minutes) car les settings changent rarement
        $cacheKey = CacheKeyBuilder::userSettings($userId);
        
        $settings = CacheService::remember($cacheKey, function() use ($userId) {
        $settings = $this->db->fetchOne(
            "SELECT id, user_id, notifications_enabled, location_services_enabled, 
                    dark_mode_enabled, auto_match_enabled, max_distance, 
                    age_range_min, age_range_max, created_at, updated_at 
             FROM user_settings WHERE user_id = ?",
            [$userId]
        );

        if (!$settings) {
            // Créer les paramètres par défaut
            $this->db->query("INSERT INTO user_settings (user_id) VALUES (?)", [$userId]);
            $settings = $this->db->fetchOne(
                "SELECT id, user_id, notifications_enabled, location_services_enabled, 
                        dark_mode_enabled, auto_match_enabled, max_distance, 
                        age_range_min, age_range_max, created_at, updated_at 
                 FROM user_settings WHERE user_id = ?", 
                [$userId]
            );
        }
            
            return $settings;
        }, 'user_settings');
        
        // Convertir les booléens MySQL (0/1) en booléens PHP
        if ($settings) {
            $settings['notifications_enabled'] = (bool)$settings['notifications_enabled'];
            $settings['location_services_enabled'] = (bool)$settings['location_services_enabled'];
            $settings['dark_mode_enabled'] = (bool)$settings['dark_mode_enabled'];
            $settings['auto_match_enabled'] = (bool)$settings['auto_match_enabled'];
        }

        Response::success($settings);
    }

    public function updateSettings() {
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
        
        $allowedFields = [
            'notifications_enabled', 'location_services_enabled', 'dark_mode_enabled',
            'auto_match_enabled', 'max_distance', 'age_range_min', 'age_range_max'
        ];
        
        $updateFields = [];
        $updateValues = [];

        foreach ($allowedFields as $field) {
            if (isset($data[$field])) {
                $updateFields[] = "$field = ?";
                // Conversion appropriée selon le type
                if (in_array($field, ['max_distance', 'age_range_min', 'age_range_max'])) {
                    $updateValues[] = is_numeric($data[$field]) ? (int)$data[$field] : 0;
                } else {
                    $updateValues[] = (bool)$data[$field];
                }
            }
        }
        
        // Validation des valeurs numériques
        if (isset($data['max_distance']) && ($data['max_distance'] < 0 || $data['max_distance'] > 1000)) {
            Response::error('max_distance must be between 0 and 1000', 400);
        }
        if (isset($data['age_range_min']) && ($data['age_range_min'] < 0 || $data['age_range_min'] > 30)) {
            Response::error('age_range_min must be between 0 and 30', 400);
        }
        if (isset($data['age_range_max']) && ($data['age_range_max'] < 0 || $data['age_range_max'] > 30)) {
            Response::error('age_range_max must be between 0 and 30', 400);
        }
        if (isset($data['age_range_min']) && isset($data['age_range_max']) && 
            $data['age_range_min'] > $data['age_range_max']) {
            Response::error('age_range_min cannot be greater than age_range_max', 400);
        }

        if (empty($updateFields)) {
            Response::error('No fields to update', 400);
        }

        $updateValues[] = $userId;
        $sql = "UPDATE user_settings SET " . implode(', ', $updateFields) . " WHERE user_id = ?";
        $this->db->query($sql, $updateValues);

        $settings = $this->db->fetchOne(
            "SELECT id, user_id, notifications_enabled, location_services_enabled, 
                    dark_mode_enabled, auto_match_enabled, max_distance, 
                    age_range_min, age_range_max, created_at, updated_at 
             FROM user_settings WHERE user_id = ?", 
            [$userId]
        );
        
        // Convertir les booléens MySQL (0/1) en booléens PHP
        if ($settings) {
            $settings['notifications_enabled'] = (bool)$settings['notifications_enabled'];
            $settings['location_services_enabled'] = (bool)$settings['location_services_enabled'];
            $settings['dark_mode_enabled'] = (bool)$settings['dark_mode_enabled'];
            $settings['auto_match_enabled'] = (bool)$settings['auto_match_enabled'];
        }

        // Invalider le cache des settings
        CacheService::invalidateUser($userId);

        Response::success($settings, 'Paramètres mis à jour');
    }

    /**
     * Récupère les consentements RGPD
     * GET /api/users/rgpd-consents
     */
    public function getRgpdConsents() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $consentService = new ConsentService();
        $types = ['cgu', 'privacy', 'location', 'breeding', 'messaging'];
        $consents = [];

        foreach ($types as $type) {
            $consents[$type] = $consentService->hasConsent($userId, $type);
        }

        Response::success($consents);
    }

    /**
     * Met à jour les consentements RGPD
     * PUT /api/users/rgpd-consents
     */
    public function updateRgpdConsents() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $data = json_decode(file_get_contents('php://input'), true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $data = Validator::sanitizeInput($data);
        $allowedTypes = ['cgu', 'privacy', 'location', 'breeding', 'messaging'];
        $normalized = [];

        foreach ($allowedTypes as $type) {
            $normalized[$type] = !empty($data[$type]);
        }

        // Les consentements légaux restent obligatoires
        if (!$normalized['cgu'] || !$normalized['privacy']) {
            Response::error('Les consentements CGU et confidentialité sont obligatoires', 400);
        }

        $consentService = new ConsentService();
        $ipAddress = $_SERVER['REMOTE_ADDR'] ?? null;
        $userAgent = $_SERVER['HTTP_USER_AGENT'] ?? null;

        if (!$consentService->recordConsents($userId, $normalized, $ipAddress, $userAgent)) {
            Response::error('Erreur lors de la mise à jour des consentements', 500);
        }

        Response::success($normalized, 'Préférences RGPD mises à jour');
    }

    /**
     * Statistiques de base pour l'utilisateur courant
     * GET /api/users/stats
     */
    public function getStats() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        $subscriptionService = new SubscriptionService();
        $check = $subscriptionService->checkAction($userId, 'see_statistics');
        if (!$check['allowed']) {
            Response::error(
                $check['error']['message'] ?? 'Fonctionnalité Premium',
                403,
                [
                    'upgrade_message' => $check['error']['upgrade_message'] ?? 'Passez Premium pour accéder aux statistiques détaillées.',
                    'upgrade_action' => $check['upgrade_action'] ?? 'upgrade_to_premium',
                ]
            );
        }

        // Cache avec TTL court (3 minutes) car les stats changent modérément
        $cacheKey = CacheKeyBuilder::userStats($userId);
        
        $stats = CacheService::remember($cacheKey, function() use ($userId) {
            return $this->calculateStats($userId);
        }, 'user_stats');
        
        Response::success($stats);
    }
    
    /**
     * Calcule les statistiques utilisateur (méthode séparée pour le cache)
     */
    private function calculateStats($userId) {
        $views = $this->db->fetchOne(
            "SELECT COUNT(*) as total 
             FROM pet_views 
             WHERE viewed_user_id = ?",
            [$userId]
        )['total'] ?? 0;

        $likes = $this->db->fetchOne(
            "SELECT COUNT(*) as total 
             FROM likes 
             WHERE to_user_id = ? AND is_liked = 1",
            [$userId]
        )['total'] ?? 0;

        $matches = $this->db->fetchOne(
            "SELECT COUNT(*) as total 
             FROM matches 
             WHERE (user1_id = ? OR user2_id = ?) AND is_active = 1",
            [$userId, $userId]
        )['total'] ?? 0;

        $sentMessages = $this->db->fetchOne(
            "SELECT COUNT(*) as total 
             FROM messages 
             WHERE sender_user_id = ?",
            [$userId]
        )['total'] ?? 0;

        $receivedMessages = $this->db->fetchOne(
            "SELECT COUNT(*) as total 
             FROM messages m
             JOIN conversations c ON m.conversation_id = c.id
             JOIN matches mt ON c.match_id = mt.id
             WHERE m.sender_user_id != ? 
               AND (mt.user1_id = ? OR mt.user2_id = ?)",
            [$userId, $userId, $userId]
        )['total'] ?? 0;

        return [
            'profile_views' => (int)$views,
            'likes_received' => (int)$likes,
            'active_matches' => (int)$matches,
            'messages_sent' => (int)$sentMessages,
            'messages_received' => (int)$receivedMessages,
        ];
    }

    /**
     * Désactivation du compte de l'utilisateur courant (suppression logique)
     * DELETE /api/users/profile
     */
    /**
     * Supprime le compte utilisateur (RGPD - Droit à l'oubli)
     * DELETE /api/users/me
     */
    public function deleteAccount() { 
        try {
            require_once __DIR__ . '/../core/SecurityService.php';
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $data = json_decode(file_get_contents('php://input'), true);
            if (empty($data['confirm']) || $data['confirm'] !== 'DELETE_MY_ACCOUNT') {
                Response::error('Confirmation requise. Envoyez {"confirm": "DELETE_MY_ACCOUNT"}', 400);
            }
            
            Logger::info('UserController: Suppression de compte demandée', ['user_id' => $userId]);
            
            $this->db->beginTransaction();
            try {
                $pets = $this->db->fetchAll("SELECT id FROM pets WHERE user_id = ?", [$userId]);
                $petIds = array_column($pets, 'id');

                // Anonymiser les messages envoyés par l'utilisateur (schéma : message_text, sender_user_id)
                $senderColumn = $this->db->columnExists('messages', 'sender_user_id') ? 'sender_user_id' : 'sender_id';
                $contentColumn = $this->db->columnExists('messages', 'message_text') ? 'message_text' : 'content';
                $this->db->query("UPDATE messages SET {$senderColumn} = NULL, {$contentColumn} = '[Message supprimé]' WHERE {$senderColumn} = ?", [$userId]);

                $this->db->query("DELETE FROM likes WHERE user_id = ?", [$userId]);

                // Supprimer les matches (conversations et messages liés sont supprimés en CASCADE)
                if (!empty($petIds)) {
                    $placeholders = implode(',', array_fill(0, count($petIds), '?'));
                    $params = array_merge($petIds, $petIds);
                    $this->db->query("DELETE FROM matches WHERE pet1_id IN ({$placeholders}) OR pet2_id IN ({$placeholders})", $params);
                }

                $this->db->query("DELETE FROM notifications WHERE user_id = ?", [$userId]);
                $this->db->query("DELETE FROM walk_history WHERE user_id = ?", [$userId]);
                $this->db->query("DELETE FROM walk_statuses WHERE user_id = ?", [$userId]);
                $this->db->query("DELETE FROM user_consents WHERE user_id = ?", [$userId]);
                $this->db->query("DELETE FROM user_settings WHERE user_id = ?", [$userId]);
                $this->db->query("DELETE FROM locations WHERE user_id = ?", [$userId]);

                // Supprimer les images disque et en BDD (schéma : pet_images.image_url), puis les animaux
                $uploadsBase = realpath(__DIR__ . '/../public') ?: (__DIR__ . '/../public');
                foreach ($pets as $pet) {
                    $images = $this->db->fetchAll("SELECT image_url FROM pet_images WHERE pet_id = ?", [$pet['id']]);
                    foreach ($images as $image) {
                        $path = $uploadsBase . (strpos($image['image_url'] ?? '', '/') === 0 ? $image['image_url'] : '/' . ($image['image_url'] ?? ''));
                        if ($path !== $uploadsBase && file_exists($path)) {
                            @unlink($path);
                        }
                    }
                    $this->db->query("DELETE FROM pet_images WHERE pet_id = ?", [$pet['id']]);
                    $this->db->query("DELETE FROM pets WHERE id = ?", [$pet['id']]);
                }

                $this->db->query("DELETE FROM users WHERE id = ?", [$userId]);
                
                $this->db->commit();
                Logger::info('UserController: Compte supprimé avec succès', ['user_id' => $userId]);
                Response::success(['message' => 'Compte supprimé avec succès']);
            } catch (\Exception $e) {
                $this->db->rollBack();
                throw $e;
            }
        } catch (\Exception $e) {
            Logger::error('UserController: Erreur suppression compte', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Exporte les données personnelles (RGPD)
     * GET /api/users/me/export
     */
    public function exportData() {
        try {
            require_once __DIR__ . '/../core/SecurityService.php';
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $user = $this->db->fetchOne("SELECT * FROM users WHERE id = ?", [$userId]);
            $pets = $this->db->fetchAll("SELECT * FROM pets WHERE user_id = ?", [$userId]);
            $senderColumn = $this->db->columnExists('messages', 'sender_user_id') ? 'sender_user_id' : 'sender_id';
            $messages = $this->db->fetchAll("SELECT * FROM messages WHERE {$senderColumn} = ?", [$userId]);
            $likes = $this->db->fetchAll("SELECT * FROM likes WHERE user_id = ?", [$userId]);
            $matches = $this->db->fetchAll(
                "SELECT * FROM matches WHERE pet1_id IN (SELECT id FROM pets WHERE user_id = ?) OR pet2_id IN (SELECT id FROM pets WHERE user_id = ?)",
                [$userId, $userId]
            );
            $walks = $this->db->fetchAll("SELECT * FROM walk_history WHERE user_id = ?", [$userId]);
            $settings = $this->db->fetchOne("SELECT * FROM user_settings WHERE user_id = ?", [$userId]);
            
            $export = [
                'user' => $user,
                'pets' => $pets,
                'messages' => $messages,
                'likes' => $likes,
                'matches' => $matches,
                'walks' => $walks,
                'settings' => $settings,
                'exported_at' => date('c')
            ];
            
            unset($export['user']['password_hash']);
            
            Logger::info('UserController: Export de données demandé', ['user_id' => $userId]);
            
            header('Content-Type: application/json');
            header('Content-Disposition: attachment; filename="inwoof-export-' . date('Y-m-d') . '.json"');
            echo json_encode($export, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);
            exit;
        } catch (\Exception $e) {
            Logger::error('UserController: Erreur export données', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e);
        }
    }
}

