# Analyse des Erreurs 500 liées au Token JWT

## 🔴 Moments où une erreur 500 peut survenir pour le token

### 1. **JWT_SECRET manquant ou vide** ⚠️ CRITIQUE

**Fichier :** `backend/core/JWT.php`

**Ligne 32 :** Si `JWT_SECRET` est vide, une exception est lancée :
```php
if (empty($this->secret)) {
    throw new Exception('JWT secret is required but not configured');
}
```

**Quand cela cause une 500 :**
- Lors de `JWT::decode($token)` (ligne 60) → `new self()` → `__construct()` échoue
- Si l'exception n'est pas capturée dans `Middleware::auth()`, cela cause une 500

**Code problématique :**
```php
// backend/core/JWT.php:59-62
public static function decode($token) {
    $instance = new self(); // ← Si JWT_SECRET manque, Exception lancée ici
    return $instance->decodeInstance($token);
}
```

**Dans Middleware::auth() ligne 128-144 :**
```php
try {
    $payload = JWT::decode($token); // ← Si JWT::__construct() échoue, Exception non capturée correctement
} catch (Exception $e) {
    // Retourne 401, mais si l'exception est lancée AVANT d'arriver ici...
    http_response_code(401);
    // ...
}
```

**Solution :** L'exception est normalement capturée, mais si `JWT_SECRET` est manquant, l'erreur peut survenir avant.

---

### 2. **Erreur lors de la création de l'instance JWT**

**Problème :** Si `config.php` échoue à charger ET que `$_ENV['JWT_SECRET']` est aussi vide, l'exception est lancée.

**Scénario :**
1. `JWT::decode($token)` est appelé
2. `new self()` est exécuté
3. `__construct()` essaie de charger `config.php` → échoue
4. Fallback vers `$_ENV['JWT_SECRET']` → vide
5. Exception lancée ligne 32
6. Si cette exception n'est pas capturée correctement → **Erreur 500**

---

### 3. **Erreur dans JWT::isRevoked() - Table jwt_blacklist manquante**

**Fichier :** `backend/core/JWT.php` ligne 102-117

**Problème :** Si la table `jwt_blacklist` n'existe pas, une exception PDO peut être lancée.

**Code :**
```php
private function isRevoked($jti) {
    try {
        $db = Database::getInstance();
        $result = $db->fetchOne(
            "SELECT COUNT(*) as count FROM jwt_blacklist WHERE jti = ? AND expires_at > NOW()",
            [$jti]
        );
        return ($result['count'] ?? 0) > 0;
    } catch (Exception $e) {
        // Si la table n'existe pas encore, ignorer
        return false;
    }
}
```

**Quand cela cause une 500 :**
- Normalement capturé, mais si `Database::getInstance()` échoue AVANT le try-catch → 500

---

### 4. **Erreur dans base64_decode() ou json_decode()**

**Fichier :** `backend/core/JWT.php` ligne 80

**Problème :** Si le token est corrompu, `base64_decode()` ou `json_decode()` peuvent échouer.

**Code :**
```php
$payload = json_decode($this->base64UrlDecode($payloadEncoded), true);
```

**Quand cela cause une 500 :**
- Normalement retourne `null` (ligne 82-84), mais si une erreur fatale survient → 500

---

### 5. **Erreur dans hash_hmac() - Extension manquante**

**Fichier :** `backend/core/JWT.php` ligne 145

**Problème :** Si l'extension `hash` n'est pas disponible, `hash_hmac()` peut causer une erreur fatale.

**Code :**
```php
private function sign($data) {
    return $this->base64UrlEncode(hash_hmac('sha256', $data, $this->secret, true));
}
```

**Quand cela cause une 500 :**
- Si `hash_hmac()` n'existe pas → Erreur fatale PHP → 500

---

## ✅ Solutions pour éviter les erreurs 500

### Solution 1 : Améliorer la gestion d'erreurs dans JWT::decode()

```php
public static function decode($token) {
    try {
        $instance = new self();
        return $instance->decodeInstance($token);
    } catch (Exception $e) {
        // Logger l'erreur
        Logger::error('JWT::decode - Failed to create instance', [
            'error' => $e->getMessage()
        ]);
        // Retourner null au lieu de lancer l'exception
        return null;
    }
}
```

### Solution 2 : Vérifier JWT_SECRET au démarrage

Dans `backend/public/index.php` ou `backend/core/EnvironmentValidator.php`, vérifier que `JWT_SECRET` est défini.

### Solution 3 : Améliorer Middleware::auth()

S'assurer que toutes les exceptions de JWT sont capturées :

```php
try {
    $payload = JWT::decode($token);
    if ($payload === null) {
        // Token invalide, retourner 401
        http_response_code(401);
        // ...
        exit;
    }
} catch (Exception $e) {
    // Logger et retourner 401 au lieu de laisser l'exception remonter
    Logger::error('Middleware::auth - JWT decode exception', [
        'error' => $e->getMessage()
    ]);
    http_response_code(401);
    // ...
    exit;
}
```

---

## 📊 Résumé des causes d'erreur 500 pour le token

| Cause | Probabilité | Impact | Solution |
|-------|-------------|--------|----------|
| JWT_SECRET manquant | 🔴 Haute | Critique | Vérifier au démarrage |
| Table jwt_blacklist manquante | 🟡 Moyenne | Moyen | Migration automatique |
| Extension hash manquante | 🟢 Faible | Critique | Vérifier extensions PHP |
| Token corrompu | 🟡 Moyenne | Faible | Validation améliorée |
| Erreur dans config.php | 🟡 Moyenne | Critique | Fallback amélioré |

---

## 🔍 Comment diagnostiquer

1. **Vérifier les logs :**
   ```bash
   grep -i "jwt\|token" backend/logs/*.log
   ```

2. **Vérifier JWT_SECRET :**
   ```php
   // Dans backend/public/debug_env.php
   var_dump($_ENV['JWT_SECRET']);
   ```

3. **Tester JWT::decode() :**
   ```php
   try {
       $payload = JWT::decode($token);
   } catch (Exception $e) {
       echo "Erreur: " . $e->getMessage();
   }
   ```

---

**Date :** 2025-12-03  
**Fichiers concernés :** `backend/core/JWT.php`, `backend/core/Middleware.php`

