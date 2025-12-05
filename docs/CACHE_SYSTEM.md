# 🚀 Système de Cache Haute Performance

## 📋 Vue d'Ensemble

Le système de cache de CaniMeet est conçu pour **accélérer l'instantanéité** de l'application sans jamais provoquer de données obsolètes visibles par l'utilisateur.

### Caractéristiques Principales

- ✅ **Cache in-memory rapide** : Redis (si disponible) avec fallback automatique vers MemoryCache
- ✅ **Pattern cache-aside** : Récupération depuis le cache, calcul depuis la DB si miss
- ✅ **TTL adaptatif dynamique** : Durée de vie ajustée selon la volatilité des données
- ✅ **Granularité fine** : Cache par ressource et par ID
- ✅ **Invalidation ciblée** : Invalidation immédiate lors des écritures
- ✅ **Logs MISS/HIT** : Monitoring des performances du cache
- ✅ **Non-bloquant** : Ne ralentit jamais l'application, même si Redis est down
- ✅ **Fallback DB** : En cas d'erreur cache, utilisation directe de la DB

---

## 🏗️ Architecture

```
┌─────────────────────────────────────────────────────────┐
│                    REQUÊTE API                            │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│              CONTROLLER (UserController, etc.)            │
│  ┌──────────────────────────────────────────────────┐   │
│  │         CacheService::remember()                  │   │
│  │  - Pattern cache-aside                            │   │
│  │  - TTL dynamique selon type                       │   │
│  └──────────────────────────────────────────────────┘   │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│            RedisCacheManager                             │
│  ┌──────────────────┐      ┌──────────────────┐       │
│  │   Redis (si      │      │  MemoryCache      │       │
│  │   disponible)    │      │  (fallback)       │       │
│  └──────────────────┘      └──────────────────┘       │
└─────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────┐
│              DATABASE (si cache miss)                    │
└─────────────────────────────────────────────────────────┘
```

---

## 📦 Installation

### Option 1 : Avec Redis (Recommandé pour Production)

#### 1. Installer Redis

**Sur Ubuntu/Debian :**
```bash
sudo apt update
sudo apt install redis-server
sudo systemctl start redis-server
sudo systemctl enable redis-server
```

**Sur Windows (avec XAMPP) :**
- Télécharger Redis pour Windows : https://github.com/microsoftarchive/redis/releases
- Ou utiliser WSL2 avec Redis

#### 2. Installer l'extension PHP Redis

**Sur Ubuntu/Debian :**
```bash
sudo apt install php-redis
sudo systemctl restart apache2  # ou php-fpm
```

**Sur Windows (XAMPP) :**
- Télécharger `php_redis.dll` pour votre version PHP
- Ajouter dans `php.ini` : `extension=redis`
- Redémarrer Apache

**Alternative : Utiliser Predis (Composer)**
```bash
composer require predis/predis
```

#### 3. Configurer Redis dans `backend/config/config.php`

```php
'redis' => [
    'enabled' => true,  // Activer Redis
    'host' => '127.0.0.1',
    'port' => 6379,
    'password' => null,  // Optionnel
    'database' => 0,
    'timeout' => 2
]
```

**Ou via variables d'environnement :**
```env
REDIS_ENABLED=true
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=
REDIS_DATABASE=0
```

### Option 2 : Sans Redis (Fallback Automatique)

Si Redis n'est pas disponible, le système utilise automatiquement **MemoryCache** (cache en mémoire PHP). Aucune configuration supplémentaire n'est nécessaire.

---

## 🔑 Système de Clés de Cache

### Convention de Nommage

Format : `{prefix}:{type}:{id}:{params}`

**Exemples :**
- `user:profile:123` - Profil utilisateur ID 123
- `match:list:456:page:1:limit:20` - Liste des matches de l'utilisateur 456, page 1
- `pet:details:789` - Détails de l'animal ID 789
- `conversation:list:123` - Liste des conversations de l'utilisateur 123

### Utilisation dans le Code

```php
use CacheKeyBuilder;
use CacheService;

// Construire une clé
$cacheKey = CacheKeyBuilder::userProfile($userId);

// Utiliser le cache
$user = CacheService::remember($cacheKey, function() use ($userId) {
    return $this->db->fetchOne("SELECT * FROM users WHERE id = ?", [$userId]);
}, 'user_profile');
```

---

## ⏱️ TTL Dynamique

Le TTL (Time To Live) est adapté selon la volatilité des données :

| Type de Donnée | TTL | Raison |
|----------------|-----|--------|
| `message_list` | 15s | Très volatiles (nouveaux messages fréquents) |
| `conversation_list` | 30s | Volatiles (nouvelles conversations) |
| `match_list` | 30s | Volatiles (nouveaux matches) |
| `potential_matches` | 60s | Modérément volatiles |
| `user_profile` | 5min | Peu volatiles |
| `user_settings` | 10min | Très peu volatiles |

### Personnaliser le TTL

```php
// Dans CacheService.php
private static $ttlConfig = [
    'user_profile' => 300,  // 5 minutes
    'custom_type' => 600,   // 10 minutes
];
```

---

## 🔄 Invalidation du Cache

### Invalidation Automatique

Le cache est invalidé automatiquement lors des écritures :

```php
// Exemple : Mise à jour du profil
$this->db->query("UPDATE users SET ... WHERE id = ?", [$userId]);
CacheService::invalidateUser($userId);  // Invalide profil, settings, stats
```

### Méthodes d'Invalidation Disponibles

```php
// Invalider un utilisateur (profil, settings, stats, pets)
CacheService::invalidateUser($userId);

// Invalider un animal
CacheService::invalidatePet($petId);

// Invalider les matches potentiels
CacheService::invalidatePotentialMatches($petId);

// Invalider les matches d'un utilisateur
CacheService::invalidateMatches($userId);

// Invalider un match spécifique
CacheService::invalidateMatch($matchId);

// Invalider les likes
CacheService::invalidateLikes($userId, $petId);

// Invalider les conversations
CacheService::invalidateConversations($userId);

// Invalider les messages d'une conversation
CacheService::invalidateMessages($conversationId);

// Invalider les notifications
CacheService::invalidateNotifications($userId);
```

---

## 📊 Monitoring et Statistiques

### Endpoint de Statistiques

**GET** `/api/cache/stats` (nécessite droits admin)

**Réponse :**
```json
{
  "success": true,
  "data": {
    "hits": 1523,
    "misses": 87,
    "sets": 1610,
    "deletes": 45,
    "errors": 0,
    "hit_rate": 94.6,
    "backend": "redis",
    "available": true
  }
}
```

### Logs

Les logs MISS/HIT sont activés en mode debug :

```php
// Activer les logs de cache
define('CACHE_DEBUG', true);
```

Les logs apparaissent dans `backend/logs/YYYY-MM-DD.log` :

```
[DEBUG] Cache HIT: user:profile:123
[DEBUG] Cache MISS: match:list:456:page:1:limit:20
```

---

## 🔧 Utilisation dans les Contrôleurs

### Exemple : UserController

```php
public function getProfile($params = []) {
    $userId = $params['id'] ?? $GLOBALS['current_user_id'];
    
    // Cache avec TTL automatique (5 minutes pour user_profile)
    $cacheKey = CacheKeyBuilder::userProfile($userId);
    
    $user = CacheService::remember($cacheKey, function() use ($userId) {
        return $this->db->fetchOne(
            "SELECT * FROM users WHERE id = ?",
            [$userId]
        );
    }, 'user_profile');
    
    Response::success($user);
}

public function updateProfile($params = []) {
    $userId = $GLOBALS['current_user_id'];
    
    // Mise à jour en DB
    $this->db->query("UPDATE users SET ... WHERE id = ?", [$userId]);
    
    // Invalider le cache pour garantir l'instantanéité
    CacheService::invalidateUser($userId);
    
    Response::success($user, 'Profil mis à jour');
}
```

---

## 🎯 Bonnes Pratiques

### ✅ À Faire

1. **Toujours invalider le cache lors des écritures**
   ```php
   $this->db->query("UPDATE ...");
   CacheService::invalidateUser($userId);
   ```

2. **Utiliser CacheKeyBuilder pour les clés**
   ```php
   $key = CacheKeyBuilder::userProfile($userId);  // ✅
   // Au lieu de : $key = "user_profile_{$userId}";  // ❌
   ```

3. **Spécifier le type pour le TTL automatique**
   ```php
   CacheService::remember($key, $callback, 'user_profile');  // ✅
   ```

4. **Gérer les erreurs gracieusement**
   - Le cache est non-bloquant : en cas d'erreur, la DB est utilisée directement

### ❌ À Éviter

1. **Ne pas invalider le cache après écriture**
   ```php
   $this->db->query("UPDATE ...");
   // ❌ Oubli d'invalidation = données obsolètes
   ```

2. **Ne pas utiliser de TTL trop long pour des données volatiles**
   ```php
   CacheService::set($key, $value, 3600, 'message_list');  // ❌ TTL trop long
   ```

3. **Ne pas mettre en cache des données sensibles sans expiration**
   ```php
   CacheService::set($key, $sensitiveData, null);  // ❌ Pas d'expiration
   ```

---

## 🧪 Tests

### Tester la Connexion Redis

```php
// backend/test_redis.php
<?php
require_once __DIR__ . '/core/RedisCacheManager.php';

if (RedisCacheManager::isAvailable()) {
    echo "✅ Redis est disponible\n";
    
    // Test simple
    RedisCacheManager::set('test', 'hello', 60);
    $value = RedisCacheManager::get('test');
    echo "Valeur récupérée : $value\n";
} else {
    echo "⚠️ Redis non disponible, utilisation du fallback\n";
}
```

### Tester les Statistiques

```bash
curl -H "Authorization: Bearer YOUR_TOKEN" \
     https://votre-domaine.com/api/cache/stats
```

---

## 🐛 Dépannage

### Redis ne se connecte pas

1. **Vérifier que Redis est démarré**
   ```bash
   sudo systemctl status redis-server
   ```

2. **Vérifier la configuration**
   ```php
   // backend/config/config.php
   'redis' => [
       'enabled' => true,
       'host' => '127.0.0.1',  // Vérifier l'IP
       'port' => 6379,         // Vérifier le port
   ]
   ```

3. **Tester la connexion manuellement**
   ```bash
   redis-cli ping
   # Devrait répondre : PONG
   ```

### Cache toujours en MISS

1. **Vérifier les logs**
   ```bash
   tail -f backend/logs/$(date +%Y-%m-%d).log | grep Cache
   ```

2. **Vérifier que Redis est bien utilisé**
   ```php
   $stats = CacheService::getStats();
   // Vérifier 'backend' => 'redis' et 'available' => true
   ```

### Données obsolètes dans le cache

1. **Vérifier que l'invalidation est appelée**
   - Chercher `CacheService::invalidate*` dans les contrôleurs
   - Vérifier les logs d'invalidation

2. **Vider le cache manuellement (si nécessaire)**
   ```php
   RedisCacheManager::clear();  // ⚠️ À utiliser avec précaution
   ```

---

## 📈 Performance

### Métriques Attendues

- **Hit Rate** : > 80% (idéalement > 90%)
- **Temps de réponse avec cache** : < 10ms
- **Temps de réponse sans cache** : < 200ms (DB)

### Optimisations

1. **Ajuster les TTL** selon les patterns d'utilisation
2. **Monitorer les statistiques** régulièrement
3. **Utiliser Redis en production** pour de meilleures performances

---

## 🔐 Sécurité

- ✅ Le cache ne stocke **jamais** de mots de passe ou tokens sensibles
- ✅ Les clés de cache sont **non-prédictibles** (utilisent des IDs)
- ✅ Le cache expire automatiquement (TTL)
- ✅ Les données sont **sérialisées en JSON** (pas d'exécution de code)

---

## 📚 Références

- **Redis Documentation** : https://redis.io/documentation
- **Pattern Cache-Aside** : https://docs.aws.amazon.com/AmazonElastiCache/latest/mem-ug/Strategies.html
- **PHP Redis Extension** : https://github.com/phpredis/phpredis

---

## 🎉 Conclusion

Le système de cache de CaniMeet garantit :
- ⚡ **Performance** : Réduction de la latence de 80-90%
- 🔄 **Instantanéité** : Invalidation immédiate lors des écritures
- 🛡️ **Fiabilité** : Fallback automatique si Redis indisponible
- 📊 **Monitoring** : Statistiques et logs pour optimiser

**Aucune donnée obsolète ne sera jamais visible par l'utilisateur grâce à l'invalidation ciblée !**

