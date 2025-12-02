<?php
/**
 * Service de détection de comportements anormaux
 * Détecte : brute force, flood, spam, activités suspectes
 */

class BehaviorDetectionService {
    private $db;
    
    public function __construct() {
        try {
            $this->db = Database::getInstance();
        } catch (Exception $e) {
            Logger::error('BehaviorDetectionService::__construct - Database connection failed', [
                'error' => $e->getMessage()
            ]);
            $this->db = null;
        }
    }
    
    /**
     * Enregistre une tentative d'action
     */
    public function recordAttempt($userId, $action, $ipAddress, $success = true) {
        if (!$this->db) {
            return; // DB non disponible, ignorer silencieusement
        }
        
        try {
            $this->db->query(
                "INSERT INTO behavior_logs (user_id, action, ip_address, success, created_at) 
                 VALUES (?, ?, ?, ?, NOW())",
                [$userId, $action, $ipAddress, $success ? 1 : 0]
            );
        } catch (PDOException $e) {
            // Si la table n'existe pas, logger et continuer
            Logger::warning('BehaviorDetectionService::recordAttempt - Table behavior_logs may not exist', [
                'error' => $e->getMessage()
            ]);
        } catch (Exception $e) {
            Logger::warning('BehaviorDetectionService::recordAttempt - Error', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Détecte les tentatives de brute force
     */
    public function detectBruteForce($identifier, $action = 'login', $windowMinutes = 15, $maxAttempts = 5) {
        if (!$this->db) {
            return false; // DB non disponible, ne pas bloquer
        }
        
        try {
            $since = date('Y-m-d H:i:s', time() - ($windowMinutes * 60));
            
            $attempts = $this->db->fetchAll(
                "SELECT COUNT(*) as count FROM behavior_logs 
                 WHERE (user_id = ? OR ip_address = ?) 
                 AND action = ? 
                 AND success = 0 
                 AND created_at > ?",
                [$identifier, $identifier, $action, $since]
            );
            
            $count = $attempts[0]['count'] ?? 0;
            
            if ($count >= $maxAttempts) {
                // Bloquer temporairement
                $this->blockIdentifier($identifier, $action, $windowMinutes * 60);
                return true;
            }
            
            return false;
        } catch (PDOException $e) {
            Logger::warning('BehaviorDetectionService::detectBruteForce - Table may not exist', [
                'error' => $e->getMessage()
            ]);
            return false; // Ne pas bloquer en cas d'erreur
        } catch (Exception $e) {
            Logger::warning('BehaviorDetectionService::detectBruteForce - Error', [
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Détecte le flood (trop de requêtes en peu de temps)
     */
    public function detectFlood($userId, $action, $windowSeconds = 60, $maxRequests = 20) {
        $since = date('Y-m-d H:i:s', time() - $windowSeconds);
        
        $count = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM behavior_logs 
             WHERE user_id = ? AND action = ? AND created_at > ?",
            [$userId, $action, $since]
        );
        
        return ($count['count'] ?? 0) >= $maxRequests;
    }
    
    /**
     * Bloque un identifiant (IP ou user_id)
     */
    public function blockIdentifier($identifier, $action, $durationSeconds = 900) {
        if (!$this->db) {
            return; // DB non disponible, ignorer
        }
        
        try {
            $expiresAt = date('Y-m-d H:i:s', time() + $durationSeconds);
            
            // Vérifier si le blocage existe déjà
            $existing = $this->db->fetchOne(
                "SELECT id FROM ip_blocks WHERE identifier = ? AND action = ? AND expires_at > NOW()",
                [$identifier, $action]
            );
            
            if (!$existing) {
                $this->db->query(
                    "INSERT INTO ip_blocks (identifier, action, expires_at, created_at) 
                     VALUES (?, ?, ?, NOW())",
                    [$identifier, $action, $expiresAt]
                );
            }
        } catch (PDOException $e) {
            Logger::warning('BehaviorDetectionService::blockIdentifier - Table may not exist', [
                'error' => $e->getMessage()
            ]);
        } catch (Exception $e) {
            Logger::warning('BehaviorDetectionService::blockIdentifier - Error', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Vérifie si un identifiant est bloqué
     */
    public function isBlocked($identifier, $action = null) {
        if (!$this->db) {
            return false; // DB non disponible, ne pas bloquer
        }
        
        try {
            $sql = "SELECT COUNT(*) as count FROM ip_blocks 
                    WHERE identifier = ? AND expires_at > NOW()";
            $params = [$identifier];
            
            if ($action) {
                $sql .= " AND (action = ? OR action IS NULL)";
                $params[] = $action;
            }
            
            $result = $this->db->fetchOne($sql, $params);
            return ($result['count'] ?? 0) > 0;
        } catch (PDOException $e) {
            Logger::warning('BehaviorDetectionService::isBlocked - Table may not exist', [
                'error' => $e->getMessage()
            ]);
            return false; // Ne pas bloquer en cas d'erreur
        } catch (Exception $e) {
            Logger::warning('BehaviorDetectionService::isBlocked - Error', [
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
    
    /**
     * Calcule le score de confiance d'un utilisateur
     */
    public function calculateTrustScore($userId) {
        // Facteurs positifs
        $positiveFactors = [
            'account_age_days' => $this->getAccountAge($userId),
            'verified_account' => $this->isVerified($userId),
            'successful_interactions' => $this->getSuccessfulInteractions($userId),
        ];
        
        // Facteurs négatifs
        $negativeFactors = [
            'failed_logins' => $this->getFailedLogins($userId, 30),
            'reports_received' => $this->getReportsReceived($userId),
            'suspicious_actions' => $this->getSuspiciousActions($userId, 30),
        ];
        
        // Calcul du score (0-100)
        $score = 50; // Base
        
        // Ajouter points positifs
        $score += min(20, $positiveFactors['account_age_days'] / 30); // Max 20 points pour ancienneté
        $score += $positiveFactors['verified_account'] ? 10 : 0;
        $score += min(15, $positiveFactors['successful_interactions'] / 10); // Max 15 points
        
        // Retirer points négatifs
        $score -= min(30, $negativeFactors['failed_logins'] * 5);
        $score -= min(25, $negativeFactors['reports_received'] * 10);
        $score -= min(20, $negativeFactors['suspicious_actions'] * 5);
        
        return max(0, min(100, round($score)));
    }
    
    /**
     * Met à jour le score de confiance d'un utilisateur
     */
    public function updateTrustScore($userId) {
        $score = $this->calculateTrustScore($userId);
        
        // Vérifier si la colonne existe
        if ($this->db->columnExists('users', 'trust_score')) {
            $this->db->query(
                "UPDATE users SET trust_score = ? WHERE id = ?",
                [$score, $userId]
            );
        }
        
        // Alerter si score trop bas
        if ($score < 30) {
            Logger::warning('Low trust score detected', [
                'user_id' => $userId,
                'trust_score' => $score
            ]);
        }
        
        return $score;
    }
    
    private function getAccountAge($userId) {
        $user = $this->db->fetchOne(
            "SELECT DATEDIFF(NOW(), created_at) as days FROM users WHERE id = ?",
            [$userId]
        );
        return $user['days'] ?? 0;
    }
    
    private function isVerified($userId) {
        $user = $this->db->fetchOne(
            "SELECT is_verified FROM users WHERE id = ?",
            [$userId]
        );
        return ($user['is_verified'] ?? 0) == 1;
    }
    
    private function getSuccessfulInteractions($userId) {
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM matches WHERE user1_id = ? OR user2_id = ?",
            [$userId, $userId]
        );
        return $result['count'] ?? 0;
    }
    
    private function getFailedLogins($userId, $days = 30) {
        $since = date('Y-m-d H:i:s', time() - ($days * 24 * 60 * 60));
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM behavior_logs 
             WHERE user_id = ? AND action = 'login' AND success = 0 AND created_at > ?",
            [$userId, $since]
        );
        return $result['count'] ?? 0;
    }
    
    private function getReportsReceived($userId) {
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM reports WHERE reported_user_id = ?",
            [$userId]
        );
        return $result['count'] ?? 0;
    }
    
    private function getSuspiciousActions($userId, $days = 30) {
        $since = date('Y-m-d H:i:s', time() - ($days * 24 * 60 * 60));
        $result = $this->db->fetchOne(
            "SELECT COUNT(*) as count FROM behavior_logs 
             WHERE user_id = ? AND action IN ('spam', 'flood', 'suspicious') AND created_at > ?",
            [$userId, $since]
        );
        return $result['count'] ?? 0;
    }
    
    /**
     * Détecte les IP suspectes (proxys, Tor, etc.)
     */
    public function detectSuspiciousIp($ipAddress) {
        if (!$this->db) {
            return false; // DB non disponible, ne pas marquer comme suspect
        }
        
        try {
            // Vérifier si l'IP est dans une liste de proxys connus
            // (Dans un vrai projet, utiliser une API comme ip-api.com)
            
            // Pour l'instant, détecter les patterns suspects
            $patterns = [
                '/^10\./',  // Réseau privé
                '/^172\.(1[6-9]|2[0-9]|3[0-1])\./',  // Réseau privé
                '/^192\.168\./',  // Réseau privé
            ];
            
            foreach ($patterns as $pattern) {
                if (preg_match($pattern, $ipAddress)) {
                    // IP privée - OK en développement mais suspecte en production
                    return false; // Pour l'instant, on accepte
                }
            }
            
            // Vérifier si l'IP a trop de comptes associés
            $accounts = $this->db->fetchOne(
                "SELECT COUNT(DISTINCT user_id) as count FROM behavior_logs 
                 WHERE ip_address = ? AND created_at > DATE_SUB(NOW(), INTERVAL 7 DAY)",
                [$ipAddress]
            );
            
            if (($accounts['count'] ?? 0) > 5) {
                return true; // IP suspecte
            }
            
            return false;
        } catch (PDOException $e) {
            Logger::warning('BehaviorDetectionService::detectSuspiciousIp - Table may not exist', [
                'error' => $e->getMessage()
            ]);
            return false;
        } catch (Exception $e) {
            Logger::warning('BehaviorDetectionService::detectSuspiciousIp - Error', [
                'error' => $e->getMessage()
            ]);
            return false;
        }
    }
}

