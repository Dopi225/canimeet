<?php

require_once __DIR__ . '/../core/SecurityService.php';

class CsrfController {
    /**
     * Génère un token CSRF
     */
    public function getToken($params = []) {
        if (session_status() === PHP_SESSION_NONE) {
            session_start();
        }
        
        $token = SecurityService::generateCsrfToken();
        
        Response::success([
            'token' => $token
        ]);
    }
}

