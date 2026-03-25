<?php

class ShareController {
    private function getFrontendBaseUrl(): string {
        $config = require __DIR__ . '/../config/config.php';
        return rtrim((string)($config['frontend_url'] ?? 'https://inwoof.app'), '/');
    }

    private function detectOrigin(): array {
        $scheme = 'http';
        if (
            (!empty($_SERVER['HTTPS']) && strtolower((string)$_SERVER['HTTPS']) !== 'off') ||
            (!empty($_SERVER['HTTP_X_FORWARDED_PROTO']) && strtolower((string)$_SERVER['HTTP_X_FORWARDED_PROTO']) === 'https') ||
            (!empty($_SERVER['SERVER_PORT']) && (int)$_SERVER['SERVER_PORT'] === 443)
        ) {
            $scheme = 'https';
        }
        $host = $_SERVER['HTTP_HOST'] ?? 'localhost';
        $origin = $scheme . '://' . $host;

        $requestPath = parse_url($_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH) ?: '';
        $prefix = '';
        if (strpos($requestPath, '/api') === 0) $prefix = '/api';
        if (strpos($requestPath, '/backend/public') === 0) $prefix = '/backend/public';

        return [$origin, $prefix, $requestPath];
    }

    private function fetchActivityPublic(?int $activityId): ?array {
        if (!$activityId) return null;
        $db = Database::getInstance();
        try {
            return $db->fetchOne(
                "SELECT a.id, a.title, a.description, a.activity_date, a.location_name, a.activity_type,
                        a.is_active,
                        u.first_name as owner_first_name, u.last_name as owner_last_name, u.profile_picture_url as owner_picture,
                        p.name as pet_name, p.profile_picture_url as pet_picture
                 FROM activities a
                 JOIN users u ON a.user_id = u.id
                 JOIN pets p ON a.pet_id = p.id
                 WHERE a.id = ?
                 LIMIT 1",
                [$activityId]
            );
        } catch (Exception $e) {
            return null;
        }
    }

    /**
     * Page de partage Open Graph pour une activité.
     * Route: GET /share/activity/{id}
     * Appel typique via proxy: /api/share/activity/{id}
     *
     * But:
     * - Fournir des balises OG pour Facebook/WhatsApp/Discord/etc.
     * - Rediriger un humain vers l’app SPA (/activities/{id}) sans casser les scrapers.
     */
    public function activity($params) {
        $activityId = $params['id'] ?? null;
        $activityId = is_numeric($activityId) ? (int)$activityId : null;
        $activity = $this->fetchActivityPublic($activityId);

        [$origin, $prefix, $requestPath] = $this->detectOrigin();

        $shareUrl = $origin . $requestPath;
        $frontendBase = $this->getFrontendBaseUrl();
        $appUrl = $frontendBase . '/a/' . ($activityId ? $activityId : '');

        $fallbackTitle = 'INWOOF — Activité';
        $fallbackDesc = 'Découvrez et rejoignez cette activité sur INWOOF.';
        // Bannière OG dédiée (générée) — fallback sur l’icône si besoin
        $fallbackImage = $activityId
            ? ($origin . $prefix . '/share/activity/' . $activityId . '/og.png')
            : ($origin . '/icon-512.png');

        $title = $fallbackTitle;
        $desc = $fallbackDesc;
        $image = $fallbackImage;

        if (is_array($activity) && !empty($activity)) {
            if (isset($activity['is_active']) && (int)$activity['is_active'] === 0) {
                // Activité désactivée → rester en fallback mais garder l’URL app
                $title = $fallbackTitle;
                $desc = 'Cette activité n’est plus disponible.';
            } else {
                $rawTitle = trim((string)($activity['title'] ?? ''));
                $title = $rawTitle !== '' ? ('INWOOF — ' . $rawTitle) : $fallbackTitle;

                $rawDesc = trim((string)($activity['description'] ?? ''));
                if ($rawDesc === '') {
                    $when = !empty($activity['activity_date']) ? date('d/m/Y H:i', strtotime($activity['activity_date'])) : '';
                    $where = trim((string)($activity['location_name'] ?? ''));
                    $desc = trim('Activité ' . ($activity['activity_type'] ?? '') . '. ' . $when . ($where ? ' — ' . $where : ''));
                    if ($desc === '') $desc = $fallbackDesc;
                } else {
                    // Limiter longueur OG
                    $desc = mb_substr($rawDesc, 0, 180, 'UTF-8');
                }

                // Image: bannière OG dédiée (générée)
                $image = $origin . $prefix . '/share/activity/' . $activityId . '/og.png';
            }
        } else {
            // ID invalide ou pas trouvé
            if (!$activityId) {
                $appUrl = $frontendBase . '/activities';
                $shareUrl = $origin . $requestPath;
                $title = 'INWOOF — Partage';
                $desc = 'Lien de partage invalide.';
            } else {
                $title = 'INWOOF — Activité introuvable';
                $desc = 'Cette activité n’existe pas ou n’est plus accessible.';
            }
        }

        // Échapper pour HTML
        $e = function($v) {
            return htmlspecialchars((string)$v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        };

        // Détection bot pour ne pas rediriger instantanément les scrapers
        $ua = strtolower((string)($_SERVER['HTTP_USER_AGENT'] ?? ''));
        $isBot = preg_match('/facebookexternalhit|facebot|twitterbot|slackbot|whatsapp|telegrambot|discordbot|linkedinbot|pinterest|vkshare/i', $ua) === 1;

        // Override middleware JSON
        header('Content-Type: text/html; charset=utf-8');
        header('Cache-Control: public, max-age=60'); // 1 minute (safe)

        http_response_code($activityId ? 200 : 404);

        echo "<!doctype html>\n";
        echo "<html lang=\"fr\">\n";
        echo "<head>\n";
        echo "  <meta charset=\"UTF-8\" />\n";
        echo "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n";
        echo "  <title>" . $e($title) . "</title>\n";
        echo "  <meta name=\"description\" content=\"" . $e($desc) . "\" />\n";
        echo "  <link rel=\"icon\" href=\"/icon-192.png\" />\n";
        echo "  <link rel=\"canonical\" href=\"" . $e($appUrl) . "\" />\n";
        echo "  <meta property=\"og:type\" content=\"website\" />\n";
        echo "  <meta property=\"og:site_name\" content=\"INWOOF\" />\n";
        echo "  <meta property=\"og:title\" content=\"" . $e($title) . "\" />\n";
        echo "  <meta property=\"og:description\" content=\"" . $e($desc) . "\" />\n";
        echo "  <meta property=\"og:image\" content=\"" . $e($image) . "\" />\n";
        echo "  <meta property=\"og:image:width\" content=\"1200\" />\n";
        echo "  <meta property=\"og:image:height\" content=\"630\" />\n";
        echo "  <meta property=\"og:image:alt\" content=\"Bannière activité INWOOF\" />\n";
        echo "  <meta property=\"og:url\" content=\"" . $e($shareUrl) . "\" />\n";
        echo "  <meta name=\"twitter:card\" content=\"summary_large_image\" />\n";
        echo "  <meta name=\"twitter:title\" content=\"" . $e($title) . "\" />\n";
        echo "  <meta name=\"twitter:description\" content=\"" . $e($desc) . "\" />\n";
        echo "  <meta name=\"twitter:image\" content=\"" . $e($image) . "\" />\n";
        echo "</head>\n";
        echo "<body style=\"font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; padding: 24px;\">\n";
        echo "  <h1 style=\"margin: 0 0 8px; font-size: 20px;\">" . $e($title) . "</h1>\n";
        echo "  <p style=\"margin: 0 0 16px; color: #444;\">" . $e($desc) . "</p>\n";
        echo "  <p style=\"margin: 0 0 16px;\"><a href=\"" . $e($appUrl) . "\">Ouvrir l’activité</a></p>\n";

        if (!$isBot) {
            echo "  <script>\n";
            echo "    // Redirection rapide pour les humains, tout en laissant le temps aux scrapers de lire les OG tags.\n";
            echo "    setTimeout(function(){ window.location.replace(" . json_encode($appUrl) . "); }, 50);\n";
            echo "  </script>\n";
        }

        echo "</body>\n";
        echo "</html>\n";
        exit;
    }

    /**
     * Image OG dédiée (PNG) pour une activité.
     * Route: GET /share/activity/{id}/og.png
     */
    public function activityOgImage($params) {
        $activityId = $params['id'] ?? null;
        $activityId = is_numeric($activityId) ? (int)$activityId : null;

        [$origin, $prefix] = $this->detectOrigin();
        $activity = $this->fetchActivityPublic($activityId);

        $w = 1200;
        $h = 630;

        // Si GD n’est pas dispo, fallback sur une image statique existante
        if (!function_exists('imagecreatetruecolor')) {
            header('Location: ' . $origin . '/icon-512.png', true, 302);
            exit;
        }

        $im = imagecreatetruecolor($w, $h);
        if (!$im) {
            header('Location: ' . $origin . '/icon-512.png', true, 302);
            exit;
        }

        // Alpha
        imagealphablending($im, true);
        imagesavealpha($im, true);

        // Helpers (sans dépendance TTF, compatible GD “vanilla”)
        $strlen = function($s) {
            return function_exists('mb_strlen') ? mb_strlen($s, 'UTF-8') : strlen($s);
        };
        $substr = function($s, $start, $len) {
            return function_exists('mb_substr') ? mb_substr($s, $start, $len, 'UTF-8') : substr($s, $start, $len);
        };
        $wrapLines = function($text, $font, $maxWidthPx, $maxLines = 3) use ($strlen, $substr) {
            $text = trim((string)$text);
            if ($text === '') return [];
            $words = preg_split('/\s+/', $text) ?: [];
            $lines = [];
            $current = '';
            $fw = imagefontwidth($font);

            foreach ($words as $word) {
                $candidate = $current === '' ? $word : ($current . ' ' . $word);
                $candidateW = $strlen($candidate) * $fw;
                if ($candidateW <= $maxWidthPx) {
                    $current = $candidate;
                } else {
                    if ($current !== '') $lines[] = $current;
                    $current = $word;
                    if (count($lines) >= $maxLines) break;
                }
            }
            if ($current !== '' && count($lines) < $maxLines) $lines[] = $current;

            // Ellipsis si trop long
            if (count($lines) === $maxLines && count($words) > 0) {
                $last = $lines[$maxLines - 1] ?? '';
                while ($strlen($last . '…') * $fw > $maxWidthPx && $strlen($last) > 0) {
                    $last = $substr($last, 0, $strlen($last) - 1);
                }
                $lines[$maxLines - 1] = rtrim($last) . '…';
            }
            return $lines;
        };
        $drawRoundedRect = function($x, $y, $rw, $rh, $r, $color) use ($im) {
            // centre
            imagefilledrectangle($im, $x + $r, $y, $x + $rw - $r, $y + $rh, $color);
            imagefilledrectangle($im, $x, $y + $r, $x + $rw, $y + $rh - $r, $color);
            // corners
            imagefilledellipse($im, $x + $r, $y + $r, $r * 2, $r * 2, $color);
            imagefilledellipse($im, $x + $rw - $r, $y + $r, $r * 2, $r * 2, $color);
            imagefilledellipse($im, $x + $r, $y + $rh - $r, $r * 2, $r * 2, $color);
            imagefilledellipse($im, $x + $rw - $r, $y + $rh - $r, $r * 2, $r * 2, $color);
        };
        $drawPaw = function($cx, $cy, $size, $color) use ($im) {
            // Simple paw: 4 toes + pad
            $toe = (int)max(6, $size * 0.16);
            $padW = (int)max(18, $size * 0.42);
            $padH = (int)max(14, $size * 0.34);
            imagefilledellipse($im, $cx - (int)($size * 0.28), $cy - (int)($size * 0.30), $toe, $toe, $color);
            imagefilledellipse($im, $cx - (int)($size * 0.10), $cy - (int)($size * 0.36), $toe, $toe, $color);
            imagefilledellipse($im, $cx + (int)($size * 0.10), $cy - (int)($size * 0.36), $toe, $toe, $color);
            imagefilledellipse($im, $cx + (int)($size * 0.28), $cy - (int)($size * 0.30), $toe, $toe, $color);
            imagefilledellipse($im, $cx, $cy, $padW, $padH, $color);
        };
        $drawCalendar = function($x, $y, $s, $stroke, $fill) use ($im) {
            // Calendar icon
            imagefilledrectangle($im, $x, $y + (int)($s * 0.25), $x + $s, $y + $s, $fill);
            imagerectangle($im, $x, $y + (int)($s * 0.25), $x + $s, $y + $s, $stroke);
            // top bar
            imagefilledrectangle($im, $x, $y, $x + $s, $y + (int)($s * 0.25), $stroke);
            // rings
            imagefilledrectangle($im, $x + (int)($s * 0.18), $y, $x + (int)($s * 0.30), $y + (int)($s * 0.16), $fill);
            imagefilledrectangle($im, $x + (int)($s * 0.70), $y, $x + (int)($s * 0.82), $y + (int)($s * 0.16), $fill);
        };
        $drawPin = function($x, $y, $s, $stroke, $fill) use ($im) {
            // Pin: circle + triangle
            $cx = $x + (int)($s / 2);
            $cy = $y + (int)($s * 0.40);
            imagefilledellipse($im, $cx, $cy, (int)($s * 0.62), (int)($s * 0.62), $fill);
            imageellipse($im, $cx, $cy, (int)($s * 0.62), (int)($s * 0.62), $stroke);
            $points = [
                $cx, $y + $s,
                $x + (int)($s * 0.30), $y + (int)($s * 0.55),
                $x + (int)($s * 0.70), $y + (int)($s * 0.55),
            ];
            imagefilledpolygon($im, $points, 3, $fill);
            imagepolygon($im, $points, 3, $stroke);
            imagefilledellipse($im, $cx, $cy, (int)($s * 0.22), (int)($s * 0.22), $stroke);
        };

        // Palette
        $white = imagecolorallocate($im, 255, 255, 255);
        $bgA = [16, 185, 129];
        $bgB = [59, 130, 246];
        $glass = imagecolorallocatealpha($im, 255, 255, 255, 42);
        $glassBorder = imagecolorallocatealpha($im, 255, 255, 255, 70);
        $shadow = imagecolorallocatealpha($im, 0, 0, 0, 105);
        $textStrong = imagecolorallocate($im, 255, 255, 255);
        $textBody = imagecolorallocatealpha($im, 255, 255, 255, 15);
        $chipFill = imagecolorallocatealpha($im, 0, 0, 0, 95);

        // Fond gradient + léger "noise" (points)
        for ($y = 0; $y < $h; $y++) {
            $t = $y / max(1, ($h - 1));
            $r = (int)((1 - $t) * $bgA[0] + $t * $bgB[0]);
            $g = (int)((1 - $t) * $bgA[1] + $t * $bgB[1]);
            $b = (int)((1 - $t) * $bgA[2] + $t * $bgB[2]);
            $c = imagecolorallocate($im, $r, $g, $b);
            imageline($im, 0, $y, $w, $y, $c);
        }
        $noise = imagecolorallocatealpha($im, 255, 255, 255, 115);
        for ($i = 0; $i < 1400; $i++) {
            imagesetpixel($im, rand(0, $w - 1), rand(0, $h - 1), $noise);
        }

        // Données activité
        $title = 'Activité';
        $when = '';
        $where = '';
        $typeLabel = '';

        $typeMap = [
            'walk' => 'Promenade',
            'breeding' => 'Saillie',
            'meetup' => 'Rencontre',
            'other' => 'Activité',
        ];

        if (is_array($activity) && !empty($activity) && (!isset($activity['is_active']) || (int)$activity['is_active'] === 1)) {
            $rawTitle = trim((string)($activity['title'] ?? ''));
            $title = $rawTitle !== '' ? $rawTitle : 'Activité';
            $when = !empty($activity['activity_date']) ? date('d/m/Y H:i', strtotime($activity['activity_date'])) : '';
            $where = trim((string)($activity['location_name'] ?? ''));
            $typeKey = (string)($activity['activity_type'] ?? '');
            $typeLabel = $typeMap[$typeKey] ?? ($typeKey !== '' ? $typeKey : '');
        } elseif ($activityId) {
            $title = 'Activité introuvable';
            $when = '';
            $where = 'Ce lien n’est plus valide.';
            $typeLabel = '';
        } else {
            $title = 'Lien de partage invalide';
            $where = 'INWOOF';
            $typeLabel = '';
        }

        // Layout
        $pad = 64;
        $cardX = $pad;
        $cardY = 120;
        $cardW = $w - ($pad * 2);
        $cardH = 390;
        $radius = 28;

        // Shadow card
        $drawRoundedRect($cardX + 10, $cardY + 14, $cardW, $cardH, $radius, $shadow);
        // Glass card
        $drawRoundedRect($cardX, $cardY, $cardW, $cardH, $radius, $glass);
        // Border
        imagerectangle($im, $cardX + 2, $cardY + 2, $cardX + $cardW - 2, $cardY + $cardH - 2, $glassBorder);

        // Logo block (cercle + patte)
        $logoCx = $cardX + 62;
        $logoCy = $cardY + 62;
        $logoBg = imagecolorallocatealpha($im, 255, 255, 255, 78);
        imagefilledellipse($im, $logoCx, $logoCy, 88, 88, $logoBg);
        $drawPaw($logoCx, $logoCy + 4, 92, $white);

        // Brand
        imagestring($im, 5, $cardX + 118, $cardY + 40, 'INWOOF', $textStrong);

        // Badge type (en haut à droite)
        if ($typeLabel !== '') {
            $chipText = $typeLabel;
            $fontChip = 3;
            $chipW = ($strlen($chipText) * imagefontwidth($fontChip)) + 22;
            $chipH = imagefontheight($fontChip) + 12;
            $chipX = $cardX + $cardW - $chipW - 26;
            $chipY = $cardY + 34;
            $drawRoundedRect($chipX, $chipY, $chipW, $chipH, 14, $chipFill);
            imagestring($im, $fontChip, $chipX + 11, $chipY + 6, $chipText, $white);
        }

        // Title (wrap)
        $titleLines = $wrapLines($title, 5, $cardW - 180, 2);
        $tx = $cardX + 60;
        $ty = $cardY + 130;
        foreach ($titleLines as $i => $line) {
            imagestring($im, 5, $tx, $ty + ($i * 20), $line, $textStrong);
        }

        // Meta rows with pictos
        $metaFont = 4;
        $iconSize = 26;
        $rowY = $cardY + 210;
        $rowX = $cardX + 60;
        $iconStroke = imagecolorallocatealpha($im, 255, 255, 255, 10);
        $iconFill = imagecolorallocatealpha($im, 255, 255, 255, 60);

        if ($when !== '') {
            $drawCalendar($rowX, $rowY, $iconSize, $iconStroke, $iconFill);
            imagestring($im, $metaFont, $rowX + $iconSize + 14, $rowY + 4, $when, $textBody);
            $rowY += 44;
        }
        if ($where !== '') {
            $drawPin($rowX, $rowY, $iconSize, $iconStroke, $iconFill);
            $whereLines = $wrapLines($where, $metaFont, $cardW - 160, 2);
            foreach ($whereLines as $i => $line) {
                imagestring($im, $metaFont, $rowX + $iconSize + 14, $rowY + 4 + ($i * 16), $line, $textBody);
            }
        }

        // CTA pill
        $cta = 'Ouvrir dans INWOOF';
        $ctaFont = 4;
        $ctaW = ($strlen($cta) * imagefontwidth($ctaFont)) + 34;
        $ctaH = imagefontheight($ctaFont) + 18;
        $ctaX = $cardX + 60;
        $ctaY = $cardY + $cardH - $ctaH - 28;
        $ctaFill = imagecolorallocatealpha($im, 0, 0, 0, 70);
        $drawRoundedRect($ctaX, $ctaY, $ctaW, $ctaH, 18, $ctaFill);
        imagestring($im, $ctaFont, $ctaX + 17, $ctaY + 9, $cta, $white);

        // Footer / URL hint
        $urlHint = $this->getFrontendBaseUrl() . '/a/' . ($activityId ? $activityId : '');
        imagestring($im, 3, $pad, $h - 48, $urlHint, imagecolorallocatealpha($im, 255, 255, 255, 55));

        // Headers image
        header('Content-Type: image/png');
        header('Cache-Control: public, max-age=300'); // 5 minutes (safe)

        imagepng($im);
        imagedestroy($im);
        exit;
    }
}


