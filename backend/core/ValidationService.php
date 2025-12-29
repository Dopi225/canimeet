<?php
/**
 * Service de validation et sanitization centralisé - AUDIT 2025
 * Gère : validation des entrées, sanitization HTML, validation de fichiers
 */

class ValidationService {
    /**
     * Nettoie le HTML en supprimant les balises dangereuses
     * AUDIT 2025 : Sanitization HTML pour les descriptions
     */
    public static function sanitizeHtml($html) {
        if (empty($html) || !is_string($html)) {
            return '';
        }
        
        // Balises autorisées pour les descriptions
        $allowedTags = '<p><br><strong><em><u><a><ul><ol><li>';
        
        // Nettoyer le HTML
        $cleaned = strip_tags($html, $allowedTags);
        
        // Supprimer les attributs dangereux des balises autorisées
        $cleaned = preg_replace('/<a\s+[^>]*href\s*=\s*["\']?javascript:/i', '<a href="#"', $cleaned);
        $cleaned = preg_replace('/on\w+\s*=\s*["\'][^"\']*["\']/i', '', $cleaned);
        
        return $cleaned;
    }
    
    /**
     * Valide un fichier uploadé
     * AUDIT 2025 : Validation de taille et type MIME réel
     */
    public static function validateFileUpload($file, $maxSize = 15728640, $allowedTypes = null) {
        // 15MB par défaut
        if ($maxSize === null) {
            $maxSize = 15728640;
        }
        
        // Types MIME autorisés par défaut
        if ($allowedTypes === null) {
            $allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
        }
        
        // Vérifier que le fichier existe
        if (!isset($file['tmp_name']) || !is_uploaded_file($file['tmp_name'])) {
            throw new Exception('Fichier invalide ou non uploadé');
        }
        
        // Vérifier la taille
        if ($file['size'] > $maxSize) {
            throw new Exception('Fichier trop volumineux. Taille maximale : ' . round($maxSize / 1024 / 1024, 2) . 'MB');
        }
        
        // Vérifier le type MIME réel (pas seulement l'extension)
        if (function_exists('finfo_open')) {
            $finfo = finfo_open(FILEINFO_MIME_TYPE);
            $mimeType = finfo_file($finfo, $file['tmp_name']);
            finfo_close($finfo);
            
            if (!in_array($mimeType, $allowedTypes)) {
                throw new Exception('Type de fichier non autorisé. Types autorisés : ' . implode(', ', $allowedTypes));
            }
        } else {
            // Fallback si finfo n'est pas disponible
            $extension = strtolower(pathinfo($file['name'], PATHINFO_EXTENSION));
            $allowedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
            if (!in_array($extension, $allowedExtensions)) {
                throw new Exception('Extension de fichier non autorisée');
            }
        }
        
        return true;
    }
    
    /**
     * Valide un email
     */
    public static function validateEmail($email) {
        if (empty($email) || !is_string($email)) {
            return false;
        }
        
        return filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    }
    
    /**
     * Valide une URL
     */
    public static function validateUrl($url) {
        if (empty($url) || !is_string($url)) {
            return false;
        }
        
        return filter_var($url, FILTER_VALIDATE_URL) !== false;
    }
    
    /**
     * Valide une longueur de chaîne
     */
    public static function validateLength($string, $min = 0, $max = null) {
        if (!is_string($string)) {
            return false;
        }
        
        $length = mb_strlen($string, 'UTF-8');
        
        if ($length < $min) {
            return false;
        }
        
        if ($max !== null && $length > $max) {
            return false;
        }
        
        return true;
    }
    
    /**
     * Nettoie une chaîne pour éviter XSS
     */
    public static function sanitizeString($string) {
        if (!is_string($string)) {
            return '';
        }
        
        // Supprimer les caractères de contrôle
        $string = preg_replace('/[\x00-\x1F\x7F]/', '', $string);
        
        // Échapper les caractères HTML
        return htmlspecialchars($string, ENT_QUOTES | ENT_HTML5, 'UTF-8');
    }
    
    /**
     * Valide un nombre dans une plage
     */
    public static function validateNumber($number, $min = null, $max = null) {
        if (!is_numeric($number)) {
            return false;
        }
        
        $num = (float) $number;
        
        if ($min !== null && $num < $min) {
            return false;
        }
        
        if ($max !== null && $num > $max) {
            return false;
        }
        
        return true;
    }
    
    /**
     * Valide une date
     */
    public static function validateDate($date, $format = 'Y-m-d H:i:s') {
        if (empty($date) || !is_string($date)) {
            return false;
        }
        
        $d = DateTime::createFromFormat($format, $date);
        return $d && $d->format($format) === $date;
    }
}

