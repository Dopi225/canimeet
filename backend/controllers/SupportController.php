<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';
require_once __DIR__ . '/../core/SecurityService.php';
require_once __DIR__ . '/../core/Response.php';

/**
 * Controller pour le support client
 * Gestion des tickets de support, FAQ, etc.
 */
class SupportController {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
        $this->initTables();
    }
    
    /**
     * Initialise les tables nécessaires
     */
    private function initTables() {
        try {
            // Table des tickets de support
            $this->db->query("
                CREATE TABLE IF NOT EXISTS support_tickets (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    user_id INT,
                    subject VARCHAR(255) NOT NULL,
                    message TEXT NOT NULL,
                    category VARCHAR(50),
                    status VARCHAR(20) DEFAULT 'open',
                    priority VARCHAR(20) DEFAULT 'medium',
                    admin_response TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_user_id (user_id),
                    INDEX idx_status (status),
                    INDEX idx_created_at (created_at),
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            ");
            
            // Table FAQ
            $this->db->query("
                CREATE TABLE IF NOT EXISTS faq (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    question TEXT NOT NULL,
                    answer TEXT NOT NULL,
                    category VARCHAR(50),
                    order_index INT DEFAULT 0,
                    is_active BOOLEAN DEFAULT TRUE,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    INDEX idx_category (category),
                    INDEX idx_is_active (is_active)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            ");
        } catch (\Exception $e) {
            Logger::error('SupportController: Erreur initialisation tables', [
                'error' => $e->getMessage()
            ]);
        }
    }
    
    /**
     * Crée un ticket de support
     * POST /api/support/tickets
     */
    public function createTicket() {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $data = json_decode(file_get_contents('php://input'), true);
            
            if (empty($data['subject']) || empty($data['message'])) {
                Response::error('Subject et message requis', 400);
            }
            
            $ticketId = $this->db->query(
                "INSERT INTO support_tickets (user_id, subject, message, category, priority)
                 VALUES (?, ?, ?, ?, ?)",
                [
                    $userId,
                    trim($data['subject']),
                    trim($data['message']),
                    $data['category'] ?? 'general',
                    $data['priority'] ?? 'medium'
                ]
            );
            
            Logger::info('SupportController: Ticket créé', [
                'ticket_id' => $this->db->lastInsertId(),
                'user_id' => $userId
            ]);
            
            Response::success([
                'ticket_id' => $this->db->lastInsertId(),
                'message' => 'Ticket créé avec succès'
            ]);
        } catch (\Exception $e) {
            Logger::error('SupportController: Erreur création ticket', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère les tickets de l'utilisateur
     * GET /api/support/tickets
     */
    public function getTickets() {
        try {
            $userId = SecurityService::getCurrentUserId();
            if (!$userId) {
                Response::error('Non authentifié', 401);
            }
            
            $tickets = $this->db->fetchAll(
                "SELECT id, subject, category, status, priority, created_at, updated_at
                 FROM support_tickets
                 WHERE user_id = ?
                 ORDER BY created_at DESC",
                [$userId]
            );
            
            Response::success($tickets);
        } catch (\Exception $e) {
            Logger::error('SupportController: Erreur récupération tickets', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Récupère la FAQ
     * GET /api/support/faq
     */
    public function getFaq($params = []) {
        try {
            $category = $params['category'] ?? null;
            
            $query = "SELECT id, question, answer, category 
                      FROM faq 
                      WHERE is_active = 1";
            $params_query = [];
            
            if ($category) {
                $query .= " AND category = ?";
                $params_query[] = $category;
            }
            
            $query .= " ORDER BY order_index ASC, id ASC";
            
            $faq = $this->db->fetchAll($query, $params_query);
            
            Response::success($faq);
        } catch (\Exception $e) {
            Logger::error('SupportController: Erreur récupération FAQ', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
    
    /**
     * Recherche dans la FAQ
     * GET /api/support/faq/search?q=...
     */
    public function searchFaq($params = []) {
        try {
            $query = $params['q'] ?? '';
            
            if (empty($query)) {
                Response::success([]);
            }
            
            $faq = $this->db->fetchAll(
                "SELECT id, question, answer, category
                 FROM faq
                 WHERE is_active = 1
                 AND (question LIKE ? OR answer LIKE ?)
                 ORDER BY order_index ASC",
                ["%{$query}%", "%{$query}%"]
            );
            
            Response::success($faq);
        } catch (\Exception $e) {
            Logger::error('SupportController: Erreur recherche FAQ', [
                'error' => $e->getMessage()
            ]);
            Response::exception($e);
        }
    }
}

