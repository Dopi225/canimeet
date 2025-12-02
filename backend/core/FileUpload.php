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
 * @author PetsMatch Team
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
        
        // Compresser et redimensionner l'image avant de la sauvegarder
        // Cela réduit l'espace disque et améliore les performances
        $compressed = $this->compressImage($file['tmp_name'], $filepath, $mimeType);
        
        if (!$compressed) {
            // Si la compression échoue (GD non disponible, erreur, etc.)
            // Sauvegarder l'original comme fallback
            if (!move_uploaded_file($file['tmp_name'], $filepath)) {
                throw new Exception('Impossible de déplacer le fichier');
            }
        }
        
        // Supprimer les métadonnées EXIF (GPS, etc.) pour la vie privée
        $this->stripExifData($filepath, $mimeType);

        // Retourner le chemin relatif pour l'URL
        return '/uploads/' . $subfolder . $filename;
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

            // Sauvegarder l'image compressée selon son type
            $saved = false;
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
                    // WebP : qualité 0-100 (si supporté par GD)
                    if (function_exists('imagewebp')) {
                        $saved = imagewebp($newImage, $destinationPath, $this->quality);
                    }
                    break;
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
     */
    private function scanForMaliciousContent($filePath) {
        $content = file_get_contents($filePath);
        
        // Détecter les scripts PHP potentiels
        if (preg_match('/<\?php|<\?=/i', $content)) {
            throw new Exception('Fichier contenant du code PHP détecté');
        }
        
        // Détecter les scripts JavaScript
        if (preg_match('/<script[^>]*>/i', $content)) {
            throw new Exception('Fichier contenant du JavaScript détecté');
        }
        
        // Détecter les tentatives d'inclusion de fichiers
        if (preg_match('/(include|require|eval|exec|system|shell_exec)/i', $content)) {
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
     * Supprime un fichier uploadé
     * 
     * Convertit le chemin relatif (ex: '/uploads/pets/abc123.jpg')
     * en chemin absolu et supprime le fichier s'il existe.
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
    }
}

