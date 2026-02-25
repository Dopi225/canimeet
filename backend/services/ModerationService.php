<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/AuditService.php';

class ModerationService {
    private $db;
    private $auditService;
    private $config = [];

    // Jurons "généraux": jamais BLOCK à eux seuls.
    private $genericProfanity = [
        'merde',
        'putain',
        'bordel',
        'con',
        'conne',
        'chiant',
        'relou',
    ];

    // Insultes graves, plutôt en WARN sauf ciblage agressif.
    private $severeInsults = [
        'connard',
        'connasse',
        'encule',
        'enculee',
        'salope',
        'salaud',
        'fdp',
        'fils de pute',
        'batard',
    ];

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
        $this->config = $this->loadConfig();
    }

    private function loadConfig() {
        $warnThreshold = (int)($_ENV['MODERATION_WARN_THRESHOLD'] ?? 45);
        $blockThreshold = (int)($_ENV['MODERATION_BLOCK_THRESHOLD'] ?? 85);
        $maxNotifications = (int)($_ENV['MODERATION_SPAM_DUPLICATE_THRESHOLD'] ?? 4);

        return [
            'warn_threshold' => max(10, min(90, $warnThreshold)),
            'block_threshold' => max(20, min(99, $blockThreshold)),
            'allowlist' => [
                // Explicitement autorisés seuls dans une phrase neutre.
                'putain',
                'merde',
                'bordel',
            ],
            'per_context_adjustment' => [
                'dm' => -5,
                'activity_chat' => 0,
                'public' => 5,
            ],
            'spam_duplicate_threshold' => max(3, $maxNotifications),
        ];
    }

    private function normalizeText($text) {
        $text = mb_strtolower((string)$text, 'UTF-8');
        if (function_exists('iconv')) {
            $ascii = @iconv('UTF-8', 'ASCII//TRANSLIT//IGNORE', $text);
            if ($ascii !== false) {
                $text = mb_strtolower($ascii, 'UTF-8');
            }
        }
        $text = preg_replace('/\s+/u', ' ', $text);
        return trim($text);
    }

    private function hasWord($text, $word) {
        $escaped = preg_quote($word, '/');
        return preg_match('/(?<!\p{L})' . $escaped . '(?!\p{L})/u', $text) === 1;
    }

    private function addRule(&$rules, &$score, $key, $delta) {
        $rules[] = $key;
        $score += $delta;
    }

    public function classifyMessage($messageText, $context = []) {
        if (empty($messageText)) {
            return [
                'decision' => 'allow',
                'score' => 0,
                'reason_code' => null,
                'reason' => null,
                'reasons' => [],
                'severity' => 'low',
                'is_flagged' => false,
            ];
        }

        $channel = (string)($context['channel'] ?? 'dm');
        $normalized = $this->normalizeText($messageText);
        $score = 0;
        $rules = [];
        $hardBlock = false;

        // 1) Détection menaces / violence ciblée.
        $threatPatterns = [
            '/\b(je vais te tuer|je vais te buter|je vais t[e\' ]?exploser|je vais t[e\' ]?egorger)\b/u',
            '/\b(tu vas mourir|on va te retrouver|on sait ou tu habites)\b/u',
        ];
        foreach ($threatPatterns as $pattern) {
            if (preg_match($pattern, $normalized)) {
                $this->addRule($rules, $score, 'threat_targeted', 95);
                $hardBlock = true;
                break;
            }
        }

        // 2) Haine ciblée / doxxing.
        $hardBlockPatterns = [
            '/\b(sale (arabe|noir|juif|musulman|pd|gouine)|nique ta race)\b/u',
            '/\b(ton adresse est|voici son numero|je publie ton numero|dox)\b/u',
            '/\b(enfant de \d+ ans sexy|mineur sexy|pedo)\b/u',
        ];
        foreach ($hardBlockPatterns as $pattern) {
            if (preg_match($pattern, $normalized)) {
                $this->addRule($rules, $score, 'illegal_or_hate_content', 100);
                $hardBlock = true;
                break;
            }
        }

        // 3) Jurons génériques (faible poids, jamais blocage direct).
        $genericCount = 0;
        foreach ($this->genericProfanity as $word) {
            if ($this->hasWord($normalized, $word)) {
                $genericCount++;
            }
        }
        if ($genericCount > 0) {
            $delta = min(24, $genericCount * 8);
            $this->addRule($rules, $score, 'generic_profanity', $delta);
        }

        // 4) Insultes graves.
        $severeCount = 0;
        foreach ($this->severeInsults as $word) {
            if ($this->hasWord($normalized, $word)) {
                $severeCount++;
            }
        }
        if ($severeCount > 0) {
            $this->addRule($rules, $score, 'severe_insult', min(55, $severeCount * 24));
        }

        // 5) Ciblage (tu/vous + insulte).
        if (preg_match('/\b(tu|toi|vous|ta|ton|tes|sale)\b/u', $normalized) && $severeCount > 0) {
            $this->addRule($rules, $score, 'targeted_harassment', 30);
        }

        // 6) Négation / citation: réduction du score.
        if (preg_match('/\b(ne .* pas|pas envie de|il a dit|elle a dit|citation)\b/u', $normalized)) {
            $this->addRule($rules, $score, 'negation_or_quote_context', -15);
        }

        // 7) Spam / répétition.
        $urlCount = preg_match_all('/https?:\/\/[^\s]+/ui', $normalized, $matches);
        if ($urlCount >= 2) {
            $this->addRule($rules, $score, 'spam_links', 40);
        } elseif ($urlCount === 1) {
            $this->addRule($rules, $score, 'single_link', 10);
        }

        if (preg_match('/(.{1,8})\1{3,}/u', $normalized)) {
            $this->addRule($rules, $score, 'spam_repetition', 25);
        }
        if (strlen($normalized) > 1500) {
            $this->addRule($rules, $score, 'very_long_message', 10);
        }

        // 8) Ajustement par contexte.
        $score += (int)($this->config['per_context_adjustment'][$channel] ?? 0);
        $score = max(0, min(100, $score));

        $decision = 'allow';
        if ($hardBlock || $score >= (int)$this->config['block_threshold']) {
            $decision = 'block';
        } elseif ($score >= (int)$this->config['warn_threshold']) {
            $decision = 'warn';
        }

        // Exception produit: juron générique non ciblé => jamais block.
        if ($decision === 'block' && $severeCount === 0 && !$hardBlock) {
            $decision = 'warn';
            $rules[] = 'downgraded_generic_profanity';
        }

        $severity = 'low';
        if ($decision === 'warn') {
            $severity = 'medium';
        } elseif ($decision === 'block') {
            $severity = 'high';
        }

        $reasonCode = null;
        if ($decision === 'block') {
            $reasonCode = $hardBlock ? 'SAFETY_HARD_BLOCK' : 'MODERATION_SCORE_BLOCK';
        } elseif ($decision === 'warn') {
            $reasonCode = 'MODERATION_WARN';
        }

        return [
            'decision' => $decision,
            'score' => $score,
            'reason_code' => $reasonCode,
            'reason' => $reasonCode ? implode(', ', array_unique($rules)) : null,
            'reasons' => array_values(array_unique($rules)),
            'severity' => $severity,
            'is_flagged' => $decision !== 'allow',
        ];
    }

    /**
     * Analyse un message pour détecter les contenus inappropriés
     *
     * @param string $messageText Le texte du message
     * @param int $userId L'ID de l'utilisateur qui envoie le message
     * @param array $context Contexte (dm/public/activity_chat, cible)
     * @return array
     */
    public function analyzeMessage($messageText, $userId, $context = []) {
        $result = $this->classifyMessage($messageText, $context);

        if (($result['decision'] ?? 'allow') !== 'allow') {
            $this->recordViolation(
                $userId,
                'message',
                $messageText,
                $result['reason'] ?? 'moderation_flag',
                $severity,
                $result
            );
        }

        return $result;
    }

    private function hashContent($content) {
        $salt = (string)($_ENV['MODERATION_HASH_SALT'] ?? ($_ENV['JWT_SECRET'] ?? 'moderation_default_salt'));
        return hash('sha256', $salt . '|' . $this->normalizeText((string)$content));
    }

    private function getRecentHighViolations($userId, $days = 30) {
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count
             FROM moderation_violations
             WHERE user_id = ?
               AND created_at > DATE_SUB(NOW(), INTERVAL ? DAY)
               AND severity = 'high'",
            [$userId, $days]
        );
        return (int)($result['count'] ?? 0);
    }

    /**
     * Enregistre une violation de modération
     */
    private function recordViolation($userId, $type, $content, $reason, $severity, $details = []) {
        try {
            $contentHash = $this->hashContent($content);
            $safeContent = '[HASH:' . $contentHash . ']';

            $this->db->query(
                "INSERT INTO moderation_violations (user_id, type, content, reason, severity)
                 VALUES (?, ?, ?, ?, ?)",
                [$userId, $type, $safeContent, $reason, $severity]
            );

            // Politique plus proportionnée:
            // - WARN => avertissement léger
            // - BLOCK répété => suspension
            $decision = (string)($details['decision'] ?? 'allow');
            if ($decision === 'warn') {
                $this->addWarning($userId, $reason);
            } elseif ($decision === 'block') {
                $this->addWarning($userId, $reason);
                $highViolations = $this->getRecentHighViolations($userId, 30);
                if ($highViolations >= 3) {
                    $this->handleAutomaticSuspension($userId, $reason);
                }
            }

            // Audit log
            $this->auditService->log('moderation_violation', [
                'user_id' => $userId,
                'type' => $type,
                'reason' => $reason,
                'severity' => $severity,
                'decision' => $details['decision'] ?? 'allow',
                'score' => (int)($details['score'] ?? 0),
                'rules' => $details['reasons'] ?? [],
                'content_hash' => $contentHash,
            ], $userId);

            Logger::warning('Moderation violation detected', [
                'user_id' => $userId,
                'type' => $type,
                'reason' => $reason,
                'severity' => $severity,
                'decision' => $details['decision'] ?? null,
                'score' => $details['score'] ?? null,
                'content_hash' => $contentHash,
            ]);
        } catch (Exception $e) {
            Logger::error('Failed to record moderation violation', [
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
            if ($this->db->getConnection()->inTransaction()) {
                $this->db->getConnection()->rollBack();
            }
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

