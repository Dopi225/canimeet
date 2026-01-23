<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service pour gérer les signaux sociaux légers
 * 
 * Évite le piège du "moment gênant" IRL
 * Permet un signal de permission sans chat obligatoire
 */
class WalkSocialSignalsService {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Met à jour ou crée un signal social pour une balade
     * 
     * @param int $userId
     * @param int $petId
     * @param int|null $walkStatusId
     * @param bool $isOpenToChat
     * @param string $walkMood 'tranquille', 'sociable', 'sportif'
     * @return bool
     */
    public function updateSocialSignal($userId, $petId, $walkStatusId, $isOpenToChat = false, $walkMood = 'tranquille') {
        try {
            // Vérifier si un signal existe déjà
            $existing = $this->db->fetchOne(
                "SELECT id FROM walk_social_signals 
                 WHERE user_id = ? AND pet_id = ? AND walk_status_id = ?",
                [$userId, $petId, $walkStatusId]
            );

            if ($existing) {
                // Mettre à jour
                $this->db->query(
                    "UPDATE walk_social_signals SET
                        is_open_to_chat = ?,
                        walk_mood = ?,
                        updated_at = NOW()
                     WHERE id = ?",
                    [$isOpenToChat ? 1 : 0, $walkMood, $existing['id']]
                );
            } else {
                // Créer
                $this->db->query(
                    "INSERT INTO walk_social_signals 
                    (user_id, pet_id, walk_status_id, is_open_to_chat, walk_mood)
                    VALUES (?, ?, ?, ?, ?)",
                    [$userId, $petId, $walkStatusId, $isOpenToChat ? 1 : 0, $walkMood]
                );
            }

            return true;
        } catch (Exception $e) {
            Logger::error('WalkSocialSignalsService::updateSocialSignal - Erreur', [
                'user_id' => $userId,
                'pet_id' => $petId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Récupère les signaux sociaux pour une balade
     * 
     * @param int $userId
     * @param int $petId
     * @param int|null $walkStatusId
     * @return array|null
     */
    public function getSocialSignal($userId, $petId, $walkStatusId = null) {
        if ($walkStatusId) {
            return $this->db->fetchOne(
                "SELECT * FROM walk_social_signals 
                 WHERE user_id = ? AND pet_id = ? AND walk_status_id = ?",
                [$userId, $petId, $walkStatusId]
            );
        }
        
        // Récupérer le signal le plus récent
        return $this->db->fetchOne(
            "SELECT * FROM walk_social_signals 
             WHERE user_id = ? AND pet_id = ?
             ORDER BY updated_at DESC LIMIT 1",
            [$userId, $petId]
        );
    }

    /**
     * Récupère les signaux sociaux pour la carte (utilisateurs visibles)
     * 
     * @param array $userIds Liste des user_id à récupérer
     * @return array ['user_id_pet_id' => signal]
     */
    public function getSocialSignalsForUsers($userIds) {
        if (empty($userIds)) {
            return [];
        }

        $placeholders = implode(',', array_fill(0, count($userIds), '?'));
        $signals = $this->db->fetchAll(
            "SELECT s.*, ws.id as walk_status_id
             FROM walk_social_signals s
             JOIN walk_statuses ws ON s.walk_status_id = ws.id
             WHERE s.user_id IN ($placeholders)
               AND ws.status = 'walking_now'
             ORDER BY s.updated_at DESC",
            $userIds
        );

        $result = [];
        foreach ($signals as $signal) {
            $key = $signal['user_id'] . '_' . $signal['pet_id'];
            $result[$key] = [
                'is_open_to_chat' => (bool)$signal['is_open_to_chat'],
                'walk_mood' => $signal['walk_mood']
            ];
        }

        return $result;
    }
}
