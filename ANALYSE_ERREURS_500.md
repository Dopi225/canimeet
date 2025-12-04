# Analyse Complète des Causes Potentielles d'Erreurs 500

## 🔴 Résumé Exécutif

Cette analyse identifie **toutes les causes potentielles d'erreurs 500** dans le backend de l'application MattingMatch. Les erreurs 500 sont des erreurs serveur internes qui peuvent survenir à différents niveaux de l'application.

---

## 📋 Table des Matières

1. [Erreurs de Configuration](#1-erreurs-de-configuration)
2. [Erreurs de Base de Données](#2-erreurs-de-base-de-données)
3. [Erreurs dans les Contrôleurs](#3-erreurs-dans-les-contrôleurs)
4. [Erreurs dans les Services Core](#4-erreurs-dans-les-services-core)
5. [Erreurs de Middleware](#5-erreurs-de-middleware)
6. [Erreurs de Routage](#6-erreurs-de-routage)
7. [Erreurs de Sécurité et Chiffrement](#7-erreurs-de-sécurité-et-chiffrement)
8. [Erreurs de Fichiers et Uploads](#8-erreurs-de-fichiers-et-uploads)
9. [Erreurs de Mémoire et Performance](#9-erreurs-de-mémoire-et-performance)
10. [Recommandations](#10-recommandations)

---

## 1. Erreurs de Configuration

### 1.1 Fichier `.env` manquant ou invalide
**Fichiers concernés :**
- `backend/config/load_env.php`
- `backend/config/config.php`

**Problèmes potentiels :**
- Fichier `.env` absent → Variables d'environnement non chargées
- Variables manquantes : `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASS`, `JWT_SECRET`, `ENCRYPTION_KEY`
- Format invalide dans `.env` (espaces, guillemets mal fermés)

**Impact :**
- `Database::__construct()` → Erreur 500 si credentials manquants
- `JWT::__construct()` → Exception si `JWT_SECRET` vide (ligne 32)
- `SecurityService::encrypt/decrypt()` → Retourne `false` si `ENCRYPTION_KEY` manquante

**Code problématique :**
```php
// backend/core/JWT.php:31-33
if (empty($this->secret)) {
    throw new Exception('JWT secret is required but not configured');
}
```

---

### 1.2 Chargement de `config.php` échoue
**Fichier :** `backend/config/config.php`

**Problèmes potentiels :**
- Exception dans `getRequiredEnv()` non capturée
- Syntaxe PHP invalide dans `config.php`
- Permissions de lecture insuffisantes

**Impact :**
- Tous les fichiers qui chargent `config.php` peuvent échouer
- Fallback vers `$_ENV` mais peut être incomplet

---

## 2. Erreurs de Base de Données

### 2.1 Connexion PDO échoue
**Fichier :** `backend/core/Database.php`

**Problèmes potentiels :**
- Serveur MySQL indisponible
- Credentials incorrects
- Base de données n'existe pas
- Timeout de connexion (5 secondes configuré ligne 47)
- Trop de connexions simultanées

**Code problématique :**
```php
// backend/core/Database.php:34-49
try {
    $dsn = "mysql:host={$db['host']};port={$port};dbname={$db['dbname']};charset={$db['charset']}";
    $this->connection = new PDO($dsn, $db['username'], $db['password'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_TIMEOUT => 5, // Timeout de 5 secondes
    ]);
} catch (PDOException $e) {
    // Retourne 503, mais peut causer 500 si Response::error() échoue
    Response::error('Database connection failed', 503);
    exit;
}
```

**Impact :**
- Si `Response::error()` échoue → Erreur 500
- Tous les contrôleurs qui utilisent `Database::getInstance()` échouent

---

### 2.2 Requêtes SQL échouent
**Fichier :** `backend/core/Database.php`

**Problèmes potentiels :**
- Colonnes manquantes dans les tables
- Tables manquantes
- Contraintes de clés étrangères violées
- Timeout de requête
- SQL mal formé (injection SQL non gérée)

**Code problématique :**
```php
// backend/core/Database.php:92-120
public function query($sql, $params = []) {
    try {
        $stmt = $this->connection->prepare($sql);
        $stmt->execute($params);
        return $stmt;
    } catch (PDOException $e) {
        // Re-throw → Peut causer 500 si non capturé dans le contrôleur
        throw $e;
    }
}
```

**Impact :**
- Si le contrôleur ne capture pas l'exception → Erreur 500
- Exemples de contrôleurs à risque :
  - `AuthController::register()` (ligne 66)
  - `ChatController::getConversations()` (ligne 32)
  - `MatchController::getMatches()` (ligne 100)

---

### 2.3 Colonnes manquantes (migrations incomplètes)
**Fichier :** `backend/core/Database.php`

**Problèmes potentiels :**
- Colonnes comme `ban_reason`, `suspension_reason` peuvent manquer
- Méthodes `fetchAllSafe()` et `fetchOneSafe()` utilisées mais pas partout

**Impact :**
- Requêtes SQL échouent si colonnes manquantes
- Exemple : `Middleware::auth()` ligne 168 utilise `ban_reason` sans vérification

---

## 3. Erreurs dans les Contrôleurs

### 3.1 Exceptions non capturées
**Fichiers concernés :** Tous les contrôleurs

**Problèmes potentiels :**
- `PDOException` non capturée
- `Exception` générique non capturée
- Appels à des méthodes inexistantes
- Variables `null` utilisées sans vérification

**Exemples de code à risque :**

#### AuthController
```php
// backend/controllers/AuthController.php:66
$this->db->query(
    "INSERT INTO users (...) VALUES (...)",
    [...]
);
// Pas de try-catch → Si échoue, erreur 500
```

#### ChatController
```php
// backend/controllers/ChatController.php:32
$matchConversations = $this->db->fetchAll(
    "SELECT c.*, m.id as match_id...",
    array_merge([$userId, $userId, $userId, $userId], $params)
);
// Si SQL échoue → Erreur 500
```

#### MatchController
```php
// backend/controllers/MatchController.php:100
$matches = $this->db->fetchAll(
    "SELECT m.id, m.pet1_id...",
    array_merge($params, [$limit, $offset])
);
// Pas de try-catch → Erreur 500 si échoue
```

---

### 3.2 Services non initialisés
**Problèmes potentiels :**
- `ModerationService`, `MatchingService`, `RealtimeService` peuvent échouer à l'initialisation
- Classes manquantes dans `spl_autoload_register()`

**Exemples :**
```php
// backend/controllers/ChatController.php:11
$this->moderationService = new ModerationService();
// Si classe n'existe pas → Erreur fatale 500
```

---

### 3.3 Données JSON invalides
**Problèmes potentiels :**
- `file_get_contents('php://input')` retourne `false`
- `json_decode()` retourne `null` pour JSON invalide
- Données manquantes dans le payload

**Exemple :**
```php
// backend/controllers/AuthController.php:21
$data = json_decode(file_get_contents('php://input'), true);
if (!$data || !is_array($data)) {
    Response::error('Invalid request data', 400);
}
// Mais si Response::error() échoue → Erreur 500
```

---

## 4. Erreurs dans les Services Core

### 4.1 JWT - Secret manquant
**Fichier :** `backend/core/JWT.php`

**Problèmes potentiels :**
- `JWT_SECRET` vide ou non défini
- Exception lancée ligne 32 non capturée dans certains contextes

**Code problématique :**
```php
// backend/core/JWT.php:31-33
if (empty($this->secret)) {
    throw new Exception('JWT secret is required but not configured');
}
```

**Impact :**
- `AuthController::login()` échoue si JWT ne peut pas encoder
- `Middleware::auth()` échoue si JWT ne peut pas décoder

---

### 4.2 SecurityService - Clé de chiffrement manquante
**Fichier :** `backend/core/SecurityService.php`

**Problèmes potentiels :**
- `ENCRYPTION_KEY` manquante ou invalide
- `encrypt()` retourne `false` (ligne 61) → Peut causer des erreurs si non vérifié
- `decrypt()` retourne `false` (ligne 104) → Messages non déchiffrables

**Code problématique :**
```php
// backend/core/SecurityService.php:57-62
if (!$key) {
    Logger::error('SecurityService::encrypt - No encryption key found');
    return false; // Retourne false, mais appelant peut ne pas vérifier
}
```

**Impact :**
- Messages chiffrés échouent
- `ChatController::getConversations()` ligne 93 peut échouer si `decrypt()` retourne `false` et que le code ne gère pas

---

### 4.3 Response - Compression échoue
**Fichier :** `backend/core/Response.php`

**Problèmes potentiels :**
- `brotli_compress()` peut échouer (lignes 55, 147, 265)
- `ob_gzhandler()` peut échouer (lignes 75, 165, 283)
- Headers déjà envoyés → Erreur "Cannot modify header information"

**Code problématique :**
```php
// backend/core/Response.php:54-60
try {
    $compressedData = @brotli_compress($json, 4);
    if ($compressedData !== false && strlen($compressedData) > 0) {
        header('Content-Encoding: br');
        $json = $compressedData;
    }
} catch (Exception $e) {
    // Continue, mais si header déjà envoyé → Erreur 500
}
```

**Impact :**
- Si headers déjà envoyés → Erreur fatale PHP
- Si compression échoue après `echo` → Erreur 500

---

## 5. Erreurs de Middleware

### 5.1 Middleware::auth() - Vérification utilisateur échoue
**Fichier :** `backend/core/Middleware.php`

**Problèmes potentiels :**
- Requête SQL ligne 167 peut échouer
- Exception capturée ligne 254 mais continue → Peut causer des problèmes plus tard
- Colonnes `ban_reason`, `suspension_reason` peuvent manquer

**Code problématique :**
```php
// backend/core/Middleware.php:165-170
try {
    $db = Database::getInstance();
    $user = $db->fetchOne(
        "SELECT id, is_active, is_suspended, is_banned, suspended_until, ban_reason, suspension_reason FROM users WHERE id = ?",
        [$payload['user_id']]
    );
    // Si colonnes manquantes → Erreur SQL → Exception → Erreur 500
} catch (Exception $e) {
    // Logger mais continue → Peut causer des problèmes
    Logger::error('Middleware::auth - Failed to verify user', [...]);
}
```

**Impact :**
- Si exception non capturée correctement → Erreur 500
- Utilisateur peut passer même si vérification échoue

---

### 5.2 Middleware::rateLimit() - Fichiers temporaires
**Fichier :** `backend/core/Middleware.php`

**Problèmes potentiels :**
- `sys_get_temp_dir()` peut ne pas être accessible en écriture
- `file_put_contents()` peut échouer (permissions)
- `file_get_contents()` peut échouer (fichier verrouillé)

**Code problématique :**
```php
// backend/core/Middleware.php:369-377
$cacheFile = sys_get_temp_dir() . '/ratelimit_' . $cacheKey . '.json';
$data = [];
if (file_exists($cacheFile)) {
    $content = file_get_contents($cacheFile);
    $data = json_decode($content, true) ?: [];
}
// Si file_get_contents() échoue → Warning → Peut causer 500 si display_errors activé
```

**Impact :**
- Warnings peuvent devenir erreurs si `display_errors` activé
- Rate limiting peut échouer silencieusement

---

## 6. Erreurs de Routage

### 6.1 Router::dispatch() - Handler échoue
**Fichier :** `backend/core/Router.php`

**Problèmes potentiels :**
- Middleware non trouvé (ligne 57-63) → Continue mais peut causer des problèmes
- Controller non trouvé (ligne 155) → Erreur 404 mais peut devenir 500
- Méthode de contrôleur n'existe pas (ligne 159) → Erreur 500

**Code problématique :**
```php
// backend/core/Router.php:150-197
private function callController($handler, $params) {
    if (is_string($handler) && strpos($handler, '@') !== false) {
        [$controller, $method] = explode('@', $handler);
        $controllerFile = __DIR__ . '/../controllers/' . $controller . '.php';
        
        if (file_exists($controllerFile)) {
            require_once $controllerFile;
            $controllerInstance = new $controller();
            if (method_exists($controllerInstance, $method)) {
                call_user_func_array([$controllerInstance, $method], [$params]);
            } else {
                // Erreur 404, mais si Response::error() échoue → 500
                Response::error('Method not found', 404);
            }
        }
    }
}
```

**Impact :**
- Si `new $controller()` échoue → Erreur 500
- Si `method_exists()` retourne faux mais méthode appelée quand même → Erreur 500

---

### 6.2 Router::matchPath() - Paramètres manquants
**Fichier :** `backend/core/Router.php`

**Problèmes potentiels :**
- Paramètres de route non validés
- `$params` peut contenir des valeurs invalides

**Impact :**
- Contrôleurs peuvent recevoir des paramètres `null` ou invalides
- Exemple : `ChatController::getMessages($params)` avec `$params['id']` manquant

---

## 7. Erreurs de Sécurité et Chiffrement

### 7.1 SecurityService::decrypt() - Données corrompues
**Fichier :** `backend/core/SecurityService.php`

**Problèmes potentiels :**
- Données non chiffrées (anciennes données) → `base64_decode()` échoue
- Données corrompues → `openssl_decrypt()` échoue
- Clé de chiffrement changée → Impossible de déchiffrer les anciens messages

**Code problématique :**
```php
// backend/core/SecurityService.php:124-134
$data = base64_decode($encrypted, true);
if ($data === false) {
    Logger::warning('SecurityService::decrypt - Base64 decode failed', [...]);
    return false; // Retourne false, mais appelant peut ne pas vérifier
}
```

**Impact :**
- `ChatController::getConversations()` ligne 93 peut échouer si `decrypt()` retourne `false`
- Messages non affichés → Erreur côté frontend, mais peut causer 500 si code ne gère pas

---

### 7.2 JWT::decode() - Token invalide
**Fichier :** `backend/core/JWT.php`

**Problèmes potentiels :**
- Token malformé → `explode('.', $token)` retourne moins de 3 parties
- Signature invalide → `sign()` ne correspond pas
- Token révoqué mais table `jwt_blacklist` n'existe pas → Exception

**Code problématique :**
```php
// backend/core/JWT.php:102-117
private function isRevoked($jti) {
    try {
        $db = Database::getInstance();
        $result = $db->fetchOne(
            "SELECT COUNT(*) as count FROM jwt_blacklist WHERE jti = ? AND expires_at > NOW()",
            [$jti]
        );
        return ($result['count'] ?? 0) > 0;
    } catch (Exception $e) {
        // Si table n'existe pas → Retourne false (pas révoqué)
        return false;
    }
}
```

**Impact :**
- Si table `jwt_blacklist` manquante → Exception peut être lancée ailleurs
- Token révoqué peut être accepté

---

## 8. Erreurs de Fichiers et Uploads

### 8.1 FileUpload - Permissions
**Fichier :** `backend/core/FileUpload.php` (non lu mais probablement présent)

**Problèmes potentiels :**
- Répertoire `uploads/` non accessible en écriture
- `move_uploaded_file()` échoue
- Taille de fichier dépasse `upload_max_filesize` ou `post_max_size`

**Impact :**
- Uploads échouent → Erreur 500 si non géré
- `PetController`, `UserController` peuvent échouer lors des uploads

---

### 8.2 index.php - Servir les fichiers statiques
**Fichier :** `backend/public/index.php`

**Problèmes potentiels :**
- `mime_content_type()` peut retourner `false` (ligne 125)
- `readfile()` peut échouer (permissions, fichier verrouillé)
- Fichier n'existe pas → 404 mais peut devenir 500 si code échoue

**Code problématique :**
```php
// backend/public/index.php:121-142
if (preg_match('#^/uploads/#', $path)) {
    $filePath = __DIR__ . $path;
    if (file_exists($filePath) && is_file($filePath)) {
        $mimeType = mime_content_type($filePath);
        if (!$mimeType) {
            // Fallback, mais si extension inconnue → 'application/octet-stream'
        }
        readfile($filePath); // Peut échouer
        exit;
    }
}
```

**Impact :**
- Si `readfile()` échoue → Erreur 500
- Si headers déjà envoyés → Erreur fatale

---

## 9. Erreurs de Mémoire et Performance

### 9.1 Requêtes SQL lourdes
**Problèmes potentiels :**
- `ChatController::getConversations()` fait plusieurs requêtes complexes
- `MatchController::getMatches()` fait des boucles avec requêtes SQL (lignes 120-133)
- Pas de pagination sur certaines requêtes

**Exemple :**
```php
// backend/controllers/MatchController.php:120-133
foreach ($matches as &$match) {
    $pet1Images = $this->db->fetchAll(...); // Requête SQL dans une boucle
    $pet2Images = $this->db->fetchAll(...); // Requête SQL dans une boucle
}
```

**Impact :**
- Timeout de requête
- Mémoire insuffisante
- Erreur 500 si limite de mémoire atteinte

---

### 9.2 Compression de grandes réponses
**Fichier :** `backend/core/Response.php`

**Problèmes potentiels :**
- Compression de très grandes réponses (>10MB) peut échouer
- Mémoire insuffisante pour `brotli_compress()`

**Impact :**
- Erreur "Allowed memory size exhausted" → Erreur 500

---

## 10. Recommandations

### 10.1 Corrections Immédiates

1. **Ajouter try-catch dans tous les contrôleurs**
   ```php
   public function getMatches() {
       try {
           // Code existant
       } catch (PDOException $e) {
           Logger::error('MatchController::getMatches - Database error', [...]);
           Response::error('Erreur lors de la récupération des matches', 500);
       } catch (Exception $e) {
           Logger::error('MatchController::getMatches - Error', [...]);
           Response::exception($e, 500);
       }
   }
   ```

2. **Vérifier les colonnes avant utilisation**
   ```php
   // Utiliser fetchOneSafe() au lieu de fetchOne()
   $user = $db->fetchOneSafe(
       "SELECT id, is_active, is_suspended, is_banned, suspended_until, ban_reason, suspension_reason FROM users WHERE id = ?",
       "SELECT id, is_active, is_suspended, is_banned, suspended_until FROM users WHERE id = ?",
       [$userId],
       'users',
       'ban_reason'
   );
   ```

3. **Valider les données avant utilisation**
   ```php
   // Avant d'utiliser $params['id']
   if (empty($params['id']) || !is_numeric($params['id'])) {
       Response::error('Invalid conversation ID', 400);
   }
   ```

4. **Gérer les retours false de SecurityService**
   ```php
   $decrypted = SecurityService::decrypt($conversation['last_message']);
   if ($decrypted === false) {
       $conversation['last_message'] = '[Message non disponible]';
   } else {
       $conversation['last_message'] = $decrypted;
   }
   ```

### 10.2 Améliorations à Long Terme

1. **Centraliser la gestion d'erreurs**
   - Créer un `ErrorHandler` centralisé
   - Toutes les exceptions passent par ce handler

2. **Ajouter des tests unitaires**
   - Tester chaque contrôleur avec des données invalides
   - Tester les cas limites (colonnes manquantes, etc.)

3. **Monitoring et alertes**
   - Utiliser `ErrorMonitor` pour tracker les erreurs 500
   - Alertes automatiques si taux d'erreur > seuil

4. **Optimiser les requêtes SQL**
   - Éviter les requêtes dans les boucles
   - Utiliser des JOINs au lieu de requêtes multiples
   - Ajouter des index sur les colonnes fréquemment utilisées

5. **Valider l'environnement au démarrage**
   - Vérifier que toutes les variables d'environnement sont présentes
   - Vérifier que toutes les tables/colonnes existent
   - Vérifier les permissions des répertoires

---

## 📊 Points Critiques par Priorité

### 🔴 Critique (Causes fréquentes d'erreurs 500)
1. Exceptions non capturées dans les contrôleurs
2. Requêtes SQL échouent (colonnes/tables manquantes)
3. JWT_SECRET ou ENCRYPTION_KEY manquants
4. Connexion base de données échoue

### 🟠 Important (Causes occasionnelles)
5. SecurityService::decrypt() retourne false non géré
6. Middleware::auth() exception non capturée correctement
7. Router::callController() échoue si classe/méthode manquante
8. Compression échoue après headers envoyés

### 🟡 Mineur (Causes rares)
9. Rate limiting fichiers temporaires
10. Uploads permissions
11. Mémoire insuffisante pour grandes réponses

---

## ✅ Checklist de Vérification

- [ ] Tous les contrôleurs ont des try-catch autour des opérations DB
- [ ] Toutes les variables d'environnement sont définies
- [ ] Toutes les tables et colonnes existent (migrations appliquées)
- [ ] Les retours `false` de `SecurityService` sont gérés
- [ ] Les paramètres de route sont validés avant utilisation
- [ ] Les permissions des répertoires sont correctes
- [ ] Le monitoring d'erreurs est actif
- [ ] Les logs sont consultables et analysables

---

**Date de l'analyse :** 2025-12-03  
**Version analysée :** Backend MattingMatch  
**Analysé par :** Auto (AI Assistant)

