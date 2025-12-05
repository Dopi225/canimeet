# 🚀 Guide de Déploiement - Système de Cache

## ✅ Étape 1 : Vérification Locale

### 1.1 Tester que Predis fonctionne
Créez un fichier de test : `backend/test-redis.php`

```php
<?php
require_once __DIR__ . '/vendor/autoload.php';

try {
    $client = new Predis\Client([
        'scheme' => 'tcp',
        'host'   => '127.0.0.1',
        'port'   => 6379,
    ]);
    
    $client->set('test', 'OK');
    $value = $client->get('test');
    
    echo "✅ Predis fonctionne ! Valeur: $value\n";
} catch (Exception $e) {
    echo "❌ Erreur: " . $e->getMessage() . "\n";
    echo "ℹ️  Le système utilisera automatiquement MemoryCache en fallback\n";
}
```

Exécutez : `php backend/test-redis.php`

### 1.2 Vérifier que le cache fonctionne
Testez une requête API et vérifiez les logs pour voir les HIT/MISS.

## 📦 Étape 2 : Préparation pour l'Upload

### 2.1 Fichiers à INCLURE dans l'upload

✅ **À UPLOADER :**
```
backend/
├── composer.json          ✅ (nécessaire)
├── composer.lock          ✅ (nécessaire)
├── vendor/               ✅ (TOUT le dossier vendor/)
├── config/
│   └── config.php        ✅ (avec config Redis)
├── core/
│   ├── RedisCacheManager.php  ✅
│   ├── CacheService.php       ✅
│   └── CacheKeyBuilder.php    ✅
└── controllers/          ✅ (tous les controllers modifiés)
```

### 2.2 Fichiers à EXCLURE (optionnel mais recommandé)

❌ **À NE PAS UPLOADER (si déjà sur l'hébergeur) :**
- `.env` (ne JAMAIS uploader, contient les secrets)
- `cache/` (sera recréé automatiquement)
- `logs/` (sera recréé automatiquement)
- `uploads/` (si déjà présent sur l'hébergeur)

### 2.3 Vérifier le .gitignore

Assurez-vous que votre `.gitignore` contient :
```
vendor/
.env
*.log
cache/
```

## 🌐 Étape 3 : Configuration sur l'Hébergeur

### 3.1 Upload des fichiers

**Option A : Via FTP/SFTP**
1. Connectez-vous à votre hébergeur
2. Uploadez le dossier `backend/vendor/` complet
3. Uploadez les fichiers modifiés (config, core, controllers)

**Option B : Via Git (recommandé)**
```bash
# Sur votre machine locale
git add .
git commit -m "Add Redis cache system"
git push

# Sur l'hébergeur (via SSH)
cd /chemin/vers/votre/projet
git pull
cd backend
composer install --no-dev --optimize-autoloader
```

### 3.2 Installer les dépendances sur l'hébergeur

**Si vous avez accès SSH :**
```bash
cd /chemin/vers/backend
composer install --no-dev --optimize-autoloader
```

**Si vous n'avez PAS accès SSH :**
- Uploadez manuellement le dossier `vendor/` complet depuis votre machine locale
- Le dossier `vendor/` doit être à : `backend/vendor/`

### 3.3 Configuration des variables d'environnement

Sur l'hébergeur, éditez ou créez `backend/config/.env` :

```env
# Redis Configuration
REDIS_HOST=127.0.0.1          # Ou l'IP de votre serveur Redis
REDIS_PORT=6379
REDIS_PASSWORD=               # Laissez vide si pas de mot de passe
REDIS_DB=0
REDIS_ENABLED=true            # true pour activer, false pour désactiver

# Cache Debug (optionnel)
CACHE_DEBUG=false             # true pour voir les logs HIT/MISS
```

**⚠️ IMPORTANT :**
- Si votre hébergeur propose Redis, utilisez les informations qu'ils fournissent
- Si Redis n'est pas disponible, mettez `REDIS_ENABLED=false` → Le système utilisera automatiquement MemoryCache

### 3.4 Vérifier que l'autoloader est chargé

Vérifiez que `backend/public/index.php` charge l'autoloader Composer :

```php
// Ajoutez cette ligne au début de index.php (après les require_once)
if (file_exists(__DIR__ . '/../vendor/autoload.php')) {
    require_once __DIR__ . '/../vendor/autoload.php';
}
```

## 🔧 Étape 4 : Configuration Redis sur l'Hébergeur

### 4.1 Si votre hébergeur propose Redis

**Exemples d'hébergeurs avec Redis :**
- **Hostinger** : Redis disponible dans le panneau
- **OVH** : Redis disponible en option
- **DigitalOcean** : Redis disponible en managed database
- **AWS** : ElastiCache Redis
- **Heroku** : Redis addon

**Configuration typique :**
```env
REDIS_HOST=redis.votre-hebergeur.com
REDIS_PORT=6379
REDIS_PASSWORD=votre_mot_de_passe
REDIS_DB=0
REDIS_ENABLED=true
```

### 4.2 Si Redis n'est PAS disponible

**Pas de problème !** Le système bascule automatiquement sur MemoryCache :
```env
REDIS_ENABLED=false
```

Le cache fonctionnera quand même, mais sera moins performant en cas de très forte charge.

## ✅ Étape 5 : Vérification Post-Déploiement

### 5.1 Test de connexion Redis

Créez un fichier de test sur l'hébergeur : `backend/test-redis.php`

```php
<?php
require_once __DIR__ . '/vendor/autoload.php';
require_once __DIR__ . '/core/RedisCacheManager.php';

try {
    $manager = RedisCacheManager::getInstance();
    $result = $manager->set('test', 'OK', 10);
    
    if ($result) {
        $value = $manager->get('test');
        echo "✅ Redis fonctionne ! Valeur: $value\n";
    } else {
        echo "⚠️  Redis non disponible, fallback sur MemoryCache\n";
    }
} catch (Exception $e) {
    echo "❌ Erreur: " . $e->getMessage() . "\n";
}
```

Accédez à : `https://votre-domaine.com/backend/test-redis.php`

### 5.2 Test du cache dans l'application

1. Faites une requête API (ex: GET `/api/pets`)
2. Refaites la même requête immédiatement
3. La deuxième devrait être beaucoup plus rapide (< 10ms)

### 5.3 Vérifier les logs

Si `CACHE_DEBUG=true`, vérifiez les logs pour voir les HIT/MISS :
```bash
tail -f backend/logs/app.log | grep "Cache"
```

## 🐛 Dépannage

### Problème : "Class 'Predis\Client' not found"

**Solution :**
1. Vérifiez que `vendor/` est bien uploadé
2. Vérifiez que `vendor/autoload.php` est chargé dans `index.php`
3. Réinstallez : `composer install --no-dev`

### Problème : "Redis connection failed"

**Solution :**
1. Vérifiez les variables d'environnement Redis
2. Vérifiez que Redis est démarré sur l'hébergeur
3. Si Redis n'est pas disponible, mettez `REDIS_ENABLED=false`

### Problème : "Cache ne fonctionne pas"

**Solution :**
1. Vérifiez que `CACHE_ENABLED=true` dans la config
2. Vérifiez les permissions sur le dossier `cache/` (chmod 755)
3. Vérifiez les logs pour les erreurs

## 📋 Checklist de Déploiement

- [ ] `composer.json` et `composer.lock` uploadés
- [ ] Dossier `vendor/` complet uploadé OU `composer install` exécuté sur l'hébergeur
- [ ] Variables d'environnement Redis configurées dans `.env`
- [ ] `vendor/autoload.php` chargé dans `index.php`
- [ ] Test Redis réussi
- [ ] Test du cache dans l'application réussi
- [ ] Logs vérifiés (pas d'erreurs)

## 🎉 Résultat Attendu

Après le déploiement :
- ✅ Cache fonctionnel (Redis ou MemoryCache)
- ✅ Latence < 10ms pour les requêtes en cache
- ✅ TTL de 1-3 secondes pour quasi temps réel
- ✅ Invalidation automatique sur les écritures
- ✅ Fallback automatique si Redis indisponible

## 📞 Support

Si vous rencontrez des problèmes :
1. Vérifiez les logs : `backend/logs/app.log`
2. Testez Redis : `backend/test-redis.php`
3. Vérifiez la configuration : `backend/config/.env`

