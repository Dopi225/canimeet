<?php
/**
 * Service de gestion des consentements RGPD
 * 
 * Ce service gère l'enregistrement, la vérification et la journalisation
 * des consentements utilisateurs conformément au RGPD.
 */

class ConsentService {
    private $db;
    private $auditService;

    public function __construct() {
        $this->db = Database::getInstance();
        $this->auditService = new AuditService();
    }

    /**
     * Enregistre les consentements d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @param array $consents Tableau des consentements ['cgu' => true, 'privacy' => true, etc.]
     * @param string|null $ipAddress Adresse IP
     * @param string|null $userAgent User Agent
     * @return bool Succès de l'opération
     */
    public function recordConsents($userId, $consents, $ipAddress = null, $userAgent = null) {
        if (!$userId || !is_array($consents)) {
            return false;
        }

        // Versions actuelles des documents
        $versions = [
            'cgu' => '1.0',
            'privacy' => '1.0',
            'location' => '1.0',
            'breeding' => '1.0',
            'messaging' => '1.0'
        ];

        $ipAddress = $ipAddress ?? ($_SERVER['REMOTE_ADDR'] ?? null);
        $userAgent = $userAgent ?? ($_SERVER['HTTP_USER_AGENT'] ?? null);

        try {
            $this->db->getConnection()->beginTransaction();

            // Enregistrer chaque consentement
            foreach ($consents as $type => $accepted) {
                if (!isset($versions[$type])) {
                    continue;
                }

                $version = $versions[$type];

                // Vérifier si un consentement existe déjà
                $existing = $this->db->fetchOne(
                    "SELECT id FROM user_consents 
                     WHERE user_id = ? AND consent_type = ? AND consent_version = ?",
                    [$userId, $type, $version]
                );

                if ($existing) {
                    // Mettre à jour le consentement existant
                    $this->db->query(
                        "UPDATE user_consents 
                         SET is_accepted = ?, ip_address = ?, user_agent = ?, updated_at = NOW()
                         WHERE id = ?",
                        [$accepted ? 1 : 0, $ipAddress, $userAgent, $existing['id']]
                    );
                } else {
                    // Créer un nouveau consentement
                    $this->db->query(
                        "INSERT INTO user_consents 
                         (user_id, consent_type, consent_version, is_accepted, ip_address, user_agent) 
                         VALUES (?, ?, ?, ?, ?, ?)",
                        [$userId, $type, $version, $accepted ? 1 : 0, $ipAddress, $userAgent]
                    );
                }
            }

            // Journaliser dans les logs légaux
            $this->auditService->log('consent_accepted', [
                'consents' => $consents,
                'versions' => $versions
            ], $userId);

            // Enregistrer dans legal_logs pour preuve légale
            $this->db->query(
                "INSERT INTO legal_logs 
                 (user_id, action_type, document_type, document_version, ip_address, user_agent, metadata) 
                 VALUES (?, ?, ?, ?, ?, ?, ?)",
                [
                    $userId,
                    'consent_accepted',
                    'multiple',
                    json_encode($versions),
                    $ipAddress,
                    $userAgent,
                    json_encode(['consents' => $consents])
                ]
            );

            $this->db->getConnection()->commit();

            Logger::info("Consents recorded", [
                'user_id' => $userId,
                'consents' => $consents
            ]);

            return true;
        } catch (Exception $e) {
            $this->db->getConnection()->rollBack();
            Logger::error("Failed to record consents", [
                'user_id' => $userId,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }

    /**
     * Vérifie si un utilisateur a accepté un consentement spécifique
     * 
     * @param int $userId ID de l'utilisateur
     * @param string $consentType Type de consentement
     * @param string|null $version Version du document (null = dernière version)
     * @return bool
     */
    public function hasConsent($userId, $consentType, $version = null) {
        if ($version) {
            $consent = $this->db->fetchOne(
                "SELECT is_accepted FROM user_consents 
                 WHERE user_id = ? AND consent_type = ? AND consent_version = ?",
                [$userId, $consentType, $version]
            );
        } else {
            // Récupérer le dernier consentement
            $consent = $this->db->fetchOne(
                "SELECT is_accepted FROM user_consents 
                 WHERE user_id = ? AND consent_type = ? 
                 ORDER BY created_at DESC LIMIT 1",
                [$userId, $consentType]
            );
        }

        return $consent && (bool)$consent['is_accepted'];
    }

    /**
     * Récupère tous les consentements d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return array
     */
    public function getUserConsents($userId) {
        return $this->db->fetchAll(
            "SELECT consent_type, consent_version, is_accepted, created_at, updated_at 
             FROM user_consents 
             WHERE user_id = ? 
             ORDER BY created_at DESC",
            [$userId]
        );
    }

    /**
     * Retire un consentement (droit de retrait RGPD)
     * 
     * @param int $userId ID de l'utilisateur
     * @param string $consentType Type de consentement
     * @return bool
     */
    public function withdrawConsent($userId, $consentType) {
        try {
            $this->db->query(
                "UPDATE user_consents 
                 SET is_accepted = 0, updated_at = NOW()
                 WHERE user_id = ? AND consent_type = ?",
                [$userId, $consentType]
            );

            // Journaliser le retrait
            $this->auditService->log('consent_withdrawn', [
                'consent_type' => $consentType
            ], $userId);

            $this->db->query(
                "INSERT INTO legal_logs 
                 (user_id, action_type, document_type, ip_address, user_agent) 
                 VALUES (?, ?, ?, ?, ?)",
                [
                    $userId,
                    'consent_withdrawn',
                    $consentType,
                    $_SERVER['REMOTE_ADDR'] ?? null,
                    $_SERVER['HTTP_USER_AGENT'] ?? null
                ]
            );

            Logger::info("Consent withdrawn", [
                'user_id' => $userId,
                'consent_type' => $consentType
            ]);

            return true;
        } catch (Exception $e) {
            Logger::error("Failed to withdraw consent", [
                'user_id' => $userId,
                'consent_type' => $consentType,
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}

