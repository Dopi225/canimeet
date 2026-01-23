<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service d'alerting pour erreurs critiques
 * Envoie des alertes par email/Slack/webhook en cas d'erreurs critiques
 */
class AlertingService {
    private $db;
    private $emailEnabled;
    private $slackWebhookUrl;
    private $emailRecipients;
    private $alertCooldown = 1800; // 30 minutes entre alertes du même type
    private $lastAlerts = [];
    
    public function __construct() {
        $this->db = Database::getInstance();
        
        // Configuration depuis variables d'environnement
        $this->emailEnabled = filter_var(
            $_ENV['ALERTING_EMAIL_ENABLED'] ?? getenv('ALERTING_EMAIL_ENABLED') ?? 'false',
            FILTER_VALIDATE_BOOLEAN
        );
        
        $this->slackWebhookUrl = $_ENV['SLACK_WEBHOOK_URL'] ?? getenv('SLACK_WEBHOOK_URL') ?? null;
        
        $recipients = $_ENV['ALERTING_EMAIL_RECIPIENTS'] ?? getenv('ALERTING_EMAIL_RECIPIENTS') ?? '';
        $this->emailRecipients = !empty($recipients) ? explode(',', $recipients) : [];
    }
    
    /**
     * Envoie une alerte critique
     * @param string $type Type d'alerte (error_threshold, health_check_failed, db_unavailable, etc.)
     * @param string $title Titre de l'alerte
     * @param string $message Message détaillé
     * @param array $context Contexte additionnel
     * @param string $severity Niveau de sévérité (low, medium, high, critical)
     */
    public function sendAlert($type, $title, $message, $context = [], $severity = 'high') {
        // Vérifier le cooldown pour éviter le spam
        if ($this->shouldThrottle($type)) {
            Logger::warning("AlertingService: Alerte throttlée (cooldown)", [
                'type' => $type,
                'title' => $title
            ]);
            return;
        }
        
        $alert = [
            'type' => $type,
            'title' => $title,
            'message' => $message,
            'severity' => $severity,
            'context' => $context,
            'timestamp' => date('Y-m-d H:i:s'),
            'environment' => $_ENV['APP_ENV'] ?? 'production',
        ];
        
        // Logger l'alerte
        Logger::error("AlertingService: ALERT - {$title}", $alert);
        
        // Envoyer les alertes selon la configuration
        $sent = false;
        
        // Email
        if ($this->emailEnabled && !empty($this->emailRecipients)) {
            $sent = $this->sendEmailAlert($alert) || $sent;
        }
        
        // Slack
        if ($this->slackWebhookUrl) {
            $sent = $this->sendSlackAlert($alert) || $sent;
        }
        
        // Enregistrer l'alerte dans la base de données
        $this->recordAlert($alert);
        
        // Mettre à jour le cooldown
        $this->lastAlerts[$type] = time();
        
        return $sent;
    }
    
    /**
     * Vérifie si une alerte doit être throttlée (cooldown)
     */
    private function shouldThrottle($type) {
        if (!isset($this->lastAlerts[$type])) {
            return false;
        }
        
        $timeSinceLastAlert = time() - $this->lastAlerts[$type];
        return $timeSinceLastAlert < $this->alertCooldown;
    }
    
    /**
     * Envoie une alerte par email
     */
    private function sendEmailAlert($alert) {
        try {
            $subject = "[{$alert['severity']}] {$alert['title']} - CaniMeet";
            
            $body = "Alerte système CaniMeet\n\n";
            $body .= "Type: {$alert['type']}\n";
            $body .= "Sévérité: {$alert['severity']}\n";
            $body .= "Titre: {$alert['title']}\n";
            $body .= "Message: {$alert['message']}\n";
            $body .= "Date: {$alert['timestamp']}\n";
            $body .= "Environnement: {$alert['environment']}\n\n";
            
            if (!empty($alert['context'])) {
                $body .= "Contexte:\n";
                $body .= json_encode($alert['context'], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . "\n";
            }
            
            $headers = [
                'From: ' . ($_ENV['EMAIL_FROM'] ?? 'noreply@canimeet.com'),
                'Content-Type: text/plain; charset=UTF-8',
                'X-Priority: 1',
            ];
            
            $sent = false;
            foreach ($this->emailRecipients as $recipient) {
                $recipient = trim($recipient);
                if (filter_var($recipient, FILTER_VALIDATE_EMAIL)) {
                    $result = @mail($recipient, $subject, $body, implode("\r\n", $headers));
                    $sent = $result || $sent;
                }
            }
            
            return $sent;
        } catch (\Exception $e) {
            Logger::error('AlertingService: Erreur lors de l\'envoi d\'email', [
                'error' => $e->getMessage(),
                'alert_type' => $alert['type']
            ]);
            return false;
        }
    }
    
    /**
     * Envoie une alerte sur Slack
     */
    private function sendSlackAlert($alert) {
        try {
            $color = $this->getSeverityColor($alert['severity']);
            
            $payload = [
                'text' => $alert['title'],
                'attachments' => [
                    [
                        'color' => $color,
                        'fields' => [
                            [
                                'title' => 'Type',
                                'value' => $alert['type'],
                                'short' => true,
                            ],
                            [
                                'title' => 'Sévérité',
                                'value' => strtoupper($alert['severity']),
                                'short' => true,
                            ],
                            [
                                'title' => 'Message',
                                'value' => $alert['message'],
                                'short' => false,
                            ],
                            [
                                'title' => 'Environnement',
                                'value' => $alert['environment'],
                                'short' => true,
                            ],
                            [
                                'title' => 'Date',
                                'value' => $alert['timestamp'],
                                'short' => true,
                            ],
                        ],
                    ],
                ],
            ];
            
            // Ajouter le contexte si disponible
            if (!empty($alert['context'])) {
                $payload['attachments'][0]['fields'][] = [
                    'title' => 'Contexte',
                    'value' => '```' . json_encode($alert['context'], JSON_PRETTY_PRINT) . '```',
                    'short' => false,
                ];
            }
            
            $ch = curl_init($this->slackWebhookUrl);
            curl_setopt($ch, CURLOPT_POST, 1);
            curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
            curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
            curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
            curl_setopt($ch, CURLOPT_TIMEOUT, 5);
            
            $response = curl_exec($ch);
            $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
            curl_close($ch);
            
            if ($httpCode !== 200) {
                Logger::warning('AlertingService: Erreur lors de l\'envoi Slack', [
                    'http_code' => $httpCode,
                    'response' => $response
                ]);
                return false;
            }
            
            return true;
        } catch (\Exception $e) {
            Logger::error('AlertingService: Erreur lors de l\'envoi Slack', [
                'error' => $e->getMessage(),
                'alert_type' => $alert['type']
            ]);
            return false;
        }
    }
    
    /**
     * Retourne la couleur Slack selon la sévérité
     */
    private function getSeverityColor($severity) {
        $colors = [
            'low' => '#36a64f',      // Vert
            'medium' => '#ffa500',   // Orange
            'high' => '#ff0000',     // Rouge
            'critical' => '#8b0000', // Rouge foncé
        ];
        
        return $colors[$severity] ?? '#808080';
    }
    
    /**
     * Enregistre l'alerte dans la base de données
     */
    private function recordAlert($alert) {
        try {
            // Créer la table si elle n'existe pas
            $this->db->query("
                CREATE TABLE IF NOT EXISTS system_alerts (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    alert_type VARCHAR(100) NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    message TEXT,
                    severity VARCHAR(20) NOT NULL,
                    context JSON,
                    environment VARCHAR(50),
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_type (alert_type),
                    INDEX idx_severity (severity),
                    INDEX idx_created_at (created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            ");
            
            // Insérer l'alerte
            $this->db->query(
                "INSERT INTO system_alerts (alert_type, title, message, severity, context, environment) 
                 VALUES (?, ?, ?, ?, ?, ?)",
                [
                    $alert['type'],
                    $alert['title'],
                    $alert['message'],
                    $alert['severity'],
                    json_encode($alert['context']),
                    $alert['environment'],
                ]
            );
        } catch (\Exception $e) {
            // Logger mais ne pas faire échouer l'alerte
            Logger::warning('AlertingService: Erreur lors de l\'enregistrement en DB', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Vérifie les erreurs critiques et envoie des alertes si nécessaire
     * À appeler périodiquement (cron job)
     */
    public function checkCriticalErrors() {
        try {
            // Vérifier les erreurs 5xx récentes (>10 en 1 minute)
            $recentErrors = $this->db->fetchAll(
                "SELECT COUNT(*) as count, endpoint, status_code 
                 FROM error_logs 
                 WHERE created_at >= DATE_SUB(NOW(), INTERVAL 1 MINUTE)
                 AND status_code >= 500
                 GROUP BY endpoint, status_code
                 HAVING count >= 10"
            );
            
            foreach ($recentErrors as $error) {
                $this->sendAlert(
                    'error_threshold',
                    "Trop d'erreurs 5xx détectées",
                    "{$error['count']} erreurs {$error['status_code']} sur {$error['endpoint']} en 1 minute",
                    [
                        'endpoint' => $error['endpoint'],
                        'status_code' => $error['status_code'],
                        'count' => $error['count'],
                    ],
                    'high'
                );
            }
            
            // Vérifier la disponibilité de la base de données
            $this->checkDatabaseHealth();
            
        } catch (\Exception $e) {
            // Si on ne peut même pas vérifier, c'est critique
            $this->sendAlert(
                'health_check_failed',
                'Échec du health check',
                "Impossible d'exécuter le health check: {$e->getMessage()}",
                ['error' => $e->getMessage()],
                'critical'
            );
        }
    }
    
    /**
     * Vérifie la santé de la base de données
     */
    private function checkDatabaseHealth() {
        try {
            $result = $this->db->fetchOne("SELECT 1 as health");
            if (!$result || !isset($result['health'])) {
                throw new \Exception('Database health check failed');
            }
        } catch (\Exception $e) {
            $this->sendAlert(
                'db_unavailable',
                'Base de données inaccessible',
                "La base de données ne répond pas: {$e->getMessage()}",
                ['error' => $e->getMessage()],
                'critical'
            );
        }
    }
}

