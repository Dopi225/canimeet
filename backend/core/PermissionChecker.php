<?php

/**
 * Service de vérification des permissions
 * Vérifie que l'utilisateur a le droit d'accéder ou de modifier une ressource
 */
class PermissionChecker {
    private $db;

    public function __construct() {
        $this->db = Database::getInstance();
    }

    /**
     * Vérifie qu'un utilisateur est propriétaire d'un animal
     */
    public function checkPetOwnership($userId, $petId) {
        $pet = $this->db->fetchOne(
            "SELECT user_id FROM pets WHERE id = ?",
            [(int)$petId]
        );

        if (!$pet) {
            return false;
        }

        return (int)$pet['user_id'] === (int)$userId;
    }

    /**
     * Vérifie qu'un utilisateur fait partie d'une conversation
     */
    public function checkConversationAccess($userId, $conversationId) {
        $conversation = $this->db->fetchOne(
            "SELECT m.user1_id, m.user2_id 
             FROM conversations c
             JOIN matches m ON c.match_id = m.id
             WHERE c.id = ? AND (m.user1_id = ? OR m.user2_id = ?)",
            [(int)$conversationId, (int)$userId, (int)$userId]
        );

        return $conversation !== false;
    }

    /**
     * Vérifie qu'un utilisateur est propriétaire d'une activité
     */
    public function checkActivityOwnership($userId, $activityId) {
        $activity = $this->db->fetchOne(
            "SELECT organizer_user_id FROM activities WHERE id = ?",
            [(int)$activityId]
        );

        if (!$activity) {
            return false;
        }

        return (int)$activity['organizer_user_id'] === (int)$userId;
    }

    /**
     * Vérifie qu'un utilisateur a accès à une activité (propriétaire ou participant)
     */
    public function checkActivityAccess($userId, $activityId) {
        // Vérifier si propriétaire
        if ($this->checkActivityOwnership($userId, $activityId)) {
            return true;
        }

        // Vérifier si participant
        $participation = $this->db->fetchOne(
            "SELECT id FROM activity_participants 
             WHERE activity_id = ? AND user_id = ?",
            [(int)$activityId, (int)$userId]
        );

        return $participation !== false;
    }

    /**
     * Vérifie qu'un utilisateur fait partie d'un match
     */
    public function checkMatchAccess($userId, $matchId) {
        $match = $this->db->fetchOne(
            "SELECT id FROM matches 
             WHERE id = ? AND (user1_id = ? OR user2_id = ?) AND is_active = 1",
            [(int)$matchId, (int)$userId, (int)$userId]
        );

        return $match !== false;
    }

    /**
     * Vérifie qu'un utilisateur peut voir un autre utilisateur (pas bloqué)
     */
    public function canViewUser($viewerId, $targetUserId) {
        // Ne peut pas se voir soi-même (pas de sens)
        if ((int)$viewerId === (int)$targetUserId) {
            return true;
        }

        // Vérifier si bloqué
        $block = $this->db->fetchOne(
            "SELECT id FROM blocks 
             WHERE (blocker_user_id = ? AND blocked_user_id = ?) 
                OR (blocker_user_id = ? AND blocked_user_id = ?)",
            [(int)$viewerId, (int)$targetUserId, (int)$targetUserId, (int)$viewerId]
        );

        return $block === false;
    }

    /**
     * Vérifie qu'un utilisateur n'est pas suspendu ou banni
     */
    public function checkUserStatus($userId) {
        $user = $this->db->fetchOne(
            "SELECT is_active, is_suspended, is_banned, suspended_until 
             FROM users WHERE id = ?",
            [(int)$userId]
        );

        if (!$user) {
            return ['allowed' => false, 'reason' => 'User not found'];
        }

        if ($user['is_banned'] == 1) {
            return ['allowed' => false, 'reason' => 'Account is banned'];
        }

        if ($user['is_suspended'] == 1) {
            $suspendedUntil = $user['suspended_until'];
            if ($suspendedUntil && strtotime($suspendedUntil) > time()) {
                return [
                    'allowed' => false, 
                    'reason' => 'Account is suspended',
                    'suspended_until' => $suspendedUntil
                ];
            }
        }

        if ($user['is_active'] == 0) {
            return ['allowed' => false, 'reason' => 'Account is inactive'];
        }

        return ['allowed' => true];
    }
}

