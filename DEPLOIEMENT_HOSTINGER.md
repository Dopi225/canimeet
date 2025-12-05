# 🚀 Déploiement sur Hostinger - Guide Complet

## 📋 Étape 1 : Créer un compte Redis sur Hostinger

### 1.1 Accéder au panneau Hostinger

1. Connectez-vous à votre compte Hostinger
2. Allez dans **hPanel** (panneau de contrôle)
3. Cherchez la section **Redis** ou **Databases**

### 1.2 Créer une instance Redis

1. Cliquez sur **"Create Redis Database"** ou **"Add Redis"**
2. Choisissez un nom pour votre base Redis (ex: `mattingmatch_redis`)
3. Notez les informations suivantes :
   - **Host** : (ex: `redis-xxxxx.hosting.com` ou `127.0.0.1`)
   - **Port** : (généralement `6379`)
   - **Password** : (mot de passe généré ou celui que vous avez choisi)
   - **Database** : (généralement `0`)

### 1.3 Informations importantes Hostinger

Sur Hostinger, Redis peut être :
- **Redis Cloud** : Service géré par Hostinger (recommandé)
- **Redis local** : Sur le même serveur (plus rapide mais moins flexible)

**Note** : Si vous ne trouvez pas Redis dans le panneau, contactez le support Hostinger pour l'activer.

## 📝 Étape 2 : Configurer le fichier .env

### 2.1 Sur votre machine locale

Éditez `backend/config/.env` avec les informations Redis de Hostinger :

```env
# Redis Configuration Hostinger
REDIS_HOST=redis-xxxxx.hosting.com        # Ou l'IP fournie par Hostinger
REDIS_PORT=6379
REDIS_PASSWORD=votre_mot_de_passe_redis   # Le mot de passe fourni par Hostinger
REDIS_DB=0
REDIS_ENABLED=true

# Cache Debug (optionnel)
CACHE_DEBUG=false
```

### 2.2 Important

⚠️ **NE JAMAIS uploader le fichier `.env` sur l'hébergeur via FTP !**

Le `.env` contient des secrets. Vous devrez le créer directement sur l'hébergeur.

## 📤 Étape 3 : Upload FTP sur Hostinger

### 3.1 Fichiers à uploader

**✅ À UPLOADER :**

```
backend/
├── vendor/                    ✅ TOUT le dossier (contient Predis)
├── composer.json              ✅
├── composer.lock              ✅
├── config/
│   └── config.php             ✅ (avec config Redis)
├── core/
│   ├── RedisCacheManager.php  ✅
│   ├── CacheService.php       ✅
│   ├── CacheKeyBuilder.php    ✅
│   └── ... (tous les autres)  ✅
├── controllers/              ✅ (tous les controllers)
├── public/
│   └── index.php             ✅ (avec autoloader)
└── routes/                    ✅
```

**❌ À NE PAS UPLOADER :**
- `.env` (sera créé directement sur l'hébergeur)
- `cache/` (sera recréé automatiquement)
- `logs/` (sera recréé automatiquement)

### 3.2 Processus d'upload FTP

1. **Connectez-vous via FTP** à Hostinger :
   - Utilisez FileZilla ou votre client FTP préféré
   - Hôte : `ftp.votre-domaine.com` ou l'IP fournie
   - Utilisateur : Votre nom d'utilisateur FTP
   - Mot de passe : Votre mot de passe FTP
   - Port : `21` (ou `22` pour SFTP)

2. **Naviguez vers le dossier backend** :
   - Chemin typique : `/public_html/backend/` ou `/domains/votre-domaine.com/public_html/backend/`

3. **Uploadez les fichiers** :
   - Uploadez d'abord le dossier `vendor/` complet (peut prendre du temps)
   - Puis tous les autres fichiers modifiés

### 3.3 Vérification après upload

Vérifiez que ces fichiers existent sur l'hébergeur :
- ✅ `backend/vendor/autoload.php` existe
- ✅ `backend/vendor/predis/predis/` existe
- ✅ `backend/config/config.php` existe
- ✅ `backend/public/index.php` existe

## 🔧 Étape 4 : Créer le fichier .env sur Hostinger

### 4.1 Via le gestionnaire de fichiers Hostinger

1. Allez dans **hPanel** → **File Manager**
2. Naviguez vers `backend/config/`
3. Créez un nouveau fichier `.env`
4. Ajoutez le contenu suivant :

```env
# Redis Configuration Hostinger
REDIS_HOST=redis-xxxxx.hosting.com
REDIS_PORT=6379
REDIS_PASSWORD=votre_mot_de_passe_redis
REDIS_DB=0
REDIS_ENABLED=true

# Cache Debug (optionnel)
CACHE_DEBUG=false

# Autres variables d'environnement existantes
DB_HOST=localhost
DB_NAME=votre_db
DB_USER=votre_user
DB_PASS=votre_password
JWT_SECRET=votre_secret
# ... etc (copiez toutes vos variables existantes)
```

### 4.2 Important

⚠️ **Assurez-vous de copier TOUTES vos variables d'environnement existantes** dans le nouveau `.env` sur l'hébergeur, pas seulement Redis !

## ✅ Étape 5 : Vérification

### 5.1 Test Redis

Créez un fichier de test sur l'hébergeur :

1. Via File Manager, créez `backend/test-redis.php`
2. Copiez le contenu depuis votre machine locale
3. Accédez à : `https://votre-domaine.com/backend/test-redis.php`

Vous devriez voir :
```
✅ Predis fonctionne !
✅ RedisCacheManager fonctionne !
```

### 5.2 Test de l'application

1. Testez une requête API : `GET /api/pets`
2. Refaites la même requête immédiatement
3. La deuxième devrait être beaucoup plus rapide (< 10ms)

### 5.3 Vérifier les logs

Si `CACHE_DEBUG=true`, vérifiez les logs :
- Via File Manager : `backend/logs/app.log`
- Cherchez les lignes avec "Cache HIT" ou "Cache MISS"

## 🐛 Dépannage Hostinger

### Problème : "Class 'Predis\Client' not found"

**Solution :**
1. Vérifiez que `vendor/` est bien uploadé
2. Vérifiez les permissions : `chmod 755 vendor/`
3. Vérifiez que `vendor/autoload.php` existe

### Problème : "Redis connection failed"

**Solutions :**
1. Vérifiez les informations Redis dans le panneau Hostinger
2. Vérifiez que `REDIS_HOST` est correct (pas `127.0.0.1` si c'est un service cloud)
3. Vérifiez que `REDIS_PASSWORD` est correct
4. Si Redis n'est pas disponible, mettez `REDIS_ENABLED=false` → Le système utilisera MemoryCache

### Problème : "Permission denied" sur vendor/

**Solution :**
Via File Manager Hostinger :
1. Clic droit sur `vendor/` → **Change Permissions**
2. Mettez `755` pour les dossiers
3. Mettez `644` pour les fichiers

### Problème : Redis n'apparaît pas dans hPanel

**Solution :**
1. Contactez le support Hostinger
2. Demandez l'activation de Redis pour votre compte
3. En attendant, mettez `REDIS_ENABLED=false` → Le système fonctionnera avec MemoryCache

## 📋 Checklist de Déploiement Hostinger

- [ ] Compte Redis créé sur Hostinger
- [ ] Informations Redis notées (host, port, password)
- [ ] Dossier `vendor/` uploadé via FTP
- [ ] Fichiers modifiés uploadés via FTP
- [ ] Fichier `.env` créé sur l'hébergeur avec toutes les variables
- [ ] Test Redis réussi (`test-redis.php`)
- [ ] Test de l'application réussi
- [ ] Logs vérifiés (pas d'erreurs)

## 🎯 Configuration Redis Hostinger Typique

```env
# Si Redis est sur le même serveur (local)
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASSWORD=votre_mot_de_passe
REDIS_DB=0

# OU si Redis est un service cloud Hostinger
REDIS_HOST=redis-xxxxx.hosting.com
REDIS_PORT=6379
REDIS_PASSWORD=votre_mot_de_passe
REDIS_DB=0
```

## 💡 Astuce Hostinger

Si vous avez des problèmes avec Redis :
1. **Option 1** : Utilisez MemoryCache (mettez `REDIS_ENABLED=false`)
2. **Option 2** : Contactez le support Hostinger pour activer Redis
3. **Option 3** : Utilisez un service Redis externe (Redis Cloud, Upstash, etc.)

## 🎉 Résultat Attendu

Après le déploiement sur Hostinger :
- ✅ Cache fonctionnel (Redis ou MemoryCache)
- ✅ Latence < 10ms pour les requêtes en cache
- ✅ TTL de 1-3 secondes pour quasi temps réel
- ✅ Invalidation automatique sur les écritures
- ✅ Application instantanée !

## 📞 Support

Si vous rencontrez des problèmes :
1. Vérifiez les logs : `backend/logs/app.log`
2. Testez Redis : `backend/test-redis.php`
3. Contactez le support Hostinger si Redis n'est pas disponible

