<?php

require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../services/AuditService.php';

class LikeController {
    private $db;
    private $matchingService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->matchingService = new MatchingService();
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

    /**
     * Réponse d’erreur Premium au format attendu par le frontend (sans fuite de data).
     */
    private function premiumForbidden($message, $upgradeMessage = null) {
        http_response_code(403);
        header('Content-Type: application/json; charset=utf-8');
        echo json_encode([
            'success' => false,
            'error' => $message,
            'upgrade_message' => $upgradeMessage,
            'upgrade_action' => 'upgrade_to_premium',
        ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        exit;
    }

    public function like() {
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
        
        if (!isset($data['to_pet_id'])) {
            Response::error('to_pet_id is required', 400);
        }
        
        // Validation du to_pet_id
        $toPetId = filter_var($data['to_pet_id'], FILTER_VALIDATE_INT);
        if ($toPetId === false || $toPetId <= 0) {
            Response::error('to_pet_id must be a positive integer', 400);
        }
        
        // 🔥 NOUVEAU : Validation et normalisation du paramètre 'source' (walk, map, matching)
        $source = null;
        if (isset($data['source']) && !empty($data['source'])) {
            $allowedSources = ['walk', 'map', 'matching'];
            $source = in_array($data['source'], $allowedSources) ? $data['source'] : null;
        }
        
        // 🔥 NOUVEAU : Validation et normalisation du paramètre 'like_type' (deferred, realtime)
        // 'deferred' = like différé (sans balade, intention, non intrusif)
        // 'realtime' = like temps réel (avec balade, consentement actif, match instantané)
        $likeType = 'realtime'; // Par défaut : temps réel (comportement actuel)
        if (isset($data['like_type']) && !empty($data['like_type'])) {
            $allowedLikeTypes = ['deferred', 'realtime'];
            if (in_array($data['like_type'], $allowedLikeTypes)) {
                $likeType = $data['like_type'];
            }
        }
        
        // Vérification des limites d'abonnement
        require_once __DIR__ . '/../services/SubscriptionService.php';
        $subscriptionService = new SubscriptionService();
        
        // Vérifier limite de swipes (un swipe = un like ou pass)
        $swipeCheck = $subscriptionService->checkAction($userId, 'swipe');
        if (!$swipeCheck['allowed']) {
            Response::error($swipeCheck['error']['message'], 429, [
                'upgrade_message' => $swipeCheck['error']['upgrade_message'] ?? null,
                'upgrade_action' => $swipeCheck['upgrade_action'] ?? null,
            ]);
        }
        
        // Si c'est un like (is_liked = true), vérifier aussi la limite de likes
        if (($data['is_liked'] ?? true) === true) {
            $likeCheck = $subscriptionService->checkAction($userId, 'like');
            if (!$likeCheck['allowed']) {
                Response::error($likeCheck['error']['message'], 429, [
                    'upgrade_message' => $likeCheck['error']['upgrade_message'] ?? null,
                    'upgrade_action' => $likeCheck['upgrade_action'] ?? null,
                ]);
            }
        }

        // Préconditions matching garanties par Middleware::requireMatchingReady
        $activePetId = $GLOBALS['current_active_pet_id'] ?? null;
        if (!$activePetId) {
            Response::error([
                'message' => 'Aucun animal actif. Activez un profil animal avant de liker.',
                'action' => 'select_active_pet',
                'action_label' => 'Choisir un animal actif',
                'action_url' => '/pets'
            ], 409);
        }
        $fromPet = ['id' => (int)$activePetId];
        $toPet = $this->db->fetchOne("SELECT id, user_id FROM pets WHERE id = ? AND is_active = 1", [$toPetId]);
        
        if (!$toPet) {
            Response::error('Pet not found', 404);
        }

        // Vérifier si l'utilisateur est bloqué
        if (BlockController::isBlocked($userId, $toPet['user_id'])) {
            Response::error('Cannot like pet from blocked user', 403);
        }

        if ($fromPet['id'] == $toPetId) {
            Response::error('Cannot like your own pet', 400);
        }

        // Démarrage transaction pour atomicité DB + event outbox
        require_once __DIR__ . '/../services/EventOutboxService.php';
        require_once __DIR__ . '/../services/HotdeckService.php';
        
        $this->db->beginTransaction();
        
        try {
            // Vérifier si le like existe déjà (idempotence)
            $existingLike = $this->db->fetchOne(
                "SELECT id, from_pet_id, to_pet_id, is_liked FROM likes WHERE from_pet_id = ? AND to_pet_id = ?",
                [$fromPet['id'], $toPetId]
            );

            $likeId = null;
            $isNewLike = false;
            
            if ($existingLike) {
                // Like existe déjà - idempotence: mettre à jour si nécessaire
                // 🔥 NOUVEAU : Mettre à jour aussi le source et like_type si fournis
                $updateFields = ['is_liked = ?'];
                $updateParams = [$data['is_liked'] ?? true];
                
                if ($source !== null) {
                    $updateFields[] = 'source = ?';
                    $updateParams[] = $source;
                }
                
                // 🔥 NOUVEAU : Mettre à jour like_type si fourni (vérifier si colonne existe)
                try {
                    // Vérifier si la colonne like_type existe
                    $columns = $this->db->fetchAll("SHOW COLUMNS FROM likes LIKE 'like_type'");
                    if (!empty($columns)) {
                        $updateFields[] = 'like_type = ?';
                        $updateParams[] = $likeType;
                    }
                } catch (Exception $e) {
                    // Colonne n'existe pas encore, ignorer
                }
                
                $updateParams[] = $existingLike['id'];
                $this->db->query(
                    "UPDATE likes SET " . implode(', ', $updateFields) . " WHERE id = ?",
                    $updateParams
                );
                $likeId = $existingLike['id'];
            } else {
                // Créer le like
                try {
                    // 🔥 NOUVEAU : Inclure le champ source et like_type dans l'insertion (si colonne existe)
                    $insertFields = ['from_pet_id', 'to_pet_id', 'from_user_id', 'to_user_id', 'is_liked'];
                    $insertValues = ['?', '?', '?', '?', '?'];
                    $insertParams = [$fromPet['id'], $toPetId, $userId, $toPet['user_id'], $data['is_liked'] ?? true];
                    
                    if ($source !== null) {
                        $insertFields[] = 'source';
                        $insertValues[] = '?';
                        $insertParams[] = $source;
                    }
                    
                    // Vérifier si la colonne like_type existe
                    try {
                        $columns = $this->db->fetchAll("SHOW COLUMNS FROM likes LIKE 'like_type'");
                        if (!empty($columns)) {
                            $insertFields[] = 'like_type';
                            $insertValues[] = '?';
                            $insertParams[] = $likeType;
                        }
                    } catch (Exception $e) {
                        // Colonne n'existe pas encore, ignorer
                    }
                    
                    $this->db->query(
                        "INSERT INTO likes (" . implode(', ', $insertFields) . ") 
                         VALUES (" . implode(', ', $insertValues) . ")",
                        $insertParams
                    );
                    $likeId = $this->db->lastInsertId();
                    $isNewLike = true;
                } catch (PDOException $e) {
                    // 🔥 FIX CRITIQUE : Gestion idempotence renforcée
                    // Si duplicate key (contrainte unique), récupérer le like existant
                    if ($e->getCode() === '23000' || strpos($e->getMessage(), 'Duplicate entry') !== false) {
                        $existingLike = $this->db->fetchOne(
                            "SELECT id, from_pet_id, to_pet_id, is_liked FROM likes WHERE from_pet_id = ? AND to_pet_id = ?",
                            [$fromPet['id'], $toPetId]
                        );
                        if ($existingLike) {
                            // 🔥 FIX : Mettre à jour le like existant si nécessaire
                            // 🔥 NOUVEAU : Mettre à jour aussi le source et like_type si fournis
                            $updateFields = ['is_liked = ?'];
                            $updateParams = [$data['is_liked'] ?? true];
                            
                            if ($source !== null) {
                                $updateFields[] = 'source = ?';
                                $updateParams[] = $source;
                            }
                            
                            // Vérifier si la colonne like_type existe
                            try {
                                $columns = $this->db->fetchAll("SHOW COLUMNS FROM likes LIKE 'like_type'");
                                if (!empty($columns)) {
                                    $updateFields[] = 'like_type = ?';
                                    $updateParams[] = $likeType;
                                }
                            } catch (Exception $e) {
                                // Colonne n'existe pas encore, ignorer
                            }
                            
                            $updateParams[] = $existingLike['id'];
                            $this->db->query(
                                "UPDATE likes SET " . implode(', ', $updateFields) . " WHERE id = ?",
                                $updateParams
                            );
                            $likeId = $existingLike['id'];
                            $isNewLike = false;
                        } else {
                            // Si on ne trouve pas le like malgré l'erreur duplicate, logger et continuer
                            Logger::warning('LikeController::like - Duplicate key but like not found', [
                                'from_pet_id' => $fromPet['id'],
                                'to_pet_id' => $toPetId,
                                'error' => $e->getMessage()
                            ]);
                            throw $e; // Re-lancer l'erreur pour rollback
                        }
                    } else {
                        throw $e; // Autre erreur, re-lancer
                    }
                }
            }
            
            // Écrire dans event outbox (même transaction - atomicité garantie)
            EventOutboxService::publish('like', $fromPet['id'], [
                'like_id' => $likeId,
                'from_pet_id' => $fromPet['id'],
                'to_pet_id' => $toPetId,
                'from_user_id' => $userId,
                'to_user_id' => $toPet['user_id'],
                'is_liked' => $data['is_liked'] ?? true,
                'is_new' => $isNewLike,
                'source' => $source, // 🔥 NOUVEAU : Inclure la source du like
                'like_type' => $likeType // 🔥 NOUVEAU : Inclure le type de like
            ]);
            
            // Valider la transaction
            $this->db->commit();
            
            // Incrémenter les compteurs de limites (après commit réussi)
            if ($isNewLike || ($existingLike && ($existingLike['is_liked'] != ($data['is_liked'] ?? true)))) {
                $subscriptionService->incrementDailyCount($userId, 'swipes');
                if (($data['is_liked'] ?? true) === true) {
                    $subscriptionService->incrementDailyCount($userId, 'likes');
                }
            }

            try {
                (new AuditService())->log('like', [
                    'from_pet_id' => $fromPet['id'],
                    'to_pet_id' => $toPetId,
                    'to_user_id' => $toPet['user_id'],
                    'is_liked' => (bool)($data['is_liked'] ?? true),
                ], $userId);
            } catch (Exception $e) {
                // Ne pas faire échouer le like
            }
            
            // 🔥 NOUVEAU : Créer une notification spéciale si le like vient de la balade/carte
            // Seulement pour les nouveaux likes (pas les passes) et si source = 'walk' ou 'map'
            // Pour les likes différés, notification plus douce
            if ($isNewLike && ($data['is_liked'] ?? true) === true && in_array($source, ['walk', 'map'])) {
                $notificationType = $likeType === 'deferred' ? 'like_deferred' : 'like';
                $fromPetInfo = $this->db->fetchOne("SELECT name, profile_picture_url FROM pets WHERE id = ?", [$fromPet['id']]);
                $fromUserInfo = $this->db->fetchOne("SELECT first_name FROM users WHERE id = ?", [$userId]);
                
                $sourceLabel = $source === 'walk' ? 'balade' : 'carte';
                
                // 🔥 NOUVEAU : Message différent selon le type de like
                if ($likeType === 'deferred') {
                    $message = "{$fromUserInfo['first_name']} s'intéresse à votre profil ! 💝";
                    $title = '💝 Intérêt enregistré';
                } else {
                    $message = "{$fromUserInfo['first_name']} vous a liké depuis la {$sourceLabel} ! 🚶❤️";
                    $title = '❤️ Nouveau like depuis la ' . $sourceLabel;
                }
                
                // Créer la notification pour l'utilisateur qui a reçu le like
                // 🔥 NOTE : related_like_id peut ne pas exister dans la table, on l'omet si nécessaire
                try {
                    $this->db->query(
                        "INSERT INTO notifications (user_id, type, title, message, related_like_id) 
                         VALUES (?, ?, ?, ?, ?)",
                        [
                            $toPet['user_id'],
                            $notificationType,
                            $title,
                            $message,
                            $likeId
                        ]
                    );
                } catch (Exception $e) {
                    // Si related_like_id n'existe pas, créer sans ce champ
                    $this->db->query(
                        "INSERT INTO notifications (user_id, type, title, message) 
                         VALUES (?, ?, ?, ?)",
                        [
                            $toPet['user_id'],
                            $notificationType,
                            $title,
                            $message
                        ]
                    );
                }
                $notificationId = $this->db->lastInsertId();
                
                // Invalider le cache des notifications
                CacheService::invalidateNotifications($toPet['user_id']);
                
                // Émettre événement temps réel pour la notification
                $realtimeService = RealtimeService::getInstance();
                $notification = $this->db->fetchOne(
                    "SELECT id, user_id, type, title, message, is_read, created_at 
                     FROM notifications WHERE id = ?", 
                    [$notificationId]
                );
                if ($notification) {
                    $notification['is_read'] = (bool)$notification['is_read'];
                    $realtimeService->emit($toPet['user_id'], 'notification_created', ['notification' => $notification]);
                }
            }
            
            // Invalider hotdeck cache (après commit)
            HotdeckService::invalidateHotdeck($userId);
            
        } catch (Exception $e) {
            // Rollback en cas d'erreur
            $this->db->rollBack();
            Logger::error('Failed to process like', [
                'from_pet_id' => $fromPet['id'],
                'to_pet_id' => $toPetId,
                'error' => $e->getMessage()
            ]);
            throw $e;
        }
        
        // Émettre événements temps réel (hors transaction, via outbox worker)
        // Les événements seront traités par EventOutboxService::processPending()

        // 🔥 NOUVEAU : Vérifier si c'est un match (like mutuel)
        // IMPORTANT : Les likes différés ne créent PAS de match instantané
        // Le match sera créé plus tard quand les deux utilisateurs seront en balade
        $mutualLike = $this->db->fetchOne(
            "SELECT id, from_pet_id, to_pet_id, is_liked FROM likes 
             WHERE from_pet_id = ? AND to_pet_id = ? AND is_liked = 1",
            [$toPetId, $fromPet['id']]
        );

        // Invalider le cache des matches potentiels pour cet animal
        CacheService::invalidatePotentialMatches($fromPet['id']);
        
        // Invalider aussi les likes envoyés
        CacheService::invalidateLikes($userId, $fromPet['id']);

        $matchData = null;
        $isMatch = false;

        // 🔥 NOUVEAU : Créer un match uniquement si :
        // 1. Like mutuel existe
        // 2. C'est un like (pas un pass)
        // 3. C'est un like temps réel (pas différé) OU les deux likes sont temps réel
        if ($mutualLike && ($data['is_liked'] ?? true)) {
            // Vérifier le type de like mutuel (si colonne existe)
            $mutualLikeType = 'realtime'; // Par défaut
            try {
                $columns = $this->db->fetchAll("SHOW COLUMNS FROM likes LIKE 'like_type'");
                if (!empty($columns)) {
                    $mutualLikeData = $this->db->fetchOne(
                        "SELECT like_type FROM likes WHERE id = ?",
                        [$mutualLike['id']]
                    );
                    if ($mutualLikeData && isset($mutualLikeData['like_type'])) {
                        $mutualLikeType = $mutualLikeData['like_type'] ?? 'realtime';
                    }
                }
            } catch (Exception $e) {
                // Colonne n'existe pas, utiliser 'realtime' par défaut
            }
            
            // 🔥 NOUVEAU : Match uniquement si les deux likes sont temps réel
            // Les likes différés ne créent pas de match instantané
            if ($likeType === 'realtime' && $mutualLikeType === 'realtime') {
                $isMatch = true;
                
                // Calculer la distance pour le score de compatibilité
                $userLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                    [$userId]
                );
                $otherLocation = $this->db->fetchOne(
                    "SELECT latitude, longitude FROM locations WHERE user_id = ?",
                    [$toPet['user_id']]
                );
                
                $distanceKm = null;
                if ($userLocation && $otherLocation && 
                    isset($userLocation['latitude'], $userLocation['longitude']) &&
                    isset($otherLocation['latitude'], $otherLocation['longitude'])) {
                    require_once __DIR__ . '/../utils/Geo.php';
                    $distanceKm = haversineDistanceKm(
                        (float)$userLocation['latitude'],
                        (float)$userLocation['longitude'],
                        (float)$otherLocation['latitude'],
                        (float)$otherLocation['longitude']
                    );
                }
                
                // Vérifier si le match existe déjà
                $existingMatch = $this->db->fetchOne(
                    "SELECT id, pet1_id, pet2_id FROM matches 
                     WHERE (pet1_id = ? AND pet2_id = ?) OR (pet1_id = ? AND pet2_id = ?)",
                    [$fromPet['id'], $toPetId, $toPetId, $fromPet['id']]
                );

                if (!$existingMatch) {
                    // Calculer le score de compatibilité avec la distance
                    $compatibilityScore = $this->matchingService->calculateCompatibility($fromPet['id'], $toPetId, $distanceKm);
                    
                    // Créer le match avec match_date (date actuelle)
                    $this->db->query(
                        "INSERT INTO matches (pet1_id, pet2_id, user1_id, user2_id, compatibility_score, match_date, is_active) 
                         VALUES (?, ?, ?, ?, ?, NOW(), 1)",
                        [$fromPet['id'], $toPetId, $userId, $toPet['user_id'], $compatibilityScore]
                    );

                    $matchId = $this->db->lastInsertId();

                    try {
                        $audit = new AuditService();
                        $audit->log('match_created', ['match_id' => $matchId, 'other_user_id' => $toPet['user_id']], $userId);
                        $audit->log('match_created', ['match_id' => $matchId, 'other_user_id' => $userId], $toPet['user_id']);
                    } catch (Exception $e) {
                        // Ne pas faire échouer le match
                    }

                    // Créer la conversation
                    $conversationResult = $this->db->query(
                        "INSERT INTO conversations (match_id) VALUES (?)",
                        [$matchId]
                    );
                    $conversationId = $this->db->lastInsertId();
                    
                    // Invalider le cache des matches pour les deux utilisateurs
                    CacheService::invalidateMatches($userId);
                    CacheService::invalidateMatches($toPet['user_id']);
                    CacheService::invalidateMatch($matchId);
                    
                    // Écrire événement match dans outbox (atomicité)
                    EventOutboxService::publish('match', $matchId, [
                        'match_id' => $matchId,
                        'conversation_id' => $conversationId,
                        'user1_id' => $userId,
                        'user2_id' => $toPet['user_id'],
                        'pet1_id' => $fromPet['id'],
                        'pet2_id' => $toPetId
                    ]);
                    
                    // Émettre événement temps réel (sera aussi fait par outbox worker)
                    $realtimeService = RealtimeService::getInstance();
                    $realtimeService->emitToUsers(
                        [$userId, $toPet['user_id']],
                        'match_created',
                        [
                            'match_id' => $matchId,
                            'conversation_id' => $conversationId,
                            'user1_id' => $userId,
                            'user2_id' => $toPet['user_id']
                        ]
                    );
                    
                    // Récupérer les noms des animaux pour les notifications
                    $fromPetInfo = $this->db->fetchOne("SELECT name FROM pets WHERE id = ?", [$fromPet['id']]);
                    $toPetInfo = $this->db->fetchOne("SELECT name FROM pets WHERE id = ?", [$toPetId]);
                    
                    // Créer des notifications pour les deux utilisateurs
                    // Notification pour l'utilisateur qui a liké (celui qui a déclenché le match)
                    $this->db->query(
                        "INSERT INTO notifications (user_id, type, title, message, related_match_id, related_conversation_id) 
                         VALUES (?, 'match', ?, ?, ?, ?)",
                        [
                            $userId,
                            '🎉 Nouveau match !',
                            "Vous avez un nouveau match avec {$toPetInfo['name']} !",
                            $matchId,
                            $conversationId
                        ]
                    );
                    $notificationId1 = $this->db->lastInsertId();
                    
                    // Notification pour l'autre utilisateur
                    $this->db->query(
                        "INSERT INTO notifications (user_id, type, title, message, related_match_id, related_conversation_id) 
                         VALUES (?, 'match', ?, ?, ?, ?)",
                        [
                            $toPet['user_id'],
                            '🎉 Nouveau match !',
                            "Vous avez un nouveau match avec {$fromPetInfo['name']} !",
                            $matchId,
                            $conversationId
                        ]
                    );
                    $notificationId2 = $this->db->lastInsertId();
                    
                    // Invalider le cache des notifications pour les deux utilisateurs
                    CacheService::invalidateNotifications($userId);
                    CacheService::invalidateNotifications($toPet['user_id']);
                    
                    // Émettre des événements en temps réel pour les notifications
                    $realtimeService = RealtimeService::getInstance();
                    $notification1 = $this->db->fetchOne(
                        "SELECT id, user_id, type, title, message, related_match_id, 
                                related_conversation_id, related_activity_id, is_read, created_at 
                         FROM notifications WHERE id = ?", 
                        [$notificationId1]
                    );
                    $notification2 = $this->db->fetchOne(
                        "SELECT id, user_id, type, title, message, related_match_id, 
                                related_conversation_id, related_activity_id, is_read, created_at 
                         FROM notifications WHERE id = ?", 
                        [$notificationId2]
                    );
                    
                    // Convertir is_read en booléen
                    $notification1['is_read'] = (bool)$notification1['is_read'];
                    $notification2['is_read'] = (bool)$notification2['is_read'];
                    
                    $realtimeService->emit($userId, 'notification_created', ['notification' => $notification1]);
                    $realtimeService->emit($toPet['user_id'], 'notification_created', ['notification' => $notification2]);

                    $matchData = [
                        'match_id' => $matchId,
                        'conversation_id' => $conversationId,
                        'compatibility_score' => $compatibilityScore
                    ];
                    
                } else {
                    $matchData = [
                        'match_id' => $existingMatch['id'],
                        'already_matched' => true
                    ];
                }
            } else {
                // 🔥 NOUVEAU : Like différé - pas de match instantané
                // Le match sera créé plus tard quand les deux utilisateurs seront en balade
                $isMatch = false;
                $matchData = null;
            }
        }

        // Récupérer le prochain profil disponible (après avoir invalidé le cache)
        // IMPORTANT: On force le refresh pour éviter d'utiliser un cache obsolète
        // Cela garantit que les animaux swipés ne réapparaîtront pas
        $nextProfilesResult = $this->matchingService->findPotentialMatches($fromPet['id'], 1, 0, null, null, true);
        // Gérer la structure avec métadonnées : { pets: [...], metadata: {...} }
        $nextProfiles = is_array($nextProfilesResult) && isset($nextProfilesResult['pets']) 
            ? $nextProfilesResult['pets'] 
            : (is_array($nextProfilesResult) ? $nextProfilesResult : []);
        $nextProfile = !empty($nextProfiles) ? $nextProfiles[0] : null;
        
        // Double vérification : s'assurer que le prochain profil n'est pas celui qu'on vient de swiper
        if ($nextProfile && $nextProfile['id'] == $toPetId) {
            // Si c'est le cas, récupérer le suivant
            $nextProfilesResult = $this->matchingService->findPotentialMatches($fromPet['id'], 2, 0, null, null, true);
            $nextProfiles = is_array($nextProfilesResult) && isset($nextProfilesResult['pets']) 
                ? $nextProfilesResult['pets'] 
                : (is_array($nextProfilesResult) ? $nextProfilesResult : []);
            $nextProfile = null;
            foreach ($nextProfiles as $profile) {
                if ($profile['id'] != $toPetId) {
                    $nextProfile = $profile;
                    break;
                }
            }
        }

        // Construire la réponse
        $responseData = [
            'liked' => true,
            'match' => $isMatch,
            'action' => ($data['is_liked'] ?? true) ? 'like' : 'pass'
        ];

        if ($matchData) {
            $responseData = array_merge($responseData, $matchData);
        }

        if ($nextProfile) {
            $responseData['next_profile'] = $nextProfile;
            $responseData['has_more'] = true;
        } else {
            $responseData['next_profile'] = null;
            $responseData['has_more'] = false;
            $responseData['empty'] = true;
        }

        // 🔥 ANALYTICS 4 : Collecte silencieuse (après succès)
        try {
            require_once __DIR__ . '/../services/AnalyticsService.php';
            $analytics = new AnalyticsService();
            $analytics->trackAction($userId, 'like');

            // ============================================================
            // PHASE 1 – Tracking produit
            // ============================================================
            // Events demandés:
            // - likes_sent
            // - matches_created
            if (defined('PHASE_1') && PHASE_1 === true) {
                if (($data['is_liked'] ?? true) === true) {
                    $analytics->trackAction($userId, 'likes_sent');
                }
                // match créé seulement si nouveau match (pas already_matched)
                if (!empty($isMatch) && !empty($matchData) && empty($matchData['already_matched'])) {
                    $analytics->trackAction($userId, 'matches_created');
                }
            }
        } catch (Exception $e) {
            // Ignorer silencieusement
        }

        if ($isMatch && $matchData) {
            Response::success($responseData, 'Match créé ! 🎉');
        } else {
            Response::success($responseData, $isMatch ? 'Déjà en match' : 'Action enregistrée');
        }
    }

    public function getLikes() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // ✅ Sécurité: les likes reçus (qui m’a liké) sont une option Premium → aucune fuite de données
        require_once __DIR__ . '/../services/SubscriptionService.php';
        $subscriptionService = new SubscriptionService();
        $isPremiumUser = $subscriptionService->isPremium($userId);
        if (!$isPremiumUser) {
            $this->premiumForbidden(
                'Accès Premium requis',
                'Premium permet de voir qui vous a liké, pour répondre plus vite aux bons profils.'
            );
        }

        $page = $_GET['page'] ?? 1;
        $limit = $_GET['limit'] ?? 20;
        $offset = ($page - 1) * $limit;

        // Cache avec TTL court (3 secondes) pour les likes reçus
        $cacheKey = CacheKeyBuilder::likesReceived($userId, $page, $limit);
        
        $result = CacheService::remember($cacheKey, function() use ($userId, $page, $limit, $offset) {
        // Exclure les likes des utilisateurs bloqués
        $blockedUserIds = BlockController::getBlockedUserIds($userId);
        $whereClause = "l.to_user_id = ? AND l.is_liked = 1";
        $params = [$userId];
        
        if (!empty($blockedUserIds)) {
            $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
            $whereClause .= " AND l.from_user_id NOT IN ($placeholders)";
            $params = array_merge($params, $blockedUserIds);
        }
        
        // Likes reçus
        $receivedLikes = $this->db->fetchAll(
            "SELECT l.*, 
                    p.id as pet_id, p.name as pet_name, p.profile_picture_url as pet_picture,
                    u.first_name, u.last_name
             FROM likes l
             JOIN pets p ON l.from_pet_id = p.id
             JOIN users u ON l.from_user_id = u.id
             WHERE $whereClause
             ORDER BY l.created_at DESC
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM likes WHERE to_user_id = ? AND is_liked = 1",
            [$userId]
        )['total'];

            return ['data' => $receivedLikes, 'total' => $total];
        }, 'likes_received');
        
        Response::paginated($result['data'], $page, $limit, $result['total']);
    }

    /**
     * Récupère les likes envoyés par l'utilisateur (les chiens qu'il a likés)
     */
    public function getSentLikes() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }

        // Récupérer l'animal actif pour le matching (is_matching_active = 1)
        // Un seul animal actif à la fois
        $fromPet = $this->db->fetchOne(
            "SELECT id FROM pets 
             WHERE user_id = ? AND is_active = 1 
             AND COALESCE(is_matching_active, 0) = 1
             ORDER BY created_at ASC 
             LIMIT 1",
            [$userId]
        );
        
        // Si aucun animal n'est marqué comme actif, prendre le premier animal de l'utilisateur
        if (!$fromPet) {
            $fromPet = $this->db->fetchOne(
                "SELECT id FROM pets 
                 WHERE user_id = ? AND is_active = 1 
                 ORDER BY created_at ASC 
                 LIMIT 1",
                [$userId]
            );
        }

        if (!$fromPet) {
            Response::error('Aucun animal trouvé. Créez d\'abord un profil animal.', 404);
        }

        $page = $_GET['page'] ?? 1;
        $limit = $_GET['limit'] ?? 20;
        $offset = ($page - 1) * $limit;

        // Cache avec TTL court (3 secondes) pour les likes envoyés
        $cacheKey = CacheKeyBuilder::likesSent($fromPet['id'], $page, $limit);
        
        $result = CacheService::remember($cacheKey, function() use ($fromPet, $userId, $page, $limit, $offset) {
        // Exclure les likes des utilisateurs bloqués
        $blockedUserIds = BlockController::getBlockedUserIds($userId);
        $whereClause = "l.from_pet_id = ? AND l.is_liked = 1";
        $params = [$fromPet['id']];
        
        if (!empty($blockedUserIds)) {
            $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
            $whereClause .= " AND l.to_user_id NOT IN ($placeholders)";
            $params = array_merge($params, $blockedUserIds);
        }
        
        // Likes envoyés (les chiens que l'utilisateur a likés)
        // 🔥 NOUVEAU : Inclure like_type pour distinguer intérêts (deferred) et likes temps réel (realtime)
        $sentLikes = $this->db->fetchAll(
            "SELECT l.*, 
                    COALESCE(l.like_type, 'realtime') as like_type,
                    p.id as pet_id, p.name as pet_name, p.type, p.gender, p.breed, p.age, 
                    p.profile_picture_url as pet_picture,
                    u.id as owner_id, u.first_name, u.last_name, u.city as owner_city
             FROM likes l
             JOIN pets p ON l.to_pet_id = p.id
             JOIN users u ON l.to_user_id = u.id
             WHERE $whereClause
             ORDER BY l.created_at DESC
             LIMIT ? OFFSET ?",
            array_merge($params, [$limit, $offset])
        );

        // Ajouter les images pour chaque animal liké
        foreach ($sentLikes as &$like) {
            $images = $this->db->fetchAll(
                "SELECT id, pet_id, image_url, is_primary, created_at 
                 FROM pet_images 
                 WHERE pet_id = ? 
                 ORDER BY is_primary DESC, created_at ASC",
                [$like['pet_id']]
            );
            
            // Convertir les booléens des images
            foreach ($images as &$img) {
                $img['is_primary'] = (bool)$img['is_primary'];
            }
            unset($img);
            
            // Définir profile_picture_url depuis l'image principale ou la première image
            if (!empty($images)) {
                $primaryImage = null;
                foreach ($images as $img) {
                    if ($img['is_primary']) {
                        $primaryImage = $img;
                        break;
                    }
                }
                if (!$primaryImage) {
                    $primaryImage = $images[0];
                }
                $like['pet_picture'] = $primaryImage['image_url'];
            }
        }
        unset($like);

        $total = $this->db->fetchOne(
            "SELECT COUNT(*) as total FROM likes WHERE from_pet_id = ? AND is_liked = 1",
            [$fromPet['id']]
        )['total'];

            return ['data' => $sentLikes, 'total' => $total];
        }, 'likes_sent');
        
        Response::paginated($result['data'], $page, $limit, $result['total']);
    }
}

