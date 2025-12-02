<?php

class ModerationService {
    private $db;
    private $auditService;

    // Liste de mots interdits (insultes, violence, etc.)
    private $bannedWords = [
        // Insultes courantes
        'connard', 'salope', 'pute', 'fdp', 'pd', 'enculé', 'fils de pute',
        'merde', 'putain', 'bordel', 'con', 'conne', 'salaud', 'salope',
        // Violence
        'tuer', 'mort', 'violence', 'agresser', 'frapper', 'battre',
        // Contenus sexuels inappropriés
        'sexe', 'baiser', 'niquer', 'foutre', 'branlette', 'masturbation',
        // Harcèlement
        'harceler', 'menacer', 'intimider', 'stalker',
    ];

    // Patterns de détection
    private $patterns = [
        'spam' => [
            '/http[s]?:\/\/[^\s]+/i', // URLs
            '/[A-Z]{10,}/', // TROP DE MAJUSCULES
            '/.{100,}/', // Messages très longs
        ],
        'harassment' => [
            '/\b(tu es|vous êtes|tu es un|vous êtes un).*(con|idiot|débile|stupide)/i',
        ],
    ];

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Analyse un message pour détecter les contenus inappropriés
     * 
     * @param string $messageText Le texte du message
     * @param int $userId L'ID de l'utilisateur qui envoie le message
     * @return array ['is_flagged' => bool, 'reason' => string, 'severity' => 'low'|'medium'|'high']
     */
    public function analyzeMessage($messageText, $userId) {
        if (empty($messageText)) {
            return ['is_flagged' => false, 'reason' => null, 'severity' => null];
        }

        $messageTextLower = mb_strtolower($messageText, 'UTF-8');
        $reasons = [];
        $maxSeverity = 'low';

        // Vérifier les mots interdits
        foreach ($this->bannedWords as $word) {
            if (strpos($messageTextLower, $word) !== false) {
                $reasons[] = "Mot interdit détecté";
                $maxSeverity = 'high';
            }
        }

        // Vérifier les patterns de spam
        foreach ($this->patterns['spam'] as $pattern) {
            if (preg_match($pattern, $messageText)) {
                $reasons[] = "Contenu suspecté de spam";
                if ($maxSeverity === 'low') {
                    $maxSeverity = 'medium';
                }
            }
        }

        // Vérifier les patterns de harcèlement
        foreach ($this->patterns['harassment'] as $pattern) {
            if (preg_match($pattern, $messageText)) {
                $reasons[] = "Harcèlement potentiel détecté";
                $maxSeverity = 'high';
            }
        }

        // Vérifier la répétition excessive (spam)
        if (preg_match('/(.{1,10})\1{4,}/', $messageText)) {
            $reasons[] = "Répétition excessive détectée";
            if ($maxSeverity === 'low') {
                $maxSeverity = 'medium';
            }
        }

        $isFlagged = !empty($reasons);

        if ($isFlagged) {
            // Enregistrer la violation
            $this->recordViolation($userId, 'message', $messageText, implode(', ', $reasons), $maxSeverity);
        }

        return [
            'is_flagged' => $isFlagged,
            'reason' => $isFlagged ? implode(', ', $reasons) : null,
            'severity' => $maxSeverity
        ];
    }

    /**
     * Enregistre une violation de modération
     */
    private function recordViolation($userId, $type, $content, $reason, $severity) {
        try {
            // Vérifier le nombre de violations récentes
            $recentViolations = $this->db->fetchOne(
                "SELECT COUNT(*) as count 
                 FROM moderation_violations 
                 WHERE user_id = ? 
                   AND created_at > DATE_SUB(NOW(), INTERVAL 30 DAY)
                   AND severity IN ('high', 'medium')",
                [$userId]
            )['count'] ?? 0;

            // Enregistrer la violation
            $this->db->query(
                "INSERT INTO moderation_violations (user_id, type, content, reason, severity) 
                 VALUES (?, ?, ?, ?, ?)",
                [$userId, $type, substr($content, 0, 500), $reason, $severity]
            );

            // Vérifier si suspension automatique nécessaire
            $warningCount = $this->getWarningCount($userId);
            
            if ($severity === 'high' || $warningCount >= 3) {
                $this->handleAutomaticSuspension($userId, $reason);
            } elseif ($severity === 'medium' && $warningCount >= 2) {
                $this->addWarning($userId, $reason);
            } else {
                $this->addWarning($userId, $reason);
            }

            // Audit log
            $this->auditService->log('moderation_violation', [
                'user_id' => $userId,
                'type' => $type,
                'reason' => $reason,
                'severity' => $severity,
                'warning_count' => $warningCount
            ], $userId);

            Logger::warning("Moderation violation detected", [
                'user_id' => $userId,
                'type' => $type,
                'reason' => $reason,
                'severity' => $severity
            ]);
        } catch (Exception $e) {
            Logger::error("Failed to record moderation violation", [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }
    }

    /**
     * Ajoute un avertissement à un utilisateur
     */
    private function addWarning($userId, $reason) {
        try {
            $this->db->query(
                "INSERT INTO user_warnings (user_id, reason, created_at) 
                 VALUES (?, ?, NOW())",
                [$userId, $reason]
            );

            // Mettre à jour le compteur d'avertissements
            $warningCount = $this->getWarningCount($userId);
            
            $this->db->query(
                "UPDATE users SET warning_count = ? WHERE id = ?",
                [$warningCount, $userId]
            );
        } catch (Exception $e) {
            Logger::error("Failed to add warning", [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }
    }

    /**
     * Gère la suspension automatique
     */
    private function handleAutomaticSuspension($userId, $reason) {
        try {
            $this->db->getConnection()->beginTransaction();

            // Suspendre le compte
            $this->db->query(
                "UPDATE users 
                 SET is_suspended = 1, 
                     suspended_until = DATE_ADD(NOW(), INTERVAL 7 DAY),
                     suspension_reason = ?
                 WHERE id = ?",
                [$reason, $userId]
            );

            // Désactiver tous les matches actifs
            $this->db->query(
                "UPDATE matches 
                 SET is_active = 0 
                 WHERE (user1_id = ? OR user2_id = ?) AND is_active = 1",
                [$userId, $userId]
            );

            $this->db->getConnection()->commit();

            Logger::warning("User automatically suspended", [
                'user_id' => $userId,
                'reason' => $reason
            ]);

            $this->auditService->log('user_auto_suspended', [
                'user_id' => $userId,
                'reason' => $reason
            ], $userId);
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to suspend user automatically", [
                'error' => $e->getMessage(),
                'user_id' => $userId
            ]);
        }
    }

    /**
     * Récupère le nombre d'avertissements d'un utilisateur
     */
    public function getWarningCount($userId) {
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count 
             FROM user_warnings 
             WHERE user_id = ? 
               AND created_at > DATE_SUB(NOW(), INTERVAL 90 DAY)",
            [$userId]
        );
        return (int)($result['count'] ?? 0);
    }

    /**
     * Vérifie si un utilisateur est suspendu
     */
    public function isUserSuspended($userId) {
        $user = $this->db->fetchOne(
            "SELECT is_suspended, suspended_until 
             FROM users 
             WHERE id = ?",
            [$userId]
        );

        if (!$user) {
            return false;
        }

        if (!$user['is_suspended']) {
            return false;
        }

        // Vérifier si la suspension a expiré
        if ($user['suspended_until'] && strtotime($user['suspended_until']) < time()) {
            // Réactiver automatiquement
            $this->db->query(
                "UPDATE users 
                 SET is_suspended = 0, suspended_until = NULL, suspension_reason = NULL 
                 WHERE id = ?",
                [$userId]
            );
            return false;
        }

        return true;
    }

    /**
     * Vérifie si un utilisateur est banni
     */
    public function isUserBanned($userId) {
        $user = $this->db->fetchOne(
            "SELECT is_banned FROM users WHERE id = ?",
            [$userId]
        );
        return $user && $user['is_banned'] == 1;
    }
}

