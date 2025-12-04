<?php

require_once __DIR__ . '/SecurityService.php';
require_once __DIR__ . '/Logger.php';

class Validator {
    private $errors = [];

    public function validate($data, $rules) {
        $this->errors = [];

        foreach ($rules as $field => $ruleString) {
            $rulesArray = explode('|', $ruleString);
            $value = $data[$field] ?? null;

            foreach ($rulesArray as $rule) {
                if ($rule === 'required' && empty($value) && $value !== '0' && $value !== 0) {
                    $this->errors[$field][] = "Le champ $field est requis";
                } elseif ($rule === 'email' && !empty($value) && !filter_var($value, FILTER_VALIDATE_EMAIL)) {
                    $this->errors[$field][] = "Le champ $field doit être un email valide";
                } elseif (strpos($rule, 'min:') === 0) {
                    $min = (int)substr($rule, 4);
                    if (!empty($value) && strlen($value) < $min) {
                        $this->errors[$field][] = "Le champ $field doit contenir au moins $min caractères";
                    }
                } elseif (strpos($rule, 'max:') === 0) {
                    $max = (int)substr($rule, 4);
                    if (!empty($value) && strlen($value) > $max) {
                        $this->errors[$field][] = "Le champ $field ne doit pas dépasser $max caractères";
                    }
                } elseif ($rule === 'numeric' && !empty($value) && !is_numeric($value)) {
                    $this->errors[$field][] = "Le champ $field doit être numérique";
                } elseif ($rule === 'integer' && !empty($value) && !is_int($value) && !ctype_digit($value)) {
                    $this->errors[$field][] = "Le champ $field doit être un entier";
                } elseif (strpos($rule, 'in:') === 0) {
                    $allowed = explode(',', substr($rule, 3));
                    if (!empty($value) && !in_array($value, $allowed)) {
                        $this->errors[$field][] = "Le champ $field doit être une des valeurs suivantes: " . implode(', ', $allowed);
                    }
                } elseif (strpos($rule, 'datetime') === 0 && !empty($value)) {
                    // Vérifier datetime AVANT date car datetime contient "date"
                    $d = DateTime::createFromFormat('Y-m-d H:i:s', $value);
                    if (!$d) {
                        $d = DateTime::createFromFormat('Y-m-d H:i', $value);
                    }
                    if (!$d) {
                        // Essayer avec strtotime comme fallback
                        if (strtotime($value) === false) {
                            $this->errors[$field][] = "Le champ $field doit être une date/heure valide (format: YYYY-MM-DD HH:MM:SS ou YYYY-MM-DD HH:MM)";
                        }
                    }
                } elseif (strpos($rule, 'date') === 0 && !empty($value)) {
                    $d = DateTime::createFromFormat('Y-m-d', $value);
                    if (!$d || $d->format('Y-m-d') !== $value) {
                        $this->errors[$field][] = "Le champ $field doit être une date valide (format: YYYY-MM-DD)";
                    }
                }
            }
        }

        return empty($this->errors);
    }

    public function getErrors() {
        return $this->errors;
    }

    public static function sanitize($data) {
        if (is_array($data)) {
            return array_map([self::class, 'sanitize'], $data);
        }
        
        if (is_string($data)) {
            // Échapper les caractères HTML
            $data = htmlspecialchars($data, ENT_QUOTES, 'UTF-8');
            // Supprimer les caractères de contrôle
            $data = preg_replace('/[\x00-\x1F\x7F]/u', '', $data);
            // Trim
            $data = trim($data);
        }
        
        return $data;
    }

    public static function sanitizeInput($input) {
        if (is_array($input)) {
            return array_map([self::class, 'sanitizeInput'], $input);
        }
        
        if (is_string($input)) {
            // Nettoyer les entrées utilisateur
            $input = trim($input);
            $input = stripslashes($input);
            
            // Détecter les tentatives d'injection SQL
            if (SecurityService::detectSqlInjection($input)) {
                Logger::warning('SQL injection attempt detected', ['input_length' => strlen($input)]);
                throw new Exception('Entrée invalide détectée');
            }
            
            // Détecter les tentatives XSS
            if (SecurityService::detectXss($input)) {
                Logger::warning('XSS attempt detected', ['input_length' => strlen($input)]);
                throw new Exception('Entrée invalide détectée');
            }
            
            // Détecter les tentatives XSS
            if (SecurityService::detectXss($input)) {
                Logger::warning('XSS attempt detected', ['input_length' => strlen($input)]);
                throw new Exception('Contenu suspect détecté');
            }
            
            $input = htmlspecialchars($input, ENT_QUOTES, 'UTF-8');
        }
        
        return $input;
    }
}

