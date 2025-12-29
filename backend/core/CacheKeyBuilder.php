<?php
/**
 * Constructeur de clés de cache structurées
 * 
 * Système de naming convention pour les clés de cache :
 * - Format: {prefix}:{resource}:{id}:{params}
 * - Exemples:
 *   - user:profile:123
 *   - match:list:456:page:1:limit:20
 *   - pet:details:789
 * 
 * @package Core
 * @version 1.0
 */

class CacheKeyBuilder {
    // Préfixes par type de ressource
    const PREFIX_USER = 'user';
    const PREFIX_PET = 'pet';
    const PREFIX_MATCH = 'match';
    const PREFIX_LIKE = 'like'; 
    const PREFIX_CONVERSATION = 'conversation';
    const PREFIX_MESSAGE = 'message';
    const PREFIX_ACTIVITY = 'activity';
    const PREFIX_NOTIFICATION = 'notification';
    const PREFIX_SETTINGS = 'settings';
    const PREFIX_STATS = 'stats';
    const PREFIX_WALK_STATUS = 'walk_status';
    
    /**
     * Construit une clé de cache pour un profil utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "user:profile:123")
     */
    public static function userProfile($userId) {
        return self::build(self::PREFIX_USER, 'profile', $userId);
    }
    
    /**
     * Construit une clé de cache pour les paramètres utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "user:settings:123")
     */
    public static function userSettings($userId) {
        return self::build(self::PREFIX_USER, 'settings', $userId);
    }
    
    /**
     * Construit une clé de cache pour les statistiques utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "user:stats:123")
     */
    public static function userStats($userId) {
        return self::build(self::PREFIX_USER, 'stats', $userId);
    }
    
    /**
     * Construit une clé de cache pour un animal
     * 
     * @param int $petId ID de l'animal
     * @return string Clé de cache (ex: "pet:details:456")
     */
    public static function petDetails($petId) {
        return self::build(self::PREFIX_PET, 'details', $petId);
    }
    
    /**
     * Construit une clé de cache pour les animaux d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "pet:list:user:123")
     */
    public static function petListByUser($userId) {
        return self::build(self::PREFIX_PET, 'list', 'user', $userId);
    }
    
    /**
     * Construit une clé de cache pour les matches potentiels
     * 
     * @param int $petId ID de l'animal
     * @param array $params Paramètres de filtrage (page, limit, city, max_distance, etc.)
     * @return string Clé de cache (ex: "match:potential:456:page:1:limit:10:city:Paris")
     */
    public static function potentialMatches($petId, $params = []) {
        $keyParts = [self::PREFIX_MATCH, 'potential', $petId];
        
        // Ajouter les paramètres triés pour garantir la cohérence
        if (!empty($params)) {
            ksort($params);
            foreach ($params as $k => $v) {
                if ($v !== null && $v !== '') {
                    $keyParts[] = $k;
                    $keyParts[] = is_array($v) ? md5(json_encode($v)) : $v;
                }
            }
        }
        
        return self::build(...$keyParts);
    }
    
    /**
     * Construit une clé de cache pour la liste des matches d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache (ex: "match:list:123:page:1:limit:20")
     */
    public static function matchList($userId, $page = 1, $limit = 20) {
        return self::build(self::PREFIX_MATCH, 'list', $userId, 'page', $page, 'limit', $limit);
    }
    
    /**
     * Construit une clé de cache pour un match spécifique
     * 
     * @param int $matchId ID du match
     * @return string Clé de cache (ex: "match:details:789")
     */
    public static function matchDetails($matchId) {
        return self::build(self::PREFIX_MATCH, 'details', $matchId);
    }
    
    /**
     * Construit une clé de cache pour les likes reçus
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache (ex: "like:received:123:page:1:limit:20")
     */
    public static function likesReceived($userId, $page = 1, $limit = 20) {
        return self::build(self::PREFIX_LIKE, 'received', $userId, 'page', $page, 'limit', $limit);
    }
    
    /**
     * Construit une clé de cache pour les likes envoyés
     * 
     * @param int $petId ID de l'animal
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache (ex: "like:sent:456:page:1:limit:20")
     */
    public static function likesSent($petId, $page = 1, $limit = 20) {
        return self::build(self::PREFIX_LIKE, 'sent', $petId, 'page', $page, 'limit', $limit);
    }
    
    /**
     * Construit une clé de cache pour les conversations d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "conversation:list:123")
     */
    public static function conversationList($userId) {
        return self::build(self::PREFIX_CONVERSATION, 'list', $userId);
    }
    
    /**
     * Construit une clé de cache pour les messages d'une conversation
     * 
     * @param int $conversationId ID de la conversation
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache (ex: "message:list:789:page:1:limit:50")
     */
    public static function messageList($conversationId, $page = 1, $limit = 50) {
        return self::build(self::PREFIX_MESSAGE, 'list', $conversationId, 'page', $page, 'limit', $limit);
    }
    
    /**
     * Construit une clé de cache pour une activité
     * 
     * @param int $activityId ID de l'activité
     * @return string Clé de cache (ex: "activity:details:101")
     */
    public static function activityDetails($activityId) {
        return self::build(self::PREFIX_ACTIVITY, 'details', $activityId);
    }
    
    /**
     * Construit une clé de cache pour la liste des activités
     * 
     * @param array $params Paramètres de filtrage
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache
     */
    public static function activityList($params = [], $page = 1, $limit = 20) {
        $keyParts = [self::PREFIX_ACTIVITY, 'list'];
        
        if (!empty($params)) {
            ksort($params);
            foreach ($params as $k => $v) {
                if ($v !== null && $v !== '') {
                    $keyParts[] = $k;
                    $keyParts[] = is_array($v) ? md5(json_encode($v)) : $v;
                }
            }
        }
        
        $keyParts[] = 'page';
        $keyParts[] = $page;
        $keyParts[] = 'limit';
        $keyParts[] = $limit;
        
        return self::build(...$keyParts);
    }
    
    /**
     * Construit une clé de cache pour la liste des animaux
     * 
     * @param array $params Paramètres de filtrage
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache
     */
    public static function petList($params = [], $page = 1, $limit = 20) {
        $keyParts = [self::PREFIX_PET, 'list'];
        
        if (!empty($params)) {
            ksort($params);
            foreach ($params as $k => $v) {
                if ($v !== null && $v !== '') {
                    $keyParts[] = $k;
                    $keyParts[] = is_array($v) ? md5(json_encode($v)) : $v;
                }
            }
        }
        
        $keyParts[] = 'page';
        $keyParts[] = $page;
        $keyParts[] = 'limit';
        $keyParts[] = $limit;
        
        return self::build(...$keyParts);
    }
    
    /**
     * Construit une clé de cache pour les images d'un animal
     * 
     * @param int $petId ID de l'animal
     * @return string Clé de cache (ex: "pet:images:456")
     */
    public static function petImages($petId) {
        return self::build(self::PREFIX_PET, 'images', $petId);
    }
    
    /**
     * Construit une clé de cache pour les notifications
     * 
     * @param int $userId ID de l'utilisateur
     * @param int $page Numéro de page
     * @param int $limit Nombre d'éléments par page
     * @return string Clé de cache (ex: "notification:list:123:page:1:limit:20")
     */
    public static function notificationList($userId, $page = 1, $limit = 20) {
        return self::build(self::PREFIX_NOTIFICATION, 'list', $userId, 'page', $page, 'limit', $limit);
    }
    
    /**
     * Construit une clé de cache pour le hotdeck d'un utilisateur
     * 
     * @param int $userId ID de l'utilisateur
     * @return string Clé de cache (ex: "hotdeck:123")
     */
    public static function hotdeck($userId) {
        return self::build('hotdeck', $userId);
    }
    
    /**
     * Construit une clé de cache avec un pattern pour invalidation
     * 
     * @param string $prefix Préfixe (ex: "user", "match")
     * @param string $type Type (ex: "profile", "list")
     * @param mixed ...$parts Parties additionnelles de la clé
     * @return string Pattern de clé (ex: "user:profile:*" ou "match:list:123:*")
     */
    public static function pattern($prefix, $type, ...$parts) {
        $keyParts = [$prefix, $type];
        $keyParts = array_merge($keyParts, $parts);
        $keyParts[] = '*';
        return self::build(...$keyParts);
    }
    
    /**
     * Construit une clé de cache à partir de parties
     * 
     * @param mixed ...$parts Parties de la clé
     * @return string Clé de cache formatée
     */
    private static function build(...$parts) {
        // Filtrer les valeurs null et vides
        $parts = array_filter($parts, function($part) {
            return $part !== null && $part !== '';
        });
        
        // Convertir en string et joindre avec ":"
        $parts = array_map('strval', $parts);
        return implode(':', $parts);
    }
}

