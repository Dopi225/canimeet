<?php

class CsrfController {
    /**
     * Génère un token CSRF
     */
    public function getToken($params = []) {
        try {
            // Vérifier que SecurityService est disponible
            if (!class_exists('SecurityService')) {
                require_once __DIR__ . '/../core/SecurityService.php';
            }
            
            // Vérifier que Response est disponible
            if (!class_exists('Response')) {
                require_once __DIR__ . '/../core/Response.php';
            }
            
            // Démarrer la session si nécessaire
            if (session_status() === PHP_SESSION_NONE) {
                @session_start();
            }
            
            // Générer le token CSRF
            $token = SecurityService::generateCsrfToken();
            
            Response::success([
                'token' => $token
            ]);
        } catch (Exception $e) {
            // Logger l'erreur si Logger est disponible
            if (class_exists('Logger')) {
                Logger::error('CsrfController::getToken - Error', [
                    'error' => $e->getMessage(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine()
                ]);
            }
            
            // Répondre avec une erreur
            if (class_exists('Response')) {
                Response::error('Failed to generate CSRF token', 500);
            } else {
                http_response_code(500);
                header('Content-Type: application/json');
                echo json_encode([
                    'success' => false,
                    'error' => 'Failed to generate CSRF token'
                ]);
                exit;
            }
        }
    }
}

