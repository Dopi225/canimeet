<?php
/**
 * Service d'optimisation d'images - AUDIT 2025
 * Gère : compression, redimensionnement, génération WebP, thumbnails
 */

require_once __DIR__ . '/../core/Logger.php';

class ImageService {
    /**
     * Optimise une image : redimensionne, compresse et génère WebP + thumbnails
     * AUDIT 2025 : Service centralisé pour optimisation d'images
     * 
     * @param string $filePath Chemin du fichier source
     * @param int $maxWidth Largeur maximale (défaut: 1200)
     * @param int $quality Qualité de compression 0-100 (défaut: 85)
     * @return array ['original' => path, 'webp' => path|null, 'thumbnails' => [paths]]
     */
    public static function optimizeImage($filePath, $maxWidth = 1200, $quality = 85) {
        if (!file_exists($filePath)) {
            throw new Exception('Fichier introuvable: ' . $filePath);
        }
        
        if (!extension_loaded('gd')) {
            Logger::warning('ImageService::optimizeImage - Extension GD non disponible');
            return ['original' => $filePath, 'webp' => null, 'thumbnails' => []];
        }
        
        $mimeType = mime_content_type($filePath);
        if (!in_array($mimeType, ['image/jpeg', 'image/png', 'image/gif', 'image/webp'])) {
            throw new Exception('Type d\'image non supporté: ' . $mimeType);
        }
        
        $result = [
            'original' => $filePath,
            'webp' => null,
            'thumbnails' => []
        ];
        
        try {
            // Charger l'image source
            $sourceImage = self::loadImage($filePath, $mimeType);
            if (!$sourceImage) {
                throw new Exception('Impossible de charger l\'image');
            }
            
            $originalWidth = imagesx($sourceImage);
            $originalHeight = imagesy($sourceImage);
            
            // Calculer les nouvelles dimensions
            $ratio = min($maxWidth / $originalWidth, $maxWidth / $originalHeight);
            $newWidth = (int)($originalWidth * $ratio);
            $newHeight = (int)($originalHeight * $ratio);
            
            // Si l'image est déjà plus petite, ne pas la redimensionner
            if ($originalWidth <= $maxWidth && $originalHeight <= $maxWidth) {
                $newWidth = $originalWidth;
                $newHeight = $originalHeight;
            }
            
            // Créer l'image redimensionnée
            $resizedImage = imagecreatetruecolor($newWidth, $newHeight);
            
            // Préserver la transparence pour PNG
            if ($mimeType === 'image/png') {
                imagealphablending($resizedImage, false);
                imagesavealpha($resizedImage, true);
                $transparent = imagecolorallocatealpha($resizedImage, 255, 255, 255, 127);
                imagefilledrectangle($resizedImage, 0, 0, $newWidth, $newHeight, $transparent);
            }
            
            // Redimensionner
            imagecopyresampled(
                $resizedImage, $sourceImage,
                0, 0, 0, 0,
                $newWidth, $newHeight,
                $originalWidth, $originalHeight
            );
            
            // Sauvegarder l'image optimisée (remplace l'original)
            $saved = self::saveImage($resizedImage, $filePath, $mimeType, $quality);
            
            // Générer WebP si supporté
            if (function_exists('imagewebp')) {
                $webpPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $filePath);
                if (imagewebp($resizedImage, $webpPath, $quality)) {
                    $result['webp'] = $webpPath;
                }
            }
            
            // Générer thumbnails (200x200, 400x400, 800x800)
            $thumbnailSizes = [200, 400, 800];
            foreach ($thumbnailSizes as $size) {
                if ($newWidth >= $size || $newHeight >= $size) {
                    $thumbPath = self::generateThumbnail($resizedImage, $filePath, $size, $mimeType, $quality);
                    if ($thumbPath) {
                        $result['thumbnails'][] = $thumbPath;
                    }
                }
            }
            
            // Libérer la mémoire
            imagedestroy($sourceImage);
            imagedestroy($resizedImage);
            
            return $result;
        } catch (Exception $e) {
            Logger::error('ImageService::optimizeImage - Erreur: ' . $e->getMessage(), [
                'file' => $filePath
            ]);
            throw $e;
        }
    }
    
    /**
     * Charge une image selon son type MIME
     */
    private static function loadImage($filePath, $mimeType) {
        switch ($mimeType) {
            case 'image/jpeg':
                return imagecreatefromjpeg($filePath);
            case 'image/png':
                return imagecreatefrompng($filePath);
            case 'image/gif':
                return imagecreatefromgif($filePath);
            case 'image/webp':
                if (function_exists('imagecreatefromwebp')) {
                    return imagecreatefromwebp($filePath);
                }
                break;
        }
        return false;
    }
    
    /**
     * Sauvegarde une image selon son type
     */
    private static function saveImage($image, $filePath, $mimeType, $quality) {
        switch ($mimeType) {
            case 'image/jpeg':
                return imagejpeg($image, $filePath, $quality);
            case 'image/png':
                return imagepng($image, $filePath, 6); // Compression niveau 6
            case 'image/gif':
                return imagegif($image, $filePath);
            case 'image/webp':
                if (function_exists('imagewebp')) {
                    return imagewebp($image, $filePath, $quality);
                }
                break;
        }
        return false;
    }
    
    /**
     * Génère un thumbnail d'une taille spécifique
     */
    private static function generateThumbnail($sourceImage, $originalPath, $size, $mimeType, $quality) {
        $sourceWidth = imagesx($sourceImage);
        $sourceHeight = imagesy($sourceImage);
        
        // Calculer les dimensions du thumbnail (carré)
        $thumbSize = min($sourceWidth, $sourceHeight, $size);
        $thumbX = (int)(($sourceWidth - $thumbSize) / 2);
        $thumbY = (int)(($sourceHeight - $thumbSize) / 2);
        
        // Créer le thumbnail
        $thumbnail = imagecreatetruecolor($thumbSize, $thumbSize);
        
        // Préserver la transparence
        if ($mimeType === 'image/png') {
            imagealphablending($thumbnail, false);
            imagesavealpha($thumbnail, true);
            $transparent = imagecolorallocatealpha($thumbnail, 255, 255, 255, 127);
            imagefilledrectangle($thumbnail, 0, 0, $thumbSize, $thumbSize, $transparent);
        }
        
        // Copier et redimensionner
        imagecopyresampled(
            $thumbnail, $sourceImage,
            0, 0, $thumbX, $thumbY,
            $thumbSize, $thumbSize,
            $thumbSize, $thumbSize
        );
        
        // Générer le chemin du thumbnail
        $pathInfo = pathinfo($originalPath);
        $thumbPath = $pathInfo['dirname'] . '/' . $pathInfo['filename'] . '_' . $size . 'x' . $size . '.' . $pathInfo['extension'];
        
        // Sauvegarder
        $saved = self::saveImage($thumbnail, $thumbPath, $mimeType, $quality);
        
        // Générer aussi en WebP si supporté
        if (function_exists('imagewebp') && $saved) {
            $webpThumbPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $thumbPath);
            imagewebp($thumbnail, $webpThumbPath, $quality);
        }
        
        imagedestroy($thumbnail);
        
        return $saved ? $thumbPath : null;
    }
}

