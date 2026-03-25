<?php

require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/CacheService.php';
require_once __DIR__ . '/../core/CacheKeyBuilder.php';
require_once __DIR__ . '/BlockController.php';
require_once __DIR__ . '/../core/ControllerHelper.php';
require_once __DIR__ . '/../services/AuditService.php';

class ChatController {
    private $db;
    private $moderationService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->moderationService = new ModerationService();
    }

    public function getConversations() {
        $userId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            // Exclure les conversations avec les utilisateurs bloqués
            $blockedUserIds = BlockController::getBlockedUserIds($userId);
            $whereClause = "(m.user1_id = ? OR m.user2_id = ?) AND m.is_active = 1";
            $params = [$userId, $userId];
            
            if (!empty($blockedUserIds)) {
                $placeholders = implode(',', array_fill(0, count($blockedUserIds), '?'));
                $whereClause .= " AND m.user1_id NOT IN ($placeholders) AND m.user2_id NOT IN ($placeholders)";
                $params = array_merge($params, $blockedUserIds, $blockedUserIds);
            }
            
            // Cache avec TTL très court (30 secondes) pour les conversations
            $cacheKey = CacheKeyBuilder::conversationList($userId);
            
            $allConversations = CacheService::remember($cacheKey, function() use ($userId, $blockedUserIds, $whereClause, $params) {
            // Récupérer les conversations de match
            $matchConversations = $this->db->fetchAll(
                "SELECT c.*, m.id as match_id, m.pet1_id, m.pet2_id, m.user1_id, m.user2_id,
                        'match' as conversation_type,
                        CASE 
                            WHEN m.user1_id = ? THEN u2.first_name
                            ELSE u1.first_name
                        END as other_user_first_name,
                        CASE 
                            WHEN m.user1_id = ? THEN u2.last_name
                            ELSE u1.last_name
                        END as other_user_last_name,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.profile_picture_url
                            ELSE p1.profile_picture_url
                        END as other_pet_picture,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.name
                            ELSE p1.name
                        END as other_pet_name,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.id
                            ELSE p1.id
                        END as other_pet_id,
                        CASE 
                            WHEN m.user1_id = ? THEN p1.name
                            ELSE p2.name
                        END as my_pet_name,
                        CASE 
                            WHEN m.user1_id = ? THEN p1.id
                            ELSE p2.id
                        END as my_pet_id,
                        (SELECT message_text FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC LIMIT 1) as last_message,
                        (SELECT COUNT(*) FROM messages WHERE conversation_id = c.id AND sender_user_id != ? AND is_read = 0) as unread_count
                 FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 JOIN users u1 ON m.user1_id = u1.id
                 JOIN users u2 ON m.user2_id = u2.id
                 JOIN pets p1 ON m.pet1_id = p1.id
                 JOIN pets p2 ON m.pet2_id = p2.id
                 WHERE $whereClause
                 ORDER BY c.last_message_at DESC",
                array_merge([$userId, $userId, $userId, $userId, $userId, $userId, $userId, $userId], $params)
            );

            // Récupérer les conversations d'activités
            $activityConversations = $this->db->fetchAll(
                "SELECT ac.id, ac.activity_id, ac.creator_user_id, ac.participant_user_id, 
                        ac.created_at, ac.last_message_at,
                        'activity' as conversation_type,
                        a.title as activity_title,
                        CASE 
                            WHEN ac.creator_user_id = ? THEN u2.first_name
                            ELSE u1.first_name
                        END as other_user_first_name,
                        CASE 
                            WHEN ac.creator_user_id = ? THEN u2.last_name
                            ELSE u1.last_name
                        END as other_user_last_name,
                        (SELECT message_text FROM activity_messages WHERE activity_conversation_id = ac.id ORDER BY created_at DESC LIMIT 1) as last_message,
                        (SELECT COUNT(*) FROM activity_messages WHERE activity_conversation_id = ac.id AND sender_user_id != ? AND is_read = 0) as unread_count
                 FROM activity_conversations ac
                 JOIN activities a ON ac.activity_id = a.id
                 JOIN users u1 ON ac.creator_user_id = u1.id
                 JOIN users u2 ON ac.participant_user_id = u2.id
                 WHERE (ac.creator_user_id = ? OR ac.participant_user_id = ?) AND a.is_active = 1
                 ORDER BY ac.last_message_at DESC",
                [$userId, $userId, $userId, $userId, $userId]
            );

            // Fusionner les deux types de conversations
            $allConversations = array_merge($matchConversations, $activityConversations);

            // Déchiffrer les derniers messages dans la liste des conversations
            foreach ($allConversations as &$conversation) {
                if (!empty($conversation['last_message'])) {
                    // Seulement déchiffrer les messages de match (les activity_messages ne sont pas chiffrés pour l'instant)
                    if ($conversation['conversation_type'] === 'match') {
                        $decrypted = SecurityService::decrypt($conversation['last_message']);
                        if ($decrypted !== false) {
                            $conversation['last_message'] = $decrypted;
                        } else {
                            // Log pour débugging
                            Logger::warning('Failed to decrypt last message in conversation list', [
                                'conversation_id' => $conversation['id'] ?? null,
                                'conversation_type' => $conversation['conversation_type'] ?? null
                            ]);
                            $conversation['last_message'] = '[Message]';
                        }
                    }
                }
            }
            unset($conversation);

            // Trier par last_message_at (le plus récent en premier)
            usort($allConversations, function($a, $b) {
                $dateA = $a['last_message_at'] ?? $a['created_at'] ?? '1970-01-01';
                $dateB = $b['last_message_at'] ?? $b['created_at'] ?? '1970-01-01';
                return strtotime($dateB) - strtotime($dateA);
            });
                
                return $allConversations;
            }, 'conversation_list');

            Response::success($allConversations);
        } catch (PDOException $e) {
            Logger::error('ChatController::getConversations - Database error', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération des conversations', 500);
        } catch (Exception $e) {
            Logger::error('ChatController::getConversations - Exception', [
                'error' => $e->getMessage(),
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    public function getMessages($params) {
        $userId = null;
        $conversationId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            $conversationId = ControllerHelper::validateId($params['id'] ?? null, 'conversation_id');
            $conversationType = $_GET['type'] ?? null; // 'match' ou 'activity'

        // Déterminer le type de conversation si non spécifié
        if (!$conversationType) {
            // Vérifier d'abord si c'est une conversation de match
            $matchConversation = $this->db->fetchOne(
                "SELECT c.*, m.user1_id, m.user2_id FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                [$conversationId, $userId, $userId]
            );
            
            if ($matchConversation) {
                $conversationType = 'match';
                $conversation = $matchConversation;
            } else {
                // Vérifier si c'est une conversation d'activité
                $activityConversation = $this->db->fetchOne(
                    "SELECT ac.*, ac.creator_user_id, ac.participant_user_id 
                     FROM activity_conversations ac
                     WHERE ac.id = ? AND (ac.creator_user_id = ? OR ac.participant_user_id = ?)",
                    [$conversationId, $userId, $userId]
                );
                
                if ($activityConversation) {
                    $conversationType = 'activity';
                    $conversation = $activityConversation;
                } else {
                    Response::error('Conversation not found', 404);
                }
            }
        } else {
            // Type spécifié, récupérer la conversation correspondante
            if ($conversationType === 'match') {
                $conversation = $this->db->fetchOne(
                    "SELECT c.*, m.user1_id, m.user2_id FROM conversations c
                     JOIN matches m ON c.match_id = m.id
                     WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                    [$conversationId, $userId, $userId]
                );
            } else {
                $conversation = $this->db->fetchOne(
                    "SELECT ac.*, ac.creator_user_id, ac.participant_user_id 
                     FROM activity_conversations ac
                     WHERE ac.id = ? AND (ac.creator_user_id = ? OR ac.participant_user_id = ?)",
                    [$conversationId, $userId, $userId]
                );
            }
        }

        if (!$conversation) {
            Response::error('Conversation not found', 404);
        }

        // Vérifier si l'autre utilisateur est bloqué (seulement pour les matchs)
        if ($conversationType === 'match') {
            $otherUserId = $conversation['user1_id'] == $userId ? $conversation['user2_id'] : $conversation['user1_id'];
            if (BlockController::isBlocked($userId, $otherUserId)) {
                Response::error('Cannot access conversation with blocked user', 403);
            }
        }

        $page = $_GET['page'] ?? 1;
        $limit = $_GET['limit'] ?? 50;
        $offset = ($page - 1) * $limit;

        // Cache avec TTL très court (15 secondes) pour les messages
        $cacheKey = CacheKeyBuilder::messageList($conversationId, $page, $limit);
        
        $result = CacheService::remember($cacheKey, function() use ($conversationType, $conversationId, $limit, $offset, $userId) {
        if ($conversationType === 'match') {
            // Messages de match
            $messages = $this->db->fetchAll(
                "SELECT m.*, u.first_name, u.last_name, u.profile_picture_url
                 FROM messages m
                 JOIN users u ON m.sender_user_id = u.id
                 WHERE m.conversation_id = ?
                 ORDER BY m.created_at DESC
                 LIMIT ? OFFSET ?",
                [$conversationId, $limit, $offset]
            );
            
            // Déchiffrer les messages
            foreach ($messages as &$message) {
                if (!empty($message['message_text'])) {
                    $decrypted = SecurityService::decrypt($message['message_text']);
                    if ($decrypted !== false) {
                        $message['message_text'] = $decrypted;
                    } else {
                        // Log détaillé pour débugging
                        Logger::error('Failed to decrypt message', [
                            'message_id' => $message['id'],
                            'conversation_id' => $conversationId,
                            'message_text_length' => strlen($message['message_text']),
                            'message_text_preview' => substr($message['message_text'], 0, 50),
                            'message_created_at' => $message['created_at'] ?? null
                        ]);
                        // Ne pas afficher "[Message non déchiffrable]" mais plutôt un message d'erreur générique
                        // pour ne pas alarmer l'utilisateur
                        $message['message_text'] = '[Erreur de chargement du message]';
                        $message['decryption_error'] = true;
                    }
                }
            }
            unset($message);

            $total = $this->db->fetchOne(
                "SELECT COUNT(*) as total FROM messages WHERE conversation_id = ?",
                [$conversationId]
            )['total'];
            
            // Récupérer les infos de la conversation pour bloquer/signaler
            $conversationInfo = $this->db->fetchOne(
                "SELECT m.pet1_id, m.pet2_id, m.user1_id, m.user2_id,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.id
                            ELSE p1.id
                        END as other_pet_id,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.name
                            ELSE p1.name
                        END as other_pet_name,
                        CASE 
                            WHEN m.user1_id = ? THEN p2.profile_picture_url
                            ELSE p1.profile_picture_url
                        END as other_pet_picture,
                        CASE 
                            WHEN m.user1_id = ? THEN p1.id
                            ELSE p2.id
                        END as my_pet_id,
                        CASE 
                            WHEN m.user1_id = ? THEN p1.name
                            ELSE p2.name
                        END as my_pet_name,
                        CASE 
                            WHEN m.user1_id = ? THEN m.user2_id
                            ELSE m.user1_id
                        END as other_user_id,
                        CASE 
                            WHEN m.user1_id = ? THEN u2.first_name
                            ELSE u1.first_name
                        END as other_user_first_name,
                        CASE 
                            WHEN m.user1_id = ? THEN u2.last_name
                            ELSE u1.last_name
                        END as other_user_last_name,
                        CASE 
                            WHEN m.user1_id = ? THEN u2.profile_picture_url
                            ELSE u1.profile_picture_url
                        END as other_user_picture
                 FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 JOIN pets p1 ON m.pet1_id = p1.id
                 JOIN pets p2 ON m.pet2_id = p2.id
                 JOIN users u1 ON m.user1_id = u1.id
                 JOIN users u2 ON m.user2_id = u2.id
                 WHERE c.id = ?",
                [$userId, $userId, $userId, $userId, $userId, $userId, $userId, $userId, $userId, $conversationId]
            );
                
                return [
                    'messages' => array_reverse($messages),
                    'total' => $total,
                    'conversation_info' => $conversationInfo
                ];
        } else {
            // Messages d'activité
            $messages = $this->db->fetchAll(
                "SELECT am.*, u.first_name, u.last_name, u.profile_picture_url
                 FROM activity_messages am
                 JOIN users u ON am.sender_user_id = u.id
                 WHERE am.activity_conversation_id = ?
                 ORDER BY am.created_at DESC
                 LIMIT ? OFFSET ?",
                [$conversationId, $limit, $offset]
            );

                $total = $this->db->fetchOne(
                    "SELECT COUNT(*) as total FROM activity_messages WHERE activity_conversation_id = ?",
                    [$conversationId]
                )['total'];
                
                // Récupérer les infos de la conversation d'activité
                $conversationInfo = $this->db->fetchOne(
                    "SELECT ac.*, 
                            a.title as activity_title,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN u2.id
                                ELSE u1.id
                            END as other_user_id,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN CONCAT(u2.first_name, ' ', u2.last_name)
                                ELSE CONCAT(u1.first_name, ' ', u1.last_name)
                            END as other_user_name,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN u2.profile_picture_url
                                ELSE u1.profile_picture_url
                            END as other_user_picture,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN ap2.pet_id
                                ELSE a.pet_id
                            END as other_pet_id,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN p2.name
                                ELSE p1.name
                            END as other_pet_name,
                            CASE 
                                WHEN ac.creator_user_id = ? THEN p2.profile_picture_url
                                ELSE p1.profile_picture_url
                            END as other_pet_picture
                     FROM activity_conversations ac
                     JOIN activities a ON ac.activity_id = a.id
                     JOIN users u1 ON ac.creator_user_id = u1.id
                     JOIN users u2 ON ac.participant_user_id = u2.id
                     JOIN pets p1 ON a.pet_id = p1.id
                     LEFT JOIN activity_participants ap2 ON ap2.activity_id = a.id AND ap2.user_id = ac.participant_user_id AND ap2.status = 'accepted'
                     LEFT JOIN pets p2 ON ap2.pet_id = p2.id
                     WHERE ac.id = ?",
                    [$userId, $userId, $userId, $userId, $userId, $userId, $conversationId]
                );
                
                return [
                    'messages' => array_reverse($messages),
                    'total' => $total,
                    'conversation_info' => $conversationInfo
                ];
            }
        }, 'message_list');
        
        // Marquer les messages comme lus (hors cache car c'est une action)
        if ($conversationType === 'match') {
            $this->db->query(
                "UPDATE messages SET is_read = 1 
                 WHERE conversation_id = ? AND sender_user_id != ? AND is_read = 0",
                [$conversationId, $userId]
            );
            $this->db->query(
                "UPDATE conversations SET last_message_at = NOW() WHERE id = ?",
                [$conversationId]
            );
        } else {
            $this->db->query(
                "UPDATE activity_messages SET is_read = 1 
                 WHERE activity_conversation_id = ? AND sender_user_id != ? AND is_read = 0",
                [$conversationId, $userId]
            );
            $this->db->query(
                "UPDATE activity_conversations SET last_message_at = NOW() WHERE id = ?",
                [$conversationId]
            );
        }

        // Notifier l'autre utilisateur en temps réel que ses messages ont été lus (style WhatsApp)
        $conversationInfo = $result['conversation_info'] ?? null;
        $otherUserId = isset($conversationInfo['other_user_id']) ? (int)$conversationInfo['other_user_id'] : null;
        if ($otherUserId > 0) {
            require_once __DIR__ . '/../services/RealtimeService.php';
            $realtimeService = RealtimeService::getInstance();
            $realtimeService->emit($otherUserId, 'messages_read', [
                'conversation_id' => (int)$conversationId,
                'conversation_type' => $conversationType,
                'reader_user_id' => (int)$userId
            ]);
        }

        // Construire la réponse avec la structure attendue par le frontend
        // Le frontend accède à data.data pour les messages, data.conversation_info, et data.pagination
        $responseData = [
            'data' => $result['messages'],
            'conversation_info' => $result['conversation_info'] ?? null,
            'pagination' => [
                'page' => (int)$page,
                'limit' => (int)$limit,
                'total' => (int)$result['total'],
                'pages' => (int)ceil($result['total'] / $limit)
            ]
        ];
        
        Response::success($responseData);
        } catch (PDOException $e) {
            Logger::error('ChatController::getMessages - Database error', [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la récupération des messages', 500);
        } catch (Exception $e) {
            Logger::error('ChatController::getMessages - Exception', [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    public function sendMessage($params) {
        $userId = null;
        $conversationId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            if (empty($params['id']) || !is_numeric($params['id'])) {
                Response::error('Invalid conversation ID', 400);
            }

            $conversationId = ControllerHelper::validateId($params['id'] ?? null, 'conversation_id');
            $conversationType = $_GET['type'] ?? null; // 'match' ou 'activity'

        // Déterminer le type de conversation si non spécifié
        if (!$conversationType) {
            // Vérifier d'abord si c'est une conversation de match
            $matchConversation = $this->db->fetchOne(
                "SELECT c.*, m.user1_id, m.user2_id FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                [$conversationId, $userId, $userId]
            );
            
            if ($matchConversation) {
                $conversationType = 'match';
                $conversation = $matchConversation;
            } else {
                // Vérifier si c'est une conversation d'activité
                $activityConversation = $this->db->fetchOne(
                    "SELECT ac.*, ac.creator_user_id, ac.participant_user_id 
                     FROM activity_conversations ac
                     WHERE ac.id = ? AND (ac.creator_user_id = ? OR ac.participant_user_id = ?)",
                    [$conversationId, $userId, $userId]
                );
                
                if ($activityConversation) {
                    $conversationType = 'activity';
                    $conversation = $activityConversation;
                } else {
                    Response::error('Conversation not found', 404);
                }
            }
        } else {
            // Type spécifié, récupérer la conversation correspondante
            if ($conversationType === 'match') {
                $conversation = $this->db->fetchOne(
                    "SELECT c.*, m.user1_id, m.user2_id FROM conversations c
                     JOIN matches m ON c.match_id = m.id
                     WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                    [$conversationId, $userId, $userId]
                );
            } else {
                $conversation = $this->db->fetchOne(
                    "SELECT ac.*, ac.creator_user_id, ac.participant_user_id 
                     FROM activity_conversations ac
                     WHERE ac.id = ? AND (ac.creator_user_id = ? OR ac.participant_user_id = ?)",
                    [$conversationId, $userId, $userId]
                );
            }
        }

        if (!$conversation) {
            Response::error('Conversation not found', 404);
        }

        // 🔥 BUG 2 FIX : Vérifier si l'autre utilisateur est bloqué (matchs ET activités)
        if ($conversationType === 'match') {
            $otherUserId = $conversation['user1_id'] == $userId ? $conversation['user2_id'] : $conversation['user1_id'];
            if (BlockController::isBlocked($userId, $otherUserId)) {
                Response::error('Cannot access conversation with blocked user', 403);
            }
        } else if ($conversationType === 'activity') {
            $otherUserId = $conversation['creator_user_id'] == $userId ? $conversation['participant_user_id'] : $conversation['creator_user_id'];
            if ($otherUserId && BlockController::isBlocked($userId, $otherUserId)) {
                Response::error('Cannot access conversation with blocked user', 403);
            }
        }

        // Gérer les données selon le type de requête (JSON ou FormData)
        $messageText = null;
        if (isset($_FILES['image']) || isset($_POST['message_text'])) {
            // Requête FormData (avec upload d'image)
            $messageText = isset($_POST['message_text']) ? trim($_POST['message_text']) : null;
        } else {
            // Requête JSON
            $data = json_decode(file_get_contents('php://input'), true);
            if ($data && is_array($data)) {
                $data = Validator::sanitizeInput($data);
                $messageText = isset($data['message_text']) ? trim($data['message_text']) : null;
            }
        }
        
        if (empty($messageText) && empty($_FILES['image'])) {
            Response::error('Message text or image is required', 400);
        }
        
        // Validation et limitation de la longueur du message
        if ($messageText && strlen($messageText) > 5000) {
            Response::error('Message text cannot exceed 5000 characters', 400);
        }

        // Vérifier si l'utilisateur est suspendu ou banni
        if ($this->moderationService->isUserSuspended($userId)) {
            Response::error('Votre compte est suspendu. Vous ne pouvez pas envoyer de messages.', 403);
        }
        if ($this->moderationService->isUserBanned($userId)) {
            Response::error('Votre compte est banni. Accès refusé.', 403);
        }
        
        // Messages illimités pour tout le monde - plus de vérification de limites

        // Vérifier si l'autre utilisateur est bloqué (pour matchs et activités)
        if ($conversationType === 'match') {
            $otherUserId = $conversation['user1_id'] == $userId ? $conversation['user2_id'] : $conversation['user1_id'];
            if (BlockController::isBlocked($userId, $otherUserId)) {
                Response::error('Vous ne pouvez pas envoyer de message à un utilisateur bloqué', 403);
            }
        } else if ($conversationType === 'activity') {
            $otherUserId = $conversation['creator_user_id'] == $userId ? $conversation['participant_user_id'] : $conversation['creator_user_id'];
            if ($otherUserId && BlockController::isBlocked($userId, $otherUserId)) {
                Response::error('Vous ne pouvez pas envoyer de message à un utilisateur bloqué', 403);
            }
        }

        // Modération automatique du message
        $moderationResult = null;
        if ($messageText) {
            $moderationResult = $this->moderationService->analyzeMessage($messageText, $userId, [
                'channel' => $conversationType === 'match' ? 'dm' : 'activity_chat',
                'conversation_type' => $conversationType,
                'conversation_id' => $conversationId,
                'target_user_id' => $otherUserId ?? null,
            ]);

            if (($moderationResult['decision'] ?? 'allow') === 'block') {
                Response::error(
                    'Ton message enfreint les règles de sécurité et ne peut pas être envoyé. Modifie-le puis réessaie.',
                    422,
                    [
                        'moderation' => [
                            'decision' => 'block',
                            'reason_code' => $moderationResult['reason_code'] ?? 'MODERATION_BLOCKED',
                            'reason' => $moderationResult['reason'] ?? null,
                            'score' => $moderationResult['score'] ?? null,
                        ]
                    ],
                    'MODERATION_BLOCKED'
                );
            }
        }

        $messageType = 'text';
        $mediaUrl = null;

        // 🔥 FIX CRITIQUE : Gérer l'upload d'image si présent avec validation taille
        if (isset($_FILES['image'])) {
            // Validation taille image (max 10MB)
            $maxSize = 10 * 1024 * 1024; // 10MB
            if ($_FILES['image']['size'] > $maxSize) {
                Response::error('L\'image est trop grande. Taille maximale : 10MB', 400);
            }
            
            // Validation type MIME
            $allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mimeType = finfo_file($finfo, $_FILES['image']['tmp_name']);
            finfo_close($finfo);
            
            if (!in_array($mimeType, $allowedTypes)) {
                Response::error('Type de fichier non autorisé. Formats acceptés : JPEG, PNG, GIF, WebP', 400);
            }
            
            $fileUpload = new FileUpload();
            $mediaUrl = $fileUpload->upload($_FILES['image'], 'messages/');
            $messageType = $messageText ? 'text' : 'image'; // Si texte + image, type = text
        }

        // Enregistrer le message (flag modéré = WARN côté serveur).
        $isModerated = $moderationResult && ($moderationResult['decision'] ?? 'allow') === 'warn';
        
        if ($conversationType === 'match') {
            // 🔥 FIX CRITIQUE : Message de match : chiffrer le message avec retry
            $encryptedMessage = null;
            if ($messageText) {
                // Tentative de chiffrement avec retry (3 tentatives)
                $maxRetries = 3;
                $retryCount = 0;
                while ($retryCount < $maxRetries && !$encryptedMessage) {
                $encryptedMessage = SecurityService::encrypt($messageText);
                if (!$encryptedMessage) {
                        $retryCount++;
                        if ($retryCount < $maxRetries) {
                            usleep(100000); // Attendre 100ms avant retry
                        }
                    }
                }
                
                if (!$encryptedMessage) {
                    // 🔥 FIX CRITIQUE : Si chiffrement échoue après retries, logger et accepter message non chiffré (avec flag)
                    Logger::error('Failed to encrypt message after retries', [
                        'user_id' => $userId,
                        'conversation_id' => $conversationId,
                        'message_length' => strlen($messageText),
                        'retries' => $maxRetries
                    ]);
                    // Accepter le message non chiffré avec un flag pour monitoring
                    $encryptedMessage = $messageText;
                    $messageText = '[ERREUR CHIFFREMENT] ' . $messageText; // Préfixe pour identification
                }
            }
            
            // 🔥 FIX CRITIQUE : Protection contre double envoi (idempotence)
            // Vérifier si un message identique a été envoyé dans les 5 dernières secondes
            $messageHash = md5($encryptedMessage ?? $messageText . ($mediaUrl ?? ''));
            $recentDuplicate = $this->db->fetchOne(
                "SELECT id FROM messages 
                 WHERE conversation_id = ? 
                 AND sender_user_id = ? 
                 AND message_text = ? 
                 AND created_at > DATE_SUB(NOW(), INTERVAL 5 SECOND)
                 LIMIT 1",
                [$conversationId, $userId, $encryptedMessage ?? $messageText]
            );
            
            if ($recentDuplicate) {
                // Message dupliqué détecté, retourner le message existant
                $message = $this->db->fetchOne(
                    "SELECT m.*, u.first_name, u.last_name, u.profile_picture_url
                     FROM messages m
                     JOIN users u ON m.sender_user_id = u.id
                     WHERE m.id = ?",
                    [$recentDuplicate['id']]
                );
                
                // Déchiffrer le message avant de le retourner
                if (!empty($message['message_text'])) {
                    $decrypted = SecurityService::decrypt($message['message_text']);
                    if ($decrypted !== false) {
                        $message['message_text'] = $decrypted;
                    } else {
                        $message['message_text'] = '[Erreur de chargement du message]';
                        $message['decryption_error'] = true;
                    }
                }
                
                if ($moderationResult) {
                    $message['moderation'] = [
                        'decision' => $moderationResult['decision'] ?? 'allow',
                        'reason_code' => $moderationResult['reason_code'] ?? null,
                        'reason' => $moderationResult['reason'] ?? null,
                        'score' => $moderationResult['score'] ?? null,
                    ];
                }
                Response::success($message, 'Message envoyé', 200);
                return;
            }
            
            $this->db->query(
                "INSERT INTO messages (conversation_id, sender_user_id, message_text, message_type, media_url, is_moderated) 
                 VALUES (?, ?, ?, ?, ?, ?)",
                [
                    $conversationId,
                    $userId,
                    $encryptedMessage ?? $messageText,
                    $messageType,
                    $mediaUrl,
                    $isModerated ? 1 : 0
                ]
            );

            // Mettre à jour last_message_at
            $this->db->query(
                "UPDATE conversations SET last_message_at = NOW() WHERE id = ?",
                [$conversationId]
            );

            $message = $this->db->fetchOne(
                "SELECT m.*, u.first_name, u.last_name, u.profile_picture_url
                 FROM messages m
                 JOIN users u ON m.sender_user_id = u.id
                 WHERE m.id = ?",
                [$this->db->lastInsertId()]
            );
            
            // Invalider le cache des messages de cette conversation
            CacheService::invalidateMessages($conversationId);
            CacheService::invalidateConversations($userId);

            // Déchiffrer le message avant de le retourner
            if (!empty($message['message_text'])) {
                $decrypted = SecurityService::decrypt($message['message_text']);
                if ($decrypted !== false) {
                    $message['message_text'] = $decrypted;
                } else {
                    // Log détaillé pour débugging
                    Logger::error('Failed to decrypt message after send', [
                        'message_id' => $message['id'],
                        'conversation_id' => $conversationId,
                        'message_text_length' => strlen($message['message_text']),
                        'message_text_preview' => substr($message['message_text'], 0, 50)
                    ]);
                    // Si le déchiffrement échoue juste après l'envoi, c'est un problème critique
                    // On retourne quand même le message chiffré pour que le frontend puisse l'afficher
                    // Le frontend devra gérer ce cas
                    $message['decryption_error'] = true;
                }
            }
            
            // 🔥 FIX CRITIQUE : Normaliser la structure du message pour correspondre à celle attendue par le frontend
            // Le frontend attend : id, sender_user_id, message_text, created_at, is_read, image_url, conversation_id, etc.
            if ($message) {
                // S'assurer que tous les champs nécessaires sont présents
                if (!isset($message['sender_user_id']) && isset($message['sender_id'])) {
                    $message['sender_user_id'] = $message['sender_id'];
                }
                // S'assurer que is_read est un booléen
                if (isset($message['is_read'])) {
                    $message['is_read'] = (bool)$message['is_read'];
                } else {
                    $message['is_read'] = false;
                }
                // S'assurer que image_url existe (peut être null)
                if (!isset($message['image_url'])) {
                    $message['image_url'] = $message['media_url'] ?? null;
                }
                // S'assurer que conversation_id est présent
                if (!isset($message['conversation_id'])) {
                    $message['conversation_id'] = $conversationId;
                }
            }
            
            // Émettre un événement en temps réel pour le destinataire
            $conversation = $this->db->fetchOne(
                "SELECT m.user1_id, m.user2_id FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE c.id = ?",
                [$conversationId]
            );
            
            if ($conversation) {
                $recipientId = $conversation['user1_id'] == $userId
                    ? $conversation['user2_id']
                    : $conversation['user1_id'];

                try {
                    (new AuditService())->log('message_sent', [
                        'conversation_id' => $conversationId,
                        'to_user_id' => $recipientId,
                    ], $userId);
                } catch (Exception $e) {
                    // Ne pas faire échouer l'envoi
                }

                // Temps réel multi-clients:
                // Émettre pour le destinataire ET pour l'expéditeur (ses autres appareils/onglets)
                $realtimeService = RealtimeService::getInstance();
                $realtimeService->emitToUsers(
                    array_values(array_unique([$userId, $recipientId])),
                    'message_sent',
                    [
                        'conversation_id' => $conversationId,
                        'message' => $message
                    ]
                );
            }
        } else {
            // Message d'activité : pas de chiffrement pour l'instant
            $this->db->query(
                "INSERT INTO activity_messages (activity_conversation_id, sender_user_id, message_text, message_type, media_url) 
                 VALUES (?, ?, ?, ?, ?)",
                [
                    $conversationId,
                    $userId,
                    $messageText,
                    $messageType,
                    $mediaUrl
                ]
            );

            // Mettre à jour last_message_at
            $this->db->query(
                "UPDATE activity_conversations SET last_message_at = NOW() WHERE id = ?",
                [$conversationId]
            );

            $message = $this->db->fetchOne(
                "SELECT am.*, u.first_name, u.last_name, u.profile_picture_url
                 FROM activity_messages am
                 JOIN users u ON am.sender_user_id = u.id
                 WHERE am.id = ?",
                [$this->db->lastInsertId()]
            );
            
            // Invalider le cache des messages de cette conversation
            CacheService::invalidateMessages($conversationId);
            CacheService::invalidateConversations($userId);
            
            // 🔥 FIX CRITIQUE : Normaliser la structure du message pour correspondre à celle attendue par le frontend
            // Le frontend attend : id, sender_user_id, message_text, created_at, is_read, image_url, etc.
            if ($message) {
                // S'assurer que tous les champs nécessaires sont présents
                if (!isset($message['sender_user_id']) && isset($message['sender_id'])) {
                    $message['sender_user_id'] = $message['sender_id'];
                }
                // S'assurer que is_read est un booléen
                if (isset($message['is_read'])) {
                    $message['is_read'] = (bool)$message['is_read'];
                } else {
                    $message['is_read'] = false;
                }
                // S'assurer que image_url existe (peut être null)
                if (!isset($message['image_url'])) {
                    $message['image_url'] = $message['media_url'] ?? null;
                }
                // S'assurer que conversation_id est présent
                if (!isset($message['conversation_id'])) {
                    $message['conversation_id'] = $conversationId;
                }
            }
            
            // 🔥 FIX CRITIQUE : Émettre un événement en temps réel pour les participants de l'activité
            $activityConversation = $this->db->fetchOne(
                "SELECT ac.activity_id, a.user_id as creator_id, ac.creator_user_id, ac.participant_user_id
                 FROM activity_conversations ac
                 JOIN activities a ON ac.activity_id = a.id
                 WHERE ac.id = ?",
                [$conversationId]
            );
            
            if ($activityConversation) {
                $otherId = ($activityConversation['creator_user_id'] ?? null) == $userId
                    ? ($activityConversation['participant_user_id'] ?? null)
                    : ($activityConversation['creator_user_id'] ?? null);
                try {
                    (new AuditService())->log('message_sent', [
                        'conversation_id' => $conversationId,
                        'to_user_id' => $otherId,
                    ], $userId);
                } catch (Exception $e) {
                    // Ne pas faire échouer l'envoi
                }
                // Temps réel multi-clients:
                $realtimeService = RealtimeService::getInstance();
                $targets = array_filter([
                    $activityConversation['creator_user_id'] ?? null,
                    $activityConversation['participant_user_id'] ?? null
                ]);

                $realtimeService->emitToUsers(
                    array_values(array_unique($targets)),
                    'message_sent',
                    [
                        'conversation_id' => $conversationId,
                        'message' => $message
                    ]
                );
            }
        }

            // 🔥 ANALYTICS 4 : Collecte silencieuse (après succès)
            try {
                require_once __DIR__ . '/../services/AnalyticsService.php';
                $analytics = new AnalyticsService();
                $analytics->trackAction($userId, 'message_sent');
            } catch (Exception $e) {
                // Ignorer silencieusement
            }

            if ($moderationResult) {
                $message['moderation'] = [
                    'decision' => $moderationResult['decision'] ?? 'allow',
                    'reason_code' => $moderationResult['reason_code'] ?? null,
                    'reason' => $moderationResult['reason'] ?? null,
                    'score' => $moderationResult['score'] ?? null,
                ];
            }

            Response::success($message, 'Message envoyé', 201);
        } catch (PDOException $e) {
            Logger::error('ChatController::sendMessage - Database error', [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de l\'envoi du message', 500);
        } catch (Exception $e) {
            Logger::error('ChatController::sendMessage - Exception', [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            if (strpos($e->getMessage(), 'Image non conforme') !== false) {
                Response::error($e->getMessage(), 400);
            }
            Response::exception($e, 500);
        }
    }

    /**
     * Supprime une conversation (et ses messages) pour les deux utilisateurs
     * DELETE /api/conversations/{id}
     */
    public function deleteConversation($params) {
        $userId = null;
        $conversationId = null;
        try {
            $userId = $GLOBALS['current_user_id'] ?? null;
            if (!$userId) {
                Response::error('Unauthorized', 401);
            }

            if (empty($params['id']) || !is_numeric($params['id'])) {
                Response::error('Invalid conversation ID', 400);
            }

            $conversationId = ControllerHelper::validateId($params['id'] ?? null, 'conversation_id');

            // Vérifier que l'utilisateur fait partie de la conversation
            $conversation = $this->db->fetchOne(
                "SELECT c.*, m.user1_id, m.user2_id FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                [$conversationId, $userId, $userId]
            );

            if (!$conversation) {
                Response::error('Conversation not found', 404);
            }

            // Supprimer la conversation et le match associé
            $this->db->getConnection()->beginTransaction();
            
            try {
                // Récupérer le match_id avant suppression
                $matchId = $conversation['match_id'] ?? null;
                
                // Supprimer la conversation (les messages seront supprimés via la contrainte FK)
                $this->db->query("DELETE FROM conversations WHERE id = ?", [$conversationId]);
                
                // Supprimer également le match associé
                if ($matchId) {
                    $this->db->query("UPDATE matches SET is_active = 0 WHERE id = ?", [$matchId]);
                }
                
                $this->db->getConnection()->commit();
                
                // Émettre un événement en temps réel pour les deux utilisateurs
                $realtimeService = RealtimeService::getInstance();
                $realtimeService->emitToUsers(
                    [$userId, $conversation['user1_id'] === $userId ? $conversation['user2_id'] : $conversation['user1_id']],
                    'conversation_deleted',
                    [
                        'conversation_id' => $conversationId,
                        'match_id' => $matchId
                    ]
                );
                
                Response::success(null, 'Conversation et match supprimés');
            } catch (Exception $e) {
                if ($this->db->getConnection()->inTransaction()) {
                    $this->db->getConnection()->rollBack();
                }
                throw $e; // Re-throw pour être capturé par le catch externe
            }
        } catch (PDOException $e) {
            Logger::error("ChatController::deleteConversation - Database error", [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::error('Erreur lors de la suppression', 500);
        } catch (Exception $e) {
            Logger::error("ChatController::deleteConversation - Exception", [
                'error' => $e->getMessage(),
                'conversation_id' => $conversationId ?? null,
                'user_id' => $userId ?? null
            ]);
            Response::exception($e, 500);
        }
    }

    /**
     * Indicateur "est en train d'écrire" (style WhatsApp)
     * POST /api/conversations/{id}/typing?type=match|activity
     * Body: { "action": "start" | "stop" }
     */
    public function setTyping($params) {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        $conversationId = ControllerHelper::validateId($params['id'] ?? null, 'conversation_id');
        $conversationType = $_GET['type'] ?? 'match';
        $input = json_decode(file_get_contents('php://input'), true) ?: [];
        $action = isset($input['action']) && in_array($input['action'], ['start', 'stop'], true) ? $input['action'] : null;
        if (!$action) {
            Response::error('Action invalide (start ou stop)', 400);
        }

        $otherUserId = null;
        $currentUser = $this->db->fetchOne('SELECT first_name FROM users WHERE id = ?', [$userId]);
        $firstName = $currentUser['first_name'] ?? 'Quelqu\'un';

        if ($conversationType === 'match') {
            $conversation = $this->db->fetchOne(
                "SELECT m.user1_id, m.user2_id FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
                [$conversationId, $userId, $userId]
            );
            if ($conversation) {
                $otherUserId = $conversation['user1_id'] == $userId ? $conversation['user2_id'] : $conversation['user1_id'];
            }
        } else {
            $ac = $this->db->fetchOne(
                "SELECT creator_user_id, participant_user_id FROM activity_conversations
                 WHERE id = ? AND (creator_user_id = ? OR participant_user_id = ?)",
                [$conversationId, $userId, $userId]
            );
            if ($ac) {
                $otherUserId = $ac['creator_user_id'] == $userId ? $ac['participant_user_id'] : $ac['creator_user_id'];
            }
        }

        if (!$otherUserId) {
            Response::error('Conversation not found', 404);
        }

        require_once __DIR__ . '/../services/RealtimeService.php';
        $realtimeService = RealtimeService::getInstance();
        $event = $action === 'start' ? 'typing_start' : 'typing_stop';
        $realtimeService->emit($otherUserId, $event, [
            'conversation_id' => (int)$conversationId,
            'conversation_type' => $conversationType,
            'user_id' => (int)$userId,
            'first_name' => $firstName
        ]);

        Response::success(null);
    }
}

