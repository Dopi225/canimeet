<?php
/**
 * Service de gestion des uploads de fichiers (images)
 * 
 * Ce service gère :
 * - La validation des fichiers uploadés (taille, type MIME)
 * - La compression et redimensionnement automatique des images
 * - Le stockage sécurisé des fichiers
 * - La suppression des fichiers
 * 
 * Formats supportés : JPEG, PNG, GIF, WebP
 * Compression : Utilise la bibliothèque GD de PHP pour redimensionner
 * et compresser les images avant stockage, réduisant ainsi l'espace disque
 * et améliorant les performances de chargement.
 * 
 * @package Core
 */

class FileUpload {
    private $config;
    // Dimensions maximales pour le redimensionnement (Full HD)
    private $maxWidth = 1920;
    private $maxHeight = 1080;
    // Qualité de compression JPEG (0-100, 85 = bon compromis qualité/taille)
    private $quality = 85;

    public function __construct() {
        $config = require __DIR__ . '/../config/config.php';
        $this->config = $config['upload'];
    }

    /**
     * Upload et traite un fichier image
     * 
     * Processus :
     * 1. Validation de l'upload (erreurs PHP)
     * 2. Vérification de la taille (max_size depuis config)
     * 3. Vérification du type MIME (formats autorisés)
     * 4. Génération d'un nom de fichier unique (uniqid + timestamp)
     * 5. Création du dossier de destination si nécessaire
     * 6. Compression et redimensionnement automatique
     * 7. Sauvegarde du fichier traité
     * 
     * @param array $file Tableau $_FILES['fieldname']
     * @param string $subfolder Sous-dossier pour organiser les uploads (ex: 'pets/', 'messages/')
     * @return string Chemin relatif du fichier sauvegardé (ex: '/uploads/pets/abc123.jpg')
     * @throws Exception Si l'upload échoue (validation, taille, type, compression)
     */
    public function upload($file, $subfolder = '') {
        // Vérifier les erreurs d'upload PHP
        if (!isset($file['error']) || $file['error'] !== UPLOAD_ERR_OK) {
            throw new Exception('Erreur lors de l\'upload du fichier');
        }

        // Vérifier la taille du fichier (limite configurée)
        if ($file['size'] > $this->config['max_size']) {
            throw new Exception('Le fichier est trop volumineux');
        }

        // Vérifier le type MIME réel (sécurité : éviter les fichiers malveillants)
        $mimeType = mime_content_type($file['tmp_name']);
        if (!in_array($mimeType, $this->config['allowed_types'])) {
            throw new Exception('Type de fichier non autorisé');
        }
        
        // Vérification supplémentaire : vérifier les signatures de fichier (magic bytes)
        $this->validateFileSignature($file['tmp_name'], $mimeType);
        
        // Vérifier que ce n'est pas un fichier malveillant
        $this->scanForMaliciousContent($file['tmp_name']);

        // Modération du contenu (NSFW / inapproprié) si activée
        require_once __DIR__ . '/../services/ImageModerationService.php';
        $moderation = new ImageModerationService();
        $moderationResult = $moderation->analyze($file['tmp_name']);
        if (isset($moderationResult['decision']) && $moderationResult['decision'] === 'block') {
            throw new Exception('Image non conforme à notre politique. Veuillez choisir une autre photo.');
        }

        // Générer un nom de fichier unique pour éviter les collisions
        // Format : uniqid_timestamp.extension (ex: 5f8a3b2c_1234567890.jpg)
        $extension = pathinfo($file['name'], PATHINFO_EXTENSION);
        $filename = uniqid() . '_' . time() . '.' . $extension;
        $folder = $this->config['path'] . $subfolder;
        
        // Créer le dossier de destination s'il n'existe pas
        if (!is_dir($folder)) {
            mkdir($folder, 0755, true);
        }

        $filepath = $folder . $filename;
        
        // OPTIMISATION : Compresser et convertir en WebP si possible
        // Cela réduit l'espace disque et améliore les performances
        $compressed = $this->compressImage($file['tmp_name'], $filepath, $mimeType);
        
        // Déterminer l'extension finale à utiliser dans la base de données
        $finalExtension = $extension; // Par défaut, garder l'extension originale
        $finalFilename = $filename;
        
        if ($compressed) {
            // Vérifier si un fichier WebP a été créé
            $webpPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $filepath);
            if (file_exists($webpPath) && function_exists('imagewebp')) {
                // WebP créé avec succès, utiliser .webp comme extension finale
                $finalExtension = 'webp';
                $finalFilename = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $filename);
                
                // Supprimer le fichier original si WebP existe (on garde seulement WebP)
                if (file_exists($filepath) && $filepath !== $webpPath) {
                    @unlink($filepath);
                }
                
                // Utiliser le chemin WebP pour les opérations suivantes
                $filepath = $webpPath;
            }
        }
        
        if (!$compressed) {
            // Si la compression échoue (GD non disponible, erreur, etc.)
            // Sauvegarder l'original comme fallback
            if (!move_uploaded_file($file['tmp_name'], $filepath)) {
                throw new Exception('Impossible de déplacer le fichier');
            }
        }
        
        // Supprimer les métadonnées EXIF (GPS, etc.) pour la vie privée
        $this->stripExifData($filepath, $mimeType);

        // OPTIMISATION : Générer un thumbnail pour les images de profil/pets
        if (in_array($subfolder, ['pets/', 'profiles/'])) {
            $this->generateThumbnail($filepath, $mimeType);
        }

        // Retourner le chemin relatif avec la bonne extension (WebP si créé, sinon original)
        return '/uploads/' . $subfolder . $finalFilename;
    }

    /**
     * Compresse et redimensionne une image
     * 
     * Algorithme de compression :
     * 1. Charge l'image source selon son type MIME (JPEG, PNG, GIF, WebP)
     * 2. Calcule les nouvelles dimensions en conservant le ratio d'aspect
     *    - Si l'image est plus grande que maxWidth x maxHeight, elle est redimensionnée
     *    - Si l'image est déjà plus petite, elle n'est pas redimensionnée
     * 3. Crée une nouvelle image avec les dimensions calculées
     * 4. Préserve la transparence pour les PNG
     * 5. Redimensionne l'image source vers la nouvelle image (interpolation de qualité)
     * 6. Sauvegarde avec compression selon le type :
     *    - JPEG : qualité 85% (bon compromis qualité/taille)
     *    - PNG : niveau 6 (compression moyenne)
     *    - GIF : sauvegarde directe
     *    - WebP : qualité 85% (si supporté)
     * 7. Libère la mémoire
     * 
     * Avantages :
     * - Réduction de l'espace disque (images souvent réduites de 50-80%)
     * - Amélioration des performances (chargement plus rapide)
     * - Uniformisation des tailles (toutes les images <= 1920x1080)
     * 
     * @param string $sourcePath Chemin du fichier source temporaire
     * @param string $destinationPath Chemin de destination final
     * @param string $mimeType Type MIME de l'image (image/jpeg, image/png, etc.)
     * @return bool true si la compression réussit, false sinon
     */
    private function compressImage($sourcePath, $destinationPath, $mimeType) {
        // Vérifier si l'extension GD est disponible (requis pour la manipulation d'images)
        if (!extension_loaded('gd')) {
            return false;
        }

        try {
            // Créer l'image source selon le type MIME
            // Chaque format a sa propre fonction de chargement dans GD
            $sourceImage = null;
            switch ($mimeType) {
                case 'image/jpeg':
                    $sourceImage = imagecreatefromjpeg($sourcePath);
                    break;
                case 'image/png':
                    $sourceImage = imagecreatefrompng($sourcePath);
                    break;
                case 'image/gif':
                    $sourceImage = imagecreatefromgif($sourcePath);
                    break;
                case 'image/webp':
                    // WebP nécessite GD 2.1+ avec support WebP
                    if (function_exists('imagecreatefromwebp')) {
                        $sourceImage = imagecreatefromwebp($sourcePath);
                    }
                    break;
                default:
                    return false; // Format non supporté
            }

            if (!$sourceImage) {
                return false; // Échec du chargement
            }

            // Obtenir les dimensions originales de l'image
            $originalWidth = imagesx($sourceImage);
            $originalHeight = imagesy($sourceImage);

            // Calculer les nouvelles dimensions en conservant le ratio d'aspect
            // Utilise le ratio minimum pour s'assurer que l'image rentre dans les limites
            // sans déformation
            $ratio = min($this->maxWidth / $originalWidth, $this->maxHeight / $originalHeight);
            $newWidth = (int)($originalWidth * $ratio);
            $newHeight = (int)($originalHeight * $ratio);

            // Si l'image est déjà plus petite que les limites, ne pas la redimensionner
            // Cela évite une perte de qualité inutile
            if ($originalWidth <= $this->maxWidth && $originalHeight <= $this->maxHeight) {
                $newWidth = $originalWidth;
                $newHeight = $originalHeight;
            }

            // Créer une nouvelle image vide avec les dimensions calculées
            // imagecreatetruecolor crée une image en vraie couleur (24 bits)
            $newImage = imagecreatetruecolor($newWidth, $newHeight);

            // Préserver la transparence pour les PNG
            // Les PNG peuvent avoir des zones transparentes qu'il faut préserver
            if ($mimeType === 'image/png') {
                imagealphablending($newImage, false); // Désactiver le mélange alpha
                imagesavealpha($newImage, true); // Activer la sauvegarde de l'alpha
                // Créer une couleur transparente et remplir l'image
                $transparent = imagecolorallocatealpha($newImage, 255, 255, 255, 127);
                imagefilledrectangle($newImage, 0, 0, $newWidth, $newHeight, $transparent);
            }

            // Redimensionner l'image source vers la nouvelle image
            // imagecopyresampled utilise une interpolation de qualité pour un meilleur résultat
            // que imagecopyresized (plus rapide mais qualité moindre)
            imagecopyresampled(
                $newImage, $sourceImage,  // Destination, Source
                0, 0, 0, 0,                // Coordonnées destination, source
                $newWidth, $newHeight,      // Dimensions destination
                $originalWidth, $originalHeight // Dimensions source
            );

            // OPTIMISATION : Convertir en WebP si supporté (meilleure compression)
            // PRIORITÉ : Créer WebP en premier, c'est le format préféré
            $saved = false;
            $webpCreated = false;
            if (function_exists('imagewebp')) {
                // WebP offre une meilleure compression (30-50% plus petit que JPEG)
                $webpPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $destinationPath);
                $webpCreated = imagewebp($newImage, $webpPath, $this->quality);
                if ($webpCreated) {
                    // WebP créé avec succès - c'est le format principal qu'on utilisera
                    $saved = true;
                }
            }
            
            // Sauvegarder dans le format original seulement si WebP n'a pas été créé
            // Si WebP existe, on ne garde que WebP pour éviter la duplication
            if (!$webpCreated) {
                switch ($mimeType) {
                    case 'image/jpeg':
                        // JPEG : qualité 0-100 (85 = bon compromis qualité/taille)
                        $saved = imagejpeg($newImage, $destinationPath, $this->quality);
                        break;
                    case 'image/png':
                        // PNG : compression 0-9 (0 = aucune, 9 = maximum)
                        // Niveau 6 = bon compromis entre taille et temps de compression
                        $saved = imagepng($newImage, $destinationPath, 6);
                        break;
                    case 'image/gif':
                        // GIF : pas de paramètre de qualité
                        $saved = imagegif($newImage, $destinationPath);
                        break;
                    case 'image/webp':
                        // Si l'original est déjà WebP, le sauvegarder directement
                        $saved = imagewebp($newImage, $destinationPath, $this->quality);
                        break;
                }
            }

            // Libérer la mémoire utilisée par les images
            // Important pour éviter les fuites mémoire avec de grandes images
            imagedestroy($sourceImage);
            imagedestroy($newImage);

            return $saved;
        } catch (Exception $e) {
            // Logger l'erreur pour le débogage
            Logger::error("Erreur compression image: " . $e->getMessage(), ['file' => $sourcePath]);
            return false;
        }
    }

    /**
     * Valide la signature de fichier (magic bytes) pour éviter les faux types MIME
     */
    private function validateFileSignature($filePath, $mimeType) {
        $handle = fopen($filePath, 'rb');
        if (!$handle) {
            throw new Exception('Impossible de lire le fichier');
        }
        
        $header = fread($handle, 12);
        fclose($handle);
        
        if (strlen($header) < 4) {
            throw new Exception('Fichier invalide');
        }
        
        // Vérifier les signatures selon le type MIME
        $signatures = [
            'image/jpeg' => ["\xFF\xD8\xFF"],
            'image/png' => ["\x89\x50\x4E\x47\x0D\x0A\x1A\x0A"],
            'image/gif' => ["\x47\x49\x46\x38\x37\x61", "\x47\x49\x46\x38\x39\x61"],
            'image/webp' => ["\x52\x49\x46\x46"], // RIFF header
        ];
        
        if (isset($signatures[$mimeType])) {
            $valid = false;
            foreach ($signatures[$mimeType] as $signature) {
                if (substr($header, 0, strlen($signature)) === $signature) {
                    $valid = true;
                    break;
                }
            }
            
            // Pour WebP, vérifier plus en détail
            if ($mimeType === 'image/webp' && substr($header, 8, 4) === 'WEBP') {
                $valid = true;
            }
            
            if (!$valid) {
                throw new Exception('Signature de fichier invalide');
            }
        }
    }
    
    /**
     * Scanne le fichier pour détecter du contenu malveillant
     * AUDIT 2025 : Amélioration pour réduire les faux positifs
     * - Vérifie d'abord les signatures d'images valides
     * - Ne scanne que si le fichier n'est PAS une image valide
     * - Détection plus stricte pour éviter les faux positifs
     */
    private function scanForMaliciousContent($filePath) {
        // Vérifier d'abord si c'est une image valide en vérifiant les magic bytes
        $handle = fopen($filePath, 'rb');
        if (!$handle) {
            return; // Si on ne peut pas lire, on skip (déjà validé ailleurs)
        }
        
        // Lire les premiers bytes pour vérifier la signature
        $header = fread($handle, 12);
        fclose($handle);
        
        // Vérifier les signatures d'images valides (magic bytes)
        $imageSignatures = [
            "\xFF\xD8\xFF", // JPEG
            "\x89\x50\x4E\x47\x0D\x0A\x1A\x0A", // PNG
            "\x47\x49\x46\x38", // GIF (GIF8)
            "\x52\x49\x46\x46", // WebP (RIFF)
        ];
        
        $isValidImage = false;
        foreach ($imageSignatures as $signature) {
            if (substr($header, 0, strlen($signature)) === $signature) {
                // Pour WebP, vérifier aussi le header WEBP
                if ($signature === "\x52\x49\x46\x46" && substr($header, 8, 4) === 'WEBP') {
                    $isValidImage = true;
                    break;
                } elseif ($signature !== "\x52\x49\x46\x46") {
                    // Pour les autres formats, la signature est suffisante
                    $isValidImage = true;
                    break;
                }
            }
        }
        
        // Si c'est une image valide, ne pas scanner (évite les faux positifs)
        if ($isValidImage) {
            return;
        }
        
        // Seulement si ce n'est PAS une image valide, scanner pour du contenu malveillant
        // Lire les premiers 2 KB pour la détection
        $handle = fopen($filePath, 'rb');
        if (!$handle) {
            return;
        }
        
        $content = fread($handle, 2048);
        fclose($handle);
        
        // Vérifier que le contenu contient principalement du texte (pas seulement du binaire)
        $textRatio = strlen(preg_replace('/[\x00-\x08\x0B-\x0C\x0E-\x1F]/', '', $content)) / max(strlen($content), 1);
        
        // Si le fichier contient moins de 40% de caractères textuels, c'est probablement binaire (image valide)
        // Augmenté de 30% à 40% pour être plus permissif
        if ($textRatio < 0.4) {
            return; // Fichier binaire, probablement une image valide
        }
        
        // Détecter les scripts PHP potentiels (seulement si contenu textuel ET pas dans un contexte d'image)
        // Pattern plus strict : doit avoir <?php suivi d'un espace ou d'un caractère alphanumérique
        if (preg_match('/<\?php[\s\n\r]+[a-zA-Z0-9_$]/i', $content)) {
            throw new Exception('Fichier contenant du code PHP détecté');
        }
        
        // Détecter les scripts JavaScript malveillants (seulement dans un contexte HTML complet)
        if (preg_match('/<script[^>]*>[\s\S]{0,200}(eval|document\.write|innerHTML|XMLHttpRequest)[\s\S]{0,200}<\/script>/i', $content)) {
            throw new Exception('Fichier contenant du JavaScript malveillant détecté');
        }
        
        // Détecter les tentatives d'inclusion de fichiers (seulement si contexte PHP complet)
        if (preg_match('/<\?php[\s\S]{0,500}(include|require|eval|exec|system|shell_exec|base64_decode)[\s\S]{0,500}/i', $content)) {
            throw new Exception('Contenu suspect détecté');
        }
    }
    
    /**
     * Supprime les métadonnées EXIF (GPS, etc.) d'une image
     */
    private function stripExifData($filePath, $mimeType) {
        if ($mimeType !== 'image/jpeg') {
            return; // EXIF principalement dans JPEG
        }
        
        if (!extension_loaded('exif') || !function_exists('exif_read_data')) {
            return; // Extension EXIF non disponible
        }
        
        try {
            // Recompresser l'image pour supprimer les EXIF
            $image = imagecreatefromjpeg($filePath);
            if ($image) {
                // Recréer l'image sans EXIF
                imagejpeg($image, $filePath, $this->quality);
                imagedestroy($image);
            }
        } catch (Exception $e) {
            Logger::warning('Failed to strip EXIF data', ['file' => $filePath, 'error' => $e->getMessage()]);
        }
    }
    
    /**
     * Génère un thumbnail pour une image
     * 
     * Crée une version réduite de l'image (300x300 max) pour les listes et aperçus.
     * Le thumbnail est sauvegardé avec le suffixe '_thumb' avant l'extension.
     * 
     * @param string $filepath Chemin complet du fichier image
     * @param string $mimeType Type MIME de l'image
     * @return bool true si le thumbnail est généré, false sinon
     */
    private function generateThumbnail($filepath, $mimeType) {
        if (!extension_loaded('gd')) {
            return false;
        }

        try {
            $thumbWidth = 300;
            $thumbHeight = 300;
            
            // Charger l'image source
            $sourceImage = null;
            switch ($mimeType) {
                case 'image/jpeg':
                    $sourceImage = imagecreatefromjpeg($filepath);
                    break;
                case 'image/png':
                    $sourceImage = imagecreatefrompng($filepath);
                    break;
                case 'image/gif':
                    $sourceImage = imagecreatefromgif($filepath);
                    break;
                case 'image/webp':
                    if (function_exists('imagecreatefromwebp')) {
                        $sourceImage = imagecreatefromwebp($filepath);
                    }
                    break;
                default:
                    return false;
            }

            if (!$sourceImage) {
                return false;
            }

            $originalWidth = imagesx($sourceImage);
            $originalHeight = imagesy($sourceImage);

            // Calculer les dimensions du thumbnail en conservant le ratio
            $ratio = min($thumbWidth / $originalWidth, $thumbHeight / $originalHeight);
            $newWidth = (int)($originalWidth * $ratio);
            $newHeight = (int)($originalHeight * $ratio);

            // Créer le thumbnail
            $thumbImage = imagecreatetruecolor($newWidth, $newHeight);
            
            // Préserver la transparence pour PNG
            if ($mimeType === 'image/png') {
                imagealphablending($thumbImage, false);
                imagesavealpha($thumbImage, true);
                $transparent = imagecolorallocatealpha($thumbImage, 255, 255, 255, 127);
                imagefilledrectangle($thumbImage, 0, 0, $newWidth, $newHeight, $transparent);
            }

            // Redimensionner
            imagecopyresampled(
                $thumbImage, $sourceImage,
                0, 0, 0, 0,
                $newWidth, $newHeight,
                $originalWidth, $originalHeight
            );

            // Générer le chemin du thumbnail
            $thumbPath = preg_replace('/\.(jpg|jpeg|png|gif|webp)$/i', '_thumb.webp', $filepath);
            
            // Sauvegarder en WebP si possible, sinon format original
            $saved = false;
            if (function_exists('imagewebp')) {
                $saved = imagewebp($thumbImage, $thumbPath, 80);
            }
            
            if (!$saved) {
                // Fallback : sauvegarder dans le format original
                $thumbPath = preg_replace('/\.(jpg|jpeg|png|gif|webp)$/i', '_thumb.jpg', $filepath);
                $saved = imagejpeg($thumbImage, $thumbPath, 85);
            }

            imagedestroy($sourceImage);
            imagedestroy($thumbImage);

            return $saved;
        } catch (Exception $e) {
            Logger::warning('Failed to generate thumbnail', ['file' => $filepath, 'error' => $e->getMessage()]);
            return false;
        }
    }

    /**
     * Supprime un fichier uploadé (et son thumbnail si existe)
     * 
     * Convertit le chemin relatif (ex: '/uploads/pets/abc123.jpg')
     * en chemin absolu et supprime le fichier s'il existe.
     * Supprime aussi le thumbnail associé.
     * 
     * @param string $filepath Chemin relatif du fichier (ex: '/uploads/pets/abc123.jpg')
     * @return void
     */
    public function delete($filepath) {
        // Convertir le chemin relatif en chemin absolu
        // Enlève '/uploads/' du début et ajoute le chemin de base configuré
        $fullPath = $this->config['path'] . str_replace('/uploads/', '', $filepath);
        if (file_exists($fullPath)) {
            unlink($fullPath);
        }
        
        // OPTIMISATION : Supprimer aussi le thumbnail et la version WebP si existent
        $thumbPath = preg_replace('/\.(jpg|jpeg|png|gif|webp)$/i', '_thumb.webp', $fullPath);
        if (file_exists($thumbPath)) {
            unlink($thumbPath);
        }
        $thumbPathJpg = preg_replace('/\.(jpg|jpeg|png|gif|webp)$/i', '_thumb.jpg', $fullPath);
        if (file_exists($thumbPathJpg)) {
            unlink($thumbPathJpg);
        }
        $webpPath = preg_replace('/\.(jpg|jpeg|png|gif)$/i', '.webp', $fullPath);
        if (file_exists($webpPath) && $webpPath !== $fullPath) {
            unlink($webpPath);
        }
    }
}

