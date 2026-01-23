<?php

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

/**
 * Service d'analytics business
 * Métriques clés pour le business : conversion, rétention, engagement
 */
class BusinessAnalyticsService {
    private $db;
    
    public function __construct() {
        $this->db = Database::getInstance();
    }
    
    /**
     * Calcule le taux de conversion (inscription → première balade)
     * @param string $startDate Date de début (format Y-m-d)
     * @param string $endDate Date de fin (format Y-m-d)
     * @return array
     */
    public function getConversionRate($startDate = null, $endDate = null) {
        try {
            $dateFilter = '';
            $params = [];
            
            if ($startDate && $endDate) {
                $dateFilter = "WHERE u.created_at BETWEEN ? AND ?";
                $params = [$startDate, $endDate];
            }
            
            $result = $this->db->fetchOne("
                SELECT 
                    COUNT(DISTINCT u.id) as total_registrations,
                    COUNT(DISTINCT w.user_id) as users_with_walk,
                    ROUND(COUNT(DISTINCT w.user_id) * 100.0 / COUNT(DISTINCT u.id), 2) as conversion_rate
                FROM users u
                LEFT JOIN walk_history w ON u.id = w.user_id
                {$dateFilter}
            ", $params);
            
            return [
                'total_registrations' => (int)($result['total_registrations'] ?? 0),
                'users_with_walk' => (int)($result['users_with_walk'] ?? 0),
                'conversion_rate' => (float)($result['conversion_rate'] ?? 0)
            ];
        } catch (\Exception $e) {
            Logger::error('BusinessAnalyticsService: Erreur conversion rate', [
                'error' => $e->getMessage()
            ]);
            return ['total_registrations' => 0, 'users_with_walk' => 0, 'conversion_rate' => 0];
        }
    }
    
    /**
     * Calcule le taux de rétention (J1, J7, J30)
     * @param string $date Date de référence (format Y-m-d)
     * @return array
     */
    public function getRetentionRate($date = null) {
        if (!$date) {
            $date = date('Y-m-d', strtotime('-30 days'));
        }
        
        try {
            $result = $this->db->fetchAll("
                SELECT 
                    DATE(created_at) as registration_date,
                    COUNT(DISTINCT id) as registered_users,
                    COUNT(DISTINCT CASE WHEN last_activity_at >= DATE_ADD(created_at, INTERVAL 1 DAY) THEN id END) as day1_active,
                    COUNT(DISTINCT CASE WHEN last_activity_at >= DATE_ADD(created_at, INTERVAL 7 DAY) THEN id END) as day7_active,
                    COUNT(DISTINCT CASE WHEN last_activity_at >= DATE_ADD(created_at, INTERVAL 30 DAY) THEN id END) as day30_active
                FROM users
                WHERE created_at >= ?
                GROUP BY DATE(created_at)
                ORDER BY registration_date DESC
                LIMIT 30
            ", [$date]);
            
            $retention = [];
            foreach ($result as $row) {
                $retention[] = [
                    'date' => $row['registration_date'],
                    'registered' => (int)$row['registered_users'],
                    'day1_rate' => $row['registered_users'] > 0 
                        ? round(($row['day1_active'] / $row['registered_users']) * 100, 2) 
                        : 0,
                    'day7_rate' => $row['registered_users'] > 0 
                        ? round(($row['day7_active'] / $row['registered_users']) * 100, 2) 
                        : 0,
                    'day30_rate' => $row['registered_users'] > 0 
                        ? round(($row['day30_active'] / $row['registered_users']) * 100, 2) 
                        : 0,
                ];
            }
            
            return $retention;
        } catch (\Exception $e) {
            Logger::error('BusinessAnalyticsService: Erreur retention rate', [
                'error' => $e->getMessage()
            ]);
            return [];
        }
    }
    
    /**
     * Calcule le taux de match (likes → matches)
     * @param string $startDate Date de début
     * @param string $endDate Date de fin
     * @return array
     */
    public function getMatchRate($startDate = null, $endDate = null) {
        try {
            $dateFilter = '';
            $params = [];
            
            if ($startDate && $endDate) {
                $dateFilter = "WHERE l.created_at BETWEEN ? AND ?";
                $params = [$startDate, $endDate];
            }
            
            $result = $this->db->fetchOne("
                SELECT 
                    COUNT(DISTINCT l.id) as total_likes,
                    COUNT(DISTINCT m.id) as total_matches,
                    ROUND(COUNT(DISTINCT m.id) * 100.0 / NULLIF(COUNT(DISTINCT l.id), 0), 2) as match_rate
                FROM likes l
                LEFT JOIN matches m ON (
                    (m.pet1_id = l.pet_id AND m.pet2_id = l.liked_pet_id) OR
                    (m.pet2_id = l.pet_id AND m.pet1_id = l.liked_pet_id)
                )
                {$dateFilter}
            ", $params);
            
            return [
                'total_likes' => (int)($result['total_likes'] ?? 0),
                'total_matches' => (int)($result['total_matches'] ?? 0),
                'match_rate' => (float)($result['match_rate'] ?? 0)
            ];
        } catch (\Exception $e) {
            Logger::error('BusinessAnalyticsService: Erreur match rate', [
                'error' => $e->getMessage()
            ]);
            return ['total_likes' => 0, 'total_matches' => 0, 'match_rate' => 0];
        }
    }
    
    /**
     * Calcule le taux d'engagement (messages envoyés)
     * @param string $startDate Date de début
     * @param string $endDate Date de fin
     * @return array
     */
    public function getEngagementRate($startDate = null, $endDate = null) {
        try {
            $dateFilter = '';
            $params = [];
            
            if ($startDate && $endDate) {
                $dateFilter = "WHERE m.created_at BETWEEN ? AND ?";
                $params = [$startDate, $endDate];
            }
            
            $result = $this->db->fetchOne("
                SELECT 
                    COUNT(DISTINCT m.sender_id) as active_users,
                    COUNT(m.id) as total_messages,
                    AVG(message_count) as avg_messages_per_user
                FROM (
                    SELECT sender_id, COUNT(*) as message_count
                    FROM messages m
                    {$dateFilter}
                    GROUP BY sender_id
                ) as user_messages
                CROSS JOIN messages m
                {$dateFilter}
            ", $params);
            
            // Version simplifiée
            $result = $this->db->fetchOne("
                SELECT 
                    COUNT(DISTINCT sender_id) as active_users,
                    COUNT(*) as total_messages,
                    ROUND(COUNT(*) / NULLIF(COUNT(DISTINCT sender_id), 0), 2) as avg_messages_per_user
                FROM messages
                {$dateFilter}
            ", $params);
            
            return [
                'active_users' => (int)($result['active_users'] ?? 0),
                'total_messages' => (int)($result['total_messages'] ?? 0),
                'avg_messages_per_user' => (float)($result['avg_messages_per_user'] ?? 0)
            ];
        } catch (\Exception $e) {
            Logger::error('BusinessAnalyticsService: Erreur engagement rate', [
                'error' => $e->getMessage()
            ]);
            return ['active_users' => 0, 'total_messages' => 0, 'avg_messages_per_user' => 0];
        }
    }
    
    /**
     * Récupère toutes les métriques business
     */
    public function getAllMetrics($startDate = null, $endDate = null) {
        return [
            'conversion' => $this->getConversionRate($startDate, $endDate),
            'retention' => $this->getRetentionRate($startDate),
            'match_rate' => $this->getMatchRate($startDate, $endDate),
            'engagement' => $this->getEngagementRate($startDate, $endDate),
            'period' => [
                'start' => $startDate ?? date('Y-m-d', strtotime('-30 days')),
                'end' => $endDate ?? date('Y-m-d')
            ]
        ];
    }
}

