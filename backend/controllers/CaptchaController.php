<?php

require_once __DIR__ . '/../core/CaptchaService.php';

class CaptchaController {
    private $captchaService;
    
    public function __construct() {
        try {
            $this->captchaService = new CaptchaService();
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::__construct - Failed to initialize', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            // Ne pas throw - permettre le fonctionnement en mode dégradé
            $this->captchaService = null;
        } catch (Error $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::__construct - Fatal error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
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
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaController::generateChallenge - Degraded mode (no service)');
                }
                if (class_exists('Response')) {
                    Response::success([
                        'challenge' => $challenge
                    ]);
                } else {
                    http_response_code(200);
                    header('Content-Type: application/json');
                    echo json_encode(['success' => true, 'data' => ['challenge' => $challenge]]);
                    exit;
                }
                return;
            }
            
            $userId = $GLOBALS['current_user_id'] ?? null;
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            
            $challenge = $this->captchaService->generateChallenge($userId, $ipAddress);
            
            if (class_exists('Response')) {
                Response::success([
                    'challenge' => $challenge
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['challenge' => $challenge]]);
                exit;
            }
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::generateChallenge - Exception', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine()
                ]);
            }
            // En cas d'erreur, retourner quand même un challenge pour ne pas bloquer
            $challenge = bin2hex(random_bytes(16));
            if (class_exists('Response')) {
                Response::success([
                    'challenge' => $challenge
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['challenge' => $challenge]]);
                exit;
            }
        } catch (Error $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::generateChallenge - Fatal error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            $challenge = bin2hex(random_bytes(16));
            if (class_exists('Response')) {
                Response::success([
                    'challenge' => $challenge
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['challenge' => $challenge]]);
                exit;
            }
        }
    }
    
    /**
     * Vérifie si un captcha est requis pour une action
     */
    public function check($params = []) {
        try {
            if (!$this->captchaService) {
                // Mode dégradé : pas de captcha requis
                if (class_exists('Logger')) {
                    Logger::warning('CaptchaController::check - Degraded mode (no service)');
                }
                if (class_exists('Response')) {
                    Response::success([
                        'requires_captcha' => false
                    ]);
                } else {
                    http_response_code(200);
                    header('Content-Type: application/json');
                    echo json_encode(['success' => true, 'data' => ['requires_captcha' => false]]);
                    exit;
                }
                return;
            }
            
            $userId = $GLOBALS['current_user_id'] ?? null;
            $ipAddress = $_SERVER['REMOTE_ADDR'] ?? 'unknown';
            $action = $_GET['action'] ?? 'default';
            
            $requires = $this->captchaService->requiresCaptcha($userId, $ipAddress, $action);
            
            if (class_exists('Response')) {
                Response::success([
                    'requires_captcha' => $requires
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['requires_captcha' => $requires]]);
                exit;
            }
        } catch (Exception $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::check - Exception', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString(),
                    'file' => $e->getFile(),
                    'line' => $e->getLine()
                ]);
            }
            // En cas d'erreur, retourner false (pas de captcha requis) pour ne pas bloquer
            if (class_exists('Response')) {
                Response::success([
                    'requires_captcha' => false
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['requires_captcha' => false]]);
                exit;
            }
        } catch (Error $e) {
            if (class_exists('Logger')) {
                Logger::error('CaptchaController::check - Fatal error', [
                    'error' => $e->getMessage(),
                    'trace' => $e->getTraceAsString()
                ]);
            }
            if (class_exists('Response')) {
                Response::success([
                    'requires_captcha' => false
                ]);
            } else {
                http_response_code(200);
                header('Content-Type: application/json');
                echo json_encode(['success' => true, 'data' => ['requires_captcha' => false]]);
                exit;
            }
        }
    }
}

