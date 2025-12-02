<?php
/**
 * Script de nettoyage des données de sécurité expirées
 * À exécuter via cron quotidiennement
 */

require_once __DIR__ . '/../core/Database.php';
require_once __DIR__ . '/../core/Logger.php';

Logger::init();

try {
    $db = Database::getInstance();
    
    // Nettoyer les JWT révoqués expirés
    $db->query("DELETE FROM jwt_blacklist WHERE expires_at < NOW()");
    $jwtDeleted = $db->getConnection()->rowCount();
    
    // Nettoyer les refresh tokens expirés
    $db->query("DELETE FROM refresh_tokens WHERE expires_at < NOW()");
    $refreshDeleted = $db->getConnection()->rowCount();
    
    // Nettoyer les challenges captcha expirés
    $db->query("DELETE FROM captcha_challenges WHERE expires_at < NOW()");
    $captchaDeleted = $db->getConnection()->rowCount();
    
    // Nettoyer les blocages IP expirés
    $db->query("DELETE FROM ip_blocks WHERE expires_at < NOW()");
    $ipBlocksDeleted = $db->getConnection()->rowCount();
    
    // Nettoyer les logs de comportement anciens (garder 90 jours)
    $db->query("DELETE FROM behavior_logs WHERE created_at < DATE_SUB(NOW(), INTERVAL 90 DAY)");
    $logsDeleted = $db->getConnection()->rowCount();
    
    Logger::info('Security cleanup completed', [
        'jwt_blacklist_deleted' => $jwtDeleted,
        'refresh_tokens_deleted' => $refreshDeleted,
        'captcha_challenges_deleted' => $captchaDeleted,
        'ip_blocks_deleted' => $ipBlocksDeleted,
        'behavior_logs_deleted' => $logsDeleted
    ]);
    
    echo json_encode([
        'success' => true,
        'deleted' => [
            'jwt_blacklist' => $jwtDeleted,
            'refresh_tokens' => $refreshDeleted,
            'captcha_challenges' => $captchaDeleted,
            'ip_blocks' => $ipBlocksDeleted,
            'behavior_logs' => $logsDeleted
        ]
    ]);
} catch (Exception $e) {
    Logger::error('Security cleanup failed', ['error' => $e->getMessage()]);
    http_response_code(500);
    echo json_encode(['success' => false, 'error' => $e->getMessage()]);
}

