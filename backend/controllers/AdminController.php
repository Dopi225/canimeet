<?php

require_once __DIR__ . '/../services/PaymentMonitoringService.php';
require_once __DIR__ . '/../services/AuditService.php';
require_once __DIR__ . '/../services/MatchingService.php';

/**
 * Controller pour les métriques admin (monitoring)
 * Accès réservé aux administrateurs
 */
class AdminController {
    /**
     * Logs d'audit (actions importantes dans l'app)
     * Utilisé par l'onglet "Logs d'audit" de l'admin.
     */
    public function getAuditLogs() {
        $this->checkAdmin();

        $data = $_GET;
        $filters = [];

        if (!empty($data['user_id'])) {
            $filters['user_id'] = (int)$data['user_id'];
        }
        if (!empty($data['action'])) {
            // Le frontend envoie actuellement un filtre "action" textuel
            $filters['action'] = $data['action'];
        }
        if (!empty($data['date_from'])) {
            $filters['date_from'] = $data['date_from'];
        }
        if (!empty($data['date_to'])) {
            $filters['date_to'] = $data['date_to'];
        }

        $page = isset($data['page']) ? max(1, (int)$data['page']) : 1;
        $limit = isset($data['limit']) ? max(1, (int)$data['limit']) : 50;
        $filters['page'] = $page;
        $filters['limit'] = $limit;

        $auditService = new AuditService();
        $result = $auditService->getLogs($filters);

        // Utiliser la même convention que ReportController::getAll :
        // data = liste, pagination = { total, page, limit, pages }
        $logs = $result['logs'] ?? [];
        $total = $result['total'] ?? 0;
        $effectivePage = $result['page'] ?? $page;
        $effectiveLimit = $result['limit'] ?? $limit;

        Response::paginated($logs, $effectivePage, $effectiveLimit, $total);
    }

    /**
     * Mise à jour du statut d'un utilisateur (actif / vérifié)
     * Utilisé par la page admin sur les signalements.
     */
    public function updateUserStatus($params) {
        $this->checkAdmin();

        $userId = isset($params['id']) ? (int)$params['id'] : null;
        if (!$userId) {
            Response::error('Invalid user id', 400);
        }

        $db = Database::getInstance();
        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        $fields = [];
        $values = [];

        if (array_key_exists('is_active', $data)) {
            $fields[] = 'is_active = ?';
            $values[] = $data['is_active'] ? 1 : 0;
        }
        if (array_key_exists('is_verified', $data)) {
            $fields[] = 'is_verified = ?';
            $values[] = $data['is_verified'] ? 1 : 0;
        }

        if (empty($fields)) {
            Response::error('No fields to update', 400);
        }

        $values[] = $userId;

        try {
            $db->query(
                "UPDATE users SET " . implode(', ', $fields) . " WHERE id = ?",
                $values
            );

            Response::success(['id' => $userId], 'User status updated');
        } catch (Exception $e) {
            Logger::error('AdminController::updateUserStatus - Error', [
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour de l\'utilisateur', 500);
        }
    }

    /**
     * Mise à jour du statut d'un animal (actif / inactif)
     * Utilisé par la page admin sur les signalements.
     */
    public function updatePetStatus($params) {
        $this->checkAdmin();

        $petId = isset($params['id']) ? (int)$params['id'] : null;
        if (!$petId) {
            Response::error('Invalid pet id', 400);
        }

        $db = Database::getInstance();
        $rawInput = file_get_contents('php://input');
        $data = json_decode($rawInput, true);
        if (!$data || !is_array($data)) {
            Response::error('Invalid request data', 400);
        }

        if (!array_key_exists('is_active', $data)) {
            Response::error('is_active is required', 400);
        }

        try {
            $db->query(
                "UPDATE pets SET is_active = ? WHERE id = ?",
                [$data['is_active'] ? 1 : 0, $petId]
            );

            Response::success(['id' => $petId], 'Pet status updated');
        } catch (Exception $e) {
            Logger::error('AdminController::updatePetStatus - Error', [
                'pet_id' => $petId,
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la mise à jour de l\'animal', 500);
        }
    }

    /**
     * Statistiques de matching (utilisées en monitoring admin ou debug)
     * Implémentation simple : délègue à MatchingService.
     */
    public function getMatchingStats() {
        $this->checkAdmin();

        $service = new MatchingService();
        // On suppose que MatchingService expose déjà une méthode de stats, sinon on renvoie un stub
        if (method_exists($service, 'getAdminStats')) {
            $stats = $service->getAdminStats();
        } else {
            $stats = [
                'total_pets' => (int)Database::getInstance()->fetchOne("SELECT COUNT(*) as c FROM pets")['c'],
                'total_matches' => (int)Database::getInstance()->fetchOne("SELECT COUNT(*) as c FROM matches")['c'],
                'total_likes' => (int)Database::getInstance()->fetchOne("SELECT COUNT(*) as c FROM likes")['c'],
            ];
        }

        Response::success($stats);
    }

    /**
     * Reset global des likes (outil de debug/admin)
     * Dans le doute, on le rend très explicite mais conservateur.
     */
    public function resetAllLikes() {
        $this->checkAdmin();

        $db = Database::getInstance();

        try {
            $db->beginTransaction();

            // Désactiver tous les matches (au lieu de supprimer)
            $db->query("UPDATE matches SET is_active = 0");
            // Optionnel : vider les likes (fonctionnement précédent)
            $db->query("DELETE FROM likes");

            $db->commit();

            Response::success(['reset' => true], 'Tous les likes et matchs ont été réinitialisés');
        } catch (Exception $e) {
            $db->rollBack();
            Logger::error('AdminController::resetAllLikes - Error', [
                'error' => $e->getMessage(),
            ]);
            Response::error('Erreur lors de la réinitialisation des likes', 500);
        }
    }

    /**
     * Lecture des fichiers de logs applicatifs (/backend/logs)
     * Utilisé par l’onglet "Logs" du dashboard admin.
     */
    public function getLogs() {
        $this->checkAdmin();

        $data = $_GET;
        $date = $data['date'] ?? date('Y-m-d');
        $levelFilter = $data['level'] ?? '';
        $search = $data['search'] ?? '';
        $limit = isset($data['limit']) ? (int)$data['limit'] : 1000;

        $logDir = __DIR__ . '/../logs';
        if (!is_dir($logDir)) {
            $responseData = [
                'logs' => [],
                'available_dates' => [],
                'file_exists' => false,
            ];
            Response::success($responseData);
        }

        // Lister toutes les dates disponibles à partir des fichiers *.log
        $files = glob($logDir . '/*.log');
        $availableDates = [];
        foreach ($files as $file) {
            $basename = basename($file, '.log');
            // Vérifier que c'est bien une date
            if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $basename)) {
                $availableDates[] = $basename;
            }
        }
        sort($availableDates);

        $logFile = $logDir . '/' . $date . '.log';
        $fileExists = file_exists($logFile);
        $logs = [];

        if ($fileExists && is_readable($logFile)) {
            $handle = fopen($logFile, 'r');
            if ($handle) {
                while (!feof($handle) && count($logs) < $limit) {
                    $line = fgets($handle);
                    if ($line === false || trim($line) === '') {
                        continue;
                    }

                    // Format attendu : [YYYY-MM-DD HH:MM:SS] [LEVEL] message {json}
                    if (!preg_match('/^\[(.*?)\]\s+\[(.*?)\]\s+(.*)$/', $line, $matches)) {
                        continue;
                    }

                    $timestamp = $matches[1];
                    $level = strtoupper(trim($matches[2]));
                    $rest = trim($matches[3]);

                    // Optionnel : extraire un éventuel JSON de contexte à la fin
                    $context = null;
                    $message = $rest;
                    if (substr($rest, -1) === '}' && ($pos = strpos($rest, '{')) !== false) {
                        $messagePart = substr($rest, 0, $pos);
                        $jsonPart = substr($rest, $pos);
                        $decoded = json_decode($jsonPart, true);
                        if (json_last_error() === JSON_ERROR_NONE) {
                            $message = trim($messagePart);
                            $context = $decoded;
                        }
                    }

                    if ($levelFilter && $level !== strtoupper($levelFilter)) {
                        continue;
                    }
                    if ($search && stripos($message, $search) === false) {
                        continue;
                    }

                    $logs[] = [
                        'timestamp' => $timestamp,
                        'level' => $level,
                        'message' => $message,
                        'context' => $context,
                    ];
                }
                fclose($handle);
            }
        }

        $responseData = [
            'logs' => $logs,
            'available_dates' => $availableDates,
            'file_exists' => $fileExists,
        ];

        Response::success($responseData);
    }

    /**
     * Obtenir les métriques de conversion
     */
    public function getConversionMetrics() {
        $this->checkAdmin();
        
        $data = $_GET;
        $startDate = $data['start_date'] ?? null;
        $endDate = $data['end_date'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $metrics = $monitoring->getConversionMetrics($startDate, $endDate);
        
        Response::success($metrics);
    }
    
    /**
     * Obtenir les statistiques d'annulations
     */
    public function getCancellationStats() {
        $this->checkAdmin();
        
        $data = $_GET;
        $startDate = $data['start_date'] ?? null;
        $endDate = $data['end_date'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $stats = $monitoring->getCancellationStats($startDate, $endDate);
        
        Response::success($stats);
    }
    
    /**
     * Obtenir les erreurs de paiement
     */
    public function getPaymentErrors() {
        $this->checkAdmin();
        
        $data = $_GET;
        $limit = isset($data['limit']) ? (int)$data['limit'] : 50;
        $errorType = $data['error_type'] ?? null;
        
        $monitoring = new PaymentMonitoringService();
        $errors = $monitoring->getPaymentErrors($limit, $errorType);
        
        Response::success($errors);
    }
    
    /**
     * Obtenir les statistiques d'erreurs de paiement
     */
    public function getPaymentErrorStats() {
        $this->checkAdmin();
        
        $data = $_GET;
        $days = isset($data['days']) ? (int)$data['days'] : 7;
        
        $monitoring = new PaymentMonitoringService();
        $stats = $monitoring->getPaymentErrorStats($days);
        
        Response::success($stats);
    }
    
    /**
     * Vérifier que l'utilisateur est admin
     */
    private function checkAdmin() {
        $userId = $GLOBALS['current_user_id'] ?? null;
        if (!$userId) {
            Response::error('Unauthorized', 401);
        }
        
        $user = Database::getInstance()->fetchOne(
            "SELECT role FROM users WHERE id = ?",
            [$userId]
        );
        
        if (!$user || $user['role'] !== 'admin') {
            Response::error('Forbidden: Admin access required', 403);
        }
    }
}
