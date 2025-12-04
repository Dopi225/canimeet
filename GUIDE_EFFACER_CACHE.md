# Guide Complet pour Effacer le Cache de l'Application

## 📋 Types de Cache dans l'Application

Votre application utilise plusieurs types de cache :

1. **Cache applicatif** (fichiers dans `backend/cache/`)
2. **OPcache PHP** (cache des fichiers PHP compilés)
3. **Cache frontend** (React Query dans le navigateur)
4. **Rate limiting cache** (fichiers temporaires système)
5. **MemoryCache** (cache en mémoire)

---

## 🚀 Méthodes pour Effacer le Cache

### Méthode 1 : Via l'URL (Recommandé) ⭐

**Endpoint :** `https://votre-domaine.com/api/clear_cache.php`

**Ou en local :**
```
http://localhost/backend/public/clear_cache.php
```

**Ce que cela fait :**
- ✅ Vide l'OPcache PHP
- ✅ Vide le cache applicatif (fichiers dans `backend/cache/`)
- ✅ Retourne un JSON avec le résultat

**Exemple de réponse :**
```json
{
    "success": true,
    "message": "OPcache cleared successfully",
    "opcache_enabled": true,
    "app_cache_cleared": 15,
    "timestamp": "2025-12-03 20:30:00"
}
```

---

### Méthode 2 : Via la Ligne de Commande (Terminal)

#### A. Effacer le cache applicatif uniquement

```bash
# Depuis la racine du projet
cd backend
php -r "require 'core/Cache.php'; echo Cache::clear() . ' fichiers supprimés';"
```

#### B. Effacer OPcache (si disponible)

```bash
php -r "if (function_exists('opcache_reset')) { opcache_reset(); echo 'OPcache cleared'; } else { echo 'OPcache not available'; }"
```

#### C. Effacer tout (script complet)

```bash
# Windows PowerShell
cd backend\public
php clear_cache.php

# Linux/Mac
cd backend/public
php clear_cache.php
```

---

### Méthode 3 : Effacer Manuellement les Fichiers

#### A. Cache applicatif

**Répertoire :** `backend/cache/`

```bash
# Windows PowerShell
Remove-Item backend\cache\*.cache -Force

# Linux/Mac
rm -f backend/cache/*.cache
```

**⚠️ Attention :** Ne supprimez PAS le fichier `env_validated.flag` si présent.

#### B. Rate limiting cache

**Répertoire :** Répertoire temporaire système (`sys_get_temp_dir()`)

**Windows :** `C:\Windows\Temp\ratelimit_*.json`  
**Linux/Mac :** `/tmp/ratelimit_*.json`

```bash
# Windows PowerShell
Remove-Item $env:TEMP\ratelimit_*.json -Force

# Linux/Mac
rm -f /tmp/ratelimit_*.json
```

---

### Méthode 4 : Via le Code PHP

#### Effacer le cache applicatif

```php
require_once 'backend/core/Cache.php';
$count = Cache::clear();
echo "$count fichiers de cache supprimés";
```

#### Effacer OPcache

```php
if (function_exists('opcache_reset')) {
    opcache_reset();
    echo "OPcache cleared";
}
```

#### Effacer le cache par préfixe

```php
require_once 'backend/core/Cache.php';
// Supprimer tous les caches de matching pour un petId
Cache::deleteByPrefix('potential_matches_123_');
```

#### Effacer les entrées expirées uniquement

```php
require_once 'backend/core/Cache.php';
$count = Cache::cleanExpired();
echo "$count fichiers expirés supprimés";
```

---

### Méthode 5 : Cache Frontend (React Query)

Le cache frontend est dans le navigateur. Pour l'effacer :

#### A. Via le navigateur

1. **Chrome/Edge :**
   - `F12` → Onglet "Application" → "Storage" → "Clear site data"
   - Ou `Ctrl+Shift+Delete` → Cocher "Cached images and files"

2. **Firefox :**
   - `F12` → Onglet "Storage" → Clic droit → "Delete All"
   - Ou `Ctrl+Shift+Delete` → Cocher "Cache"

3. **Safari :**
   - `Cmd+Option+E` (vider le cache)

#### B. Via le Code (dans votre app React)

```javascript
import { useQueryClient } from '@tanstack/react-query';

const queryClient = useQueryClient();

// Effacer tout le cache
queryClient.clear();

// Ou invalider des queries spécifiques
queryClient.invalidateQueries(['conversations']);
queryClient.invalidateQueries(['matches']);
```

---

## 🔧 Script Automatique Complet

Créez un fichier `clear_all_cache.php` à la racine :

```php
<?php
/**
 * Script pour effacer TOUS les caches de l'application
 */

header('Content-Type: application/json; charset=utf-8');

$results = [
    'timestamp' => date('Y-m-d H:i:s'),
    'caches_cleared' => []
];

// 1. Cache applicatif
if (file_exists(__DIR__ . '/backend/core/Cache.php')) {
    require_once __DIR__ . '/backend/core/Cache.php';
    $count = Cache::clear();
    $results['caches_cleared']['app_cache'] = [
        'success' => true,
        'files_deleted' => $count
    ];
} else {
    $results['caches_cleared']['app_cache'] = [
        'success' => false,
        'error' => 'Cache.php not found'
    ];
}

// 2. OPcache
if (function_exists('opcache_reset')) {
    if (ini_get('opcache.enable')) {
        opcache_reset();
        $results['caches_cleared']['opcache'] = [
            'success' => true,
            'message' => 'OPcache cleared'
        ];
    } else {
        $results['caches_cleared']['opcache'] = [
            'success' => true,
            'message' => 'OPcache is disabled'
        ];
    }
} else {
    $results['caches_cleared']['opcache'] = [
        'success' => false,
        'message' => 'OPcache extension not available'
    ];
}

// 3. Rate limiting cache
$tempDir = sys_get_temp_dir();
$rateLimitFiles = glob($tempDir . '/ratelimit_*.json');
$rateLimitCount = 0;
foreach ($rateLimitFiles as $file) {
    if (is_file($file) && unlink($file)) {
        $rateLimitCount++;
    }
}
$results['caches_cleared']['rate_limit'] = [
    'success' => true,
    'files_deleted' => $rateLimitCount
];

// 4. MemoryCache (si utilisé)
if (file_exists(__DIR__ . '/backend/core/MemoryCache.php')) {
    require_once __DIR__ . '/backend/core/MemoryCache.php';
    if (method_exists('MemoryCache', 'clear')) {
        MemoryCache::clear();
        $results['caches_cleared']['memory_cache'] = [
            'success' => true,
            'message' => 'MemoryCache cleared'
        ];
    }
}

$results['total_caches_cleared'] = count($results['caches_cleared']);
$results['success'] = true;

echo json_encode($results, JSON_PRETTY_PRINT);
```

**Utilisation :**
```
http://localhost/clear_all_cache.php
```

---

## 📍 Emplacements des Caches

| Type de Cache | Emplacement | Méthode de Suppression |
|---------------|-------------|------------------------|
| **Cache applicatif** | `backend/cache/*.cache` | `Cache::clear()` |
| **OPcache** | Mémoire PHP | `opcache_reset()` |
| **Rate limiting** | `sys_get_temp_dir()/ratelimit_*.json` | Suppression manuelle |
| **MemoryCache** | Mémoire PHP | `MemoryCache::clear()` |
| **Frontend (React Query)** | Navigateur | Via DevTools ou `queryClient.clear()` |

---

## ⚡ Commandes Rapides

### Windows PowerShell

```powershell
# Effacer cache applicatif
cd backend; php -r "require 'core/Cache.php'; Cache::clear();"

# Effacer rate limiting
Remove-Item $env:TEMP\ratelimit_*.json -Force

# Effacer OPcache
php -r "if(function_exists('opcache_reset')){opcache_reset();echo 'OK';}"
```

### Linux/Mac

```bash
# Effacer cache applicatif
cd backend && php -r "require 'core/Cache.php'; Cache::clear();"

# Effacer rate limiting
rm -f /tmp/ratelimit_*.json

# Effacer OPcache
php -r "if(function_exists('opcache_reset')){opcache_reset();echo 'OK';}"
```

---

## 🔄 Quand Effacer le Cache ?

### Après un déploiement
✅ Toujours effacer OPcache et cache applicatif

### Après modification de la configuration
✅ Effacer cache applicatif

### En cas de comportement étrange
✅ Effacer tous les caches

### Après modification du code PHP
✅ Effacer OPcache

### En cas d'erreurs 500
✅ Effacer OPcache et cache applicatif

---

## 🛡️ Sécurité

⚠️ **Important en production :**

1. **Protéger `clear_cache.php`** avec authentification
2. **Limiter l'accès** par IP whitelist
3. **Ne pas exposer** ces endpoints publiquement

**Exemple de protection :**

```php
// En haut de clear_cache.php
$allowedIPs = ['127.0.0.1', '::1', 'VOTRE_IP_PRODUCTION'];
$clientIP = $_SERVER['REMOTE_ADDR'] ?? '';

if (!in_array($clientIP, $allowedIPs)) {
    http_response_code(403);
    die(json_encode(['error' => 'Forbidden']));
}
```

---

## 📊 Vérifier l'État du Cache

```php
require_once 'backend/core/Cache.php';

// Compter les fichiers de cache
$cacheDir = __DIR__ . '/backend/cache';
$files = glob($cacheDir . '/*.cache');
echo "Nombre de fichiers de cache : " . count($files);

// Vérifier OPcache
if (function_exists('opcache_get_status')) {
    $status = opcache_get_status();
    echo "OPcache enabled : " . ($status['opcache_enabled'] ? 'Oui' : 'Non');
    echo "Cached scripts : " . $status['opcache_statistics']['num_cached_scripts'];
}
```

---

**Date :** 2025-12-03  
**Fichiers concernés :** `backend/core/Cache.php`, `backend/public/clear_cache.php`

