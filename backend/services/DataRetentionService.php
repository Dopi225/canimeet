<?php
/**
 * Service de rétention et purge des données RGPD
 * 
 * Ce service gère la suppression automatique des données selon les politiques de rétention :
 * - Comptes inactifs (après 3 ans d'inactivité)
 * - Messages après blocage (suppression immédiate)
 * - Données de comptes supprimés (après période de rétention légale)
 */

class DataRetentionService {
    private $db;
    private $auditService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Purge les comptes inactifs (3 ans sans activité)
     * 
     * @return array Statistiques de purge
     */
    public function purgeInactiveAccounts() {
        try {
            // Comptes inactifs depuis plus de 3 ans
            $cutoffDate = date('Y-m-d H:i:s', strtotime('-3 years'));
            
            $inactiveUsers = $this->db->fetchAll(
                "SELECT id, email, first_name, last_name, created_at, last_activity_at 
                 FROM users 
                 WHERE is_active = 1 
                   AND (last_activity_at IS NULL OR last_activity_at < ?)
                   AND created_at < ?",
                [$cutoffDate, $cutoffDate]
            );

            $purgedCount = 0;
            $this->db->getConnection()->beginTransaction();

            foreach ($inactiveUsers as $user) {
                // Marquer le compte comme supprimé
                $this->db->query(
                    "UPDATE users 
                     SET is_active = 0, 
                         account_deleted_at = NOW(),
                         data_retention_until = DATE_ADD(NOW(), INTERVAL 3 YEAR)
                     WHERE id = ?",
                    [$user['id']]
                );

                // Journaliser la purge
                $this->auditService->log('account_purged_inactive', [
                    'user_id' => $user['id'],
                    'reason' => 'inactive_3_years',
                    'last_activity' => $user['last_activity_at']
                ]);

                $purgedCount++;
            }

            $this->db->getConnection()->commit();

            Logger::info("Inactive accounts purged", [
                'count' => $purgedCount
            ]);

            return [
                'success' => true,
                'purged_count' => $purgedCount,
                'cutoff_date' => $cutoffDate
            ];
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to purge inactive accounts", [
                'error' => $e->getMessage()
            ]);
            return [
                'success' => false,
                'error' => $e->getMessage()
            ];
        }
    }

    /**
     * Supprime les messages après un blocage
     * 
     * @param int $userId ID de l'utilisateur qui bloque
     * @param int $blockedUserId ID de l'utilisateur bloqué
     * @return bool
     */
    public function deleteMessagesAfterBlock($userId, $blockedUserId) {
        try {
            // 🔥 FIX : Ne pas démarrer de transaction si on est déjà dans une transaction
            $needsTransaction = !$this->db->getConnection()->inTransaction();
            if ($needsTransaction) {
                $this->db->getConnection()->beginTransaction();
            }

            // Trouver toutes les conversations entre les deux utilisateurs
            $conversations = $this->db->fetchAll(
                "SELECT c.id 
                 FROM conversations c
                 JOIN matches m ON c.match_id = m.id
                 WHERE (m.user1_id = ? AND m.user2_id = ?) 
                    OR (m.user1_id = ? AND m.user2_id = ?)",
                [$userId, $blockedUserId, $blockedUserId, $userId]
            );

            foreach ($conversations as $conv) {
                // Marquer les messages comme supprimés (soft delete pour audit)
                $this->db->query(
                    "UPDATE messages 
                     SET deleted_after_block = 1, 
                         deleted_at = NOW()
                     WHERE conversation_id = ? 
                       AND deleted_after_block = 0",
                    [$conv['id']]
                );
            }

            // Journaliser
            $this->auditService->log('messages_deleted_after_block', [
                'user_id' => $userId,
                'blocked_user_id' => $blockedUserId,
                'conversations_count' => count($conversations)
            ], $userId);

            // 🔥 FIX : Commit seulement si c'est cette méthode qui a démarré la transaction
            if ($needsTransaction) {
                $this->db->getConnection()->commit();
            }

            Logger::info("Messages deleted after block", [
                'user_id' => $userId,
                'blocked_user_id' => $blockedUserId
            ]);

            return true;
        } catch (Exception $e) {
            // 🔥 FIX : Rollback seulement si c'est cette méthode qui a démarré la transaction
            if ($needsTransaction && $this->db->getConnection()->inTransaction()) {
                $this->db->getConnection()->rollBack();
            }
            Logger::error("Failed to delete messages after block", [
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Purge définitive des données après période de rétention
     * 
     * @return array Statistiques
     */
    public function purgeExpiredData() {
        try {
            $this->db->getConnection()->beginTransaction();

            // Comptes marqués pour suppression avec période de rétention expirée
            $expiredAccounts = $this->db->fetchAll(
                "SELECT id FROM users 
                 WHERE account_deleted_at IS NOT NULL 
                   AND data_retention_until IS NOT NULL
                   AND data_retention_until < NOW()"
            );

            $purgedCount = 0;
            foreach ($expiredAccounts as $account) {
                $this->purgeUserData($account['id']);
                $purgedCount++;
            }

            // Messages supprimés après blocage (conservés 1 an pour audit)
            $this->db->query(
                "DELETE FROM messages 
                 WHERE deleted_after_block = 1 
                   AND deleted_at IS NOT NULL
                   AND deleted_at < DATE_SUB(NOW(), INTERVAL 1 YEAR)"
            );

            $this->db->getConnection()->commit();

            Logger::info("Expired data purged", [
                'accounts_purged' => $purgedCount
            ]);

            return [
                'success' => true,
                'accounts_purged' => $purgedCount
            ];
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to purge expired data", [
                'error' => $e->getMessage()
            ]);
            return [
                'success' => false,
                'error' => $e->getMessage()
            ];
        }
    }

    /**
     * Purge toutes les données d'un utilisateur (conformité RGPD)
     * 
     * @param int $userId ID de l'utilisateur
     * @return bool
     */
    private function purgeUserData($userId) {
        try {
            // Les contraintes CASCADE supprimeront automatiquement :
            // - pets, matches, conversations, messages, likes, etc.
            
            // Supprimer les données spécifiques
            $this->db->query("DELETE FROM user_consents WHERE user_id = ?", [$userId]);
            $this->db->query("DELETE FROM user_settings WHERE user_id = ?", [$userId]);
            $this->db->query("DELETE FROM locations WHERE user_id = ?", [$userId]);
            $this->db->query("DELETE FROM blocks WHERE blocker_user_id = ? OR blocked_user_id = ?", [$userId, $userId]);
            $this->db->query("DELETE FROM reports WHERE reporter_user_id = ? OR reported_user_id = ?", [$userId, $userId]);
            
            // Supprimer l'utilisateur (CASCADE supprimera le reste)
            $this->db->query("DELETE FROM users WHERE id = ?", [$userId]);

            // Journaliser
            $this->auditService->log('user_data_purged', [
                'user_id' => $userId,
                'reason' => 'retention_period_expired'
            ]);

            Logger::info("User data purged", ['user_id' => $userId]);
            return true;
        } catch (Exception $e) {
            Logger::error("Failed to purge user data", [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Met à jour last_activity_at pour un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return bool
     */
    public function updateLastActivity($userId) {
        try {
            $this->db->query(
                "UPDATE users SET last_activity_at = NOW() WHERE id = ?",
                [$userId]
            );
            return true;
        } catch (Exception $e) {
            Logger::error("Failed to update last activity", [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}

