<?php

require_once __DIR__ . '/../core/CaptchaService.php';

class CaptchaController {
    private $captchaService;
    
    public function __construct() {
        try {
            $this->captchaService = new CaptchaService();
        } catch (Exception $e) {
            Logger::error('CaptchaController::__construct - Failed to initialize', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            // Ne pas throw - permettre le fonctionnement en mode dégradé
            $this->captchaService = null;
        } catch (Error $e) {
            Logger::error('CaptchaController::__construct - Fatal error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            $this->captchaService = null;
        }
    }
    
    /**
     * Génère un challenge captcha
     */
    public function generateChallenge($params = []) {
        try {
            if (!$this->captchaService) {
                // Mode dégradé : générer un challenge simple sans DB
                $challenge = bin2hex(random_bytes(16));
                Logger::warning('CaptchaController::generateChallenge - Degraded mode (no service)');
                Response::success([
                    'challenge' => $challenge
                ]);
                return;
            }
            
            $userId = $GLOBALS['current_user_id'] ?? null;
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            
            $challenge = $this->captchaService->generateChallenge($userId, $ipAddress);
            
            Response::success([
                'challenge' => $challenge
            ]);
        } catch (Exception $e) {
            Logger::error('CaptchaController::generateChallenge - Exception', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ]);
            // En cas d'erreur, retourner quand même un challenge pour ne pas bloquer
            Response::success([
                'challenge' => bin2hex(random_bytes(16))
            ]);
        } catch (Error $e) {
            Logger::error('CaptchaController::generateChallenge - Fatal error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::success([
                'challenge' => bin2hex(random_bytes(16))
            ]);
        }
    }
    
    /**
     * Vérifie si un captcha est requis pour une action
     */
    public function check($params = []) {
        try {
            if (!$this->captchaService) {
                // Mode dégradé : pas de captcha requis
                Logger::warning('CaptchaController::check - Degraded mode (no service)');
                Response::success([
                    'requires_captcha' => false
                ]);
                return;
            }
            
            $userId = $GLOBALS['current_user_id'] ?? null;
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            $action = $_GET['action'] ?? 'default';
            
            $requires = $this->captchaService->requiresCaptcha($userId, $ipAddress, $action);
            
            Response::success([
                'requires_captcha' => $requires
            ]);
        } catch (Exception $e) {
            Logger::error('CaptchaController::check - Exception', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
                'file' => $e->getFile(),
                'line' => $e->getLine()
            ]);
            // En cas d'erreur, retourner false (pas de captcha requis) pour ne pas bloquer
            Response::success([
                'requires_captcha' => false
            ]);
        } catch (Error $e) {
            Logger::error('CaptchaController::check - Fatal error', [
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString()
            ]);
            Response::success([
                'requires_captcha' => false
            ]);
        }
    }
}

