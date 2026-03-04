<?php
/**
 * Service de modération du contenu des images (NSFW, violence, etc.)
 * Appel à l'API Sightengine pour analyse en production.
 * Pas de mock : si désactivé ou API indisponible, fail-open (allow + log).
 */

require_once __DIR__ . '/../core/Logger.php';

class ImageModerationService {
    private $enabled;
    private $apiUser;
    private $apiSecret;
    private $warnThreshold;
    private $blockThreshold;
    private $endpoint = 'https://api.sightengine.com/1.0/check.json';
    private $models = 'nudity,wad,gore'; // nudity, weapons-alcohol-drugs, gore

    public function __construct() {
        $this->enabled = filter_var($_ENV['IMAGE_MODERATION_ENABLED'] ?? 'false', FILTER_VALIDATE_BOOLEAN);
        $this->apiUser = $_ENV['SIGHTENGINE_API_USER'] ?? getenv('SIGHTENGINE_API_USER') ?: '';
        $this->apiSecret = $_ENV['SIGHTENGINE_API_SECRET'] ?? getenv('SIGHTENGINE_API_SECRET') ?: '';
        $this->warnThreshold = (float) ($_ENV['IMAGE_MODERATION_WARN_THRESHOLD'] ?? 0.5);
        $this->blockThreshold = (float) ($_ENV['IMAGE_MODERATION_BLOCK_THRESHOLD'] ?? 0.85);
    }

    /**
     * Analyse une image et retourne allow / warn / block.
     * @param string $filePath Chemin vers le fichier image temporaire
     * @return array { decision: 'allow'|'warn'|'block', reason?: string, reason_code?: string, score?: float, details?: array }
     */
    public function analyze($filePath) {
        $defaultAllow = [
            'decision' => 'allow',
            'reason' => null,
            'reason_code' => null,
            'score' => 0,
            'details' => [],
        ];

        if (!$this->enabled) {
            return $defaultAllow;
        }

        if (empty($this->apiUser) || empty($this->apiSecret)) {
            Logger::warning('ImageModerationService: API keys not configured, allowing upload (fail-open)');
            return $defaultAllow;
        }

        if (!is_readable($filePath) || !filesize($filePath)) {
            return $defaultAllow;
        }

        $mimeType = mime_content_type($filePath);
        $allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
        if (!in_array($mimeType, $allowedMimes)) {
            return $defaultAllow;
        }

        try {
            $output = $this->callSightengine($filePath);
        } catch (Throwable $e) {
            Logger::error('ImageModerationService: API call failed', [
                'message' => $e->getMessage(),
                'file' => $filePath,
            ]);
            return $defaultAllow;
        }

        return $this->mapResponseToDecision($output);
    }

    /**
     * Appel POST multipart à Sightengine.
     */
    private function callSightengine($filePath) {
        $cfile = new CURLFile($filePath, mime_content_type($filePath), basename($filePath));
        $params = [
            'media' => $cfile,
            'models' => $this->models,
            'api_user' => $this->apiUser,
            'api_secret' => $this->apiSecret,
        ];

        $ch = curl_init($this->endpoint);
        curl_setopt($ch, CURLOPT_POST, true);
        curl_setopt($ch, CURLOPT_POSTFIELDS, $params);
        curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
        curl_setopt($ch, CURLOPT_TIMEOUT, 15);
        curl_setopt($ch, CURLOPT_CONNECTTIMEOUT, 5);

        $response = curl_exec($ch);
        $httpCode = curl_getinfo($ch, CURLINFO_HTTP_CODE);
        $curlError = curl_error($ch);
        curl_close($ch);

        if ($curlError) {
            throw new Exception('Sightengine cURL error: ' . $curlError);
        }

        $data = json_decode($response, true);
        if (json_last_error() !== JSON_ERROR_NONE) {
            throw new Exception('Sightengine invalid JSON: ' . substr($response, 0, 200));
        }

        if ($httpCode >= 400) {
            $msg = $data['message'] ?? $data['error'] ?? 'HTTP ' . $httpCode;
            throw new Exception('Sightengine API error: ' . $msg);
        }

        return $data;
    }

    /**
     * Mappe la réponse Sightengine vers allow / warn / block.
     * Structure typique: { nudity: { raw, partial, safe }, type: { classes: [...] }, ... }
     */
    private function mapResponseToDecision(array $output) {
        $maxScore = 0.0;
        $details = [];

        // Nudity: raw + partial (Sightengine renvoie des probas 0-1)
        if (isset($output['nudity'])) {
            $n = $output['nudity'];
            $raw = isset($n['raw']) ? (float) $n['raw'] : 0;
            $partial = isset($n['partial']) ? (float) $n['partial'] : 0;
            $nudityScore = max($raw, $partial);
            $maxScore = max($maxScore, $nudityScore);
            $details['nudity'] = ['raw' => $raw, 'partial' => $partial];
        }

        // Weapon / alcohol / drugs (wad)
        if (isset($output['weapon']) && is_numeric($output['weapon'])) {
            $w = (float) $output['weapon'];
            $maxScore = max($maxScore, $w);
            $details['weapon'] = $w;
        }
        if (isset($output['alcohol']) && is_numeric($output['alcohol'])) {
            $a = (float) $output['alcohol'];
            $maxScore = max($maxScore, $a);
            $details['alcohol'] = $a;
        }
        if (isset($output['drugs']) && is_numeric($output['drugs'])) {
            $d = (float) $output['drugs'];
            $maxScore = max($maxScore, $d);
            $details['drugs'] = $d;
        }

        // Gore (gore model)
        if (isset($output['gore']) && is_numeric($output['gore'])) {
            $g = (float) $output['gore'];
            $maxScore = max($maxScore, $g);
            $details['gore'] = $g;
        }

        // Type "nudity" avec classes (format alternatif possible)
        if (isset($output['type']) && is_array($output['type'])) {
            foreach ($output['type'] as $type => $payload) {
                if (isset($payload['classes']) && is_array($payload['classes'])) {
                    foreach ($payload['classes'] as $class => $prob) {
                        if (is_numeric($prob)) {
                            $p = (float) $prob;
                            $maxScore = max($maxScore, $p);
                            $details[$type . '.' . $class] = $p;
                        }
                    }
                }
            }
        }

        $score = round($maxScore * 100);
        if ($maxScore >= $this->blockThreshold) {
            return [
                'decision' => 'block',
                'reason' => 'Contenu inapproprié détecté.',
                'reason_code' => 'IMAGE_MODERATION_BLOCK',
                'score' => $score,
                'details' => $details,
            ];
        }
        if ($maxScore >= $this->warnThreshold) {
            return [
                'decision' => 'warn',
                'reason' => 'Contenu potentiellement sensible.',
                'reason_code' => 'IMAGE_MODERATION_WARN',
                'score' => $score,
                'details' => $details,
            ];
        }
        return [
            'decision' => 'allow',
            'reason' => null,
            'reason_code' => null,
            'score' => $score,
            'details' => $details,
        ];
    }
}
