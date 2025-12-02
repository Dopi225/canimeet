# 🚀 Guide Rapide de Déploiement Hostinger

## Checklist de Déploiement

### ✅ Avant le Déploiement

- [ ] Frontend compilé : `npm run build` (crée le dossier `build/`)
- [ ] Base de données MySQL créée sur Hostinger
- [ ] Identifiants MySQL notés (host, dbname, username, password)

### 📤 Upload des Fichiers

1. **Frontend** : Copier le **contenu** de `build/` → `public_html/`
2. **Backend** : Copier le dossier `backend/` → `public_html/backend/`
3. **Uploads** : Créer `public_html/uploads/` avec sous-dossiers (profiles, pets, messages)
4. **.htaccess** : Copier `.htaccess` → `public_html/.htaccess`

### ⚙️ Configuration

1. **Config PHP** : Éditer `public_html/backend/config/config.php`
   - Base de données (host, dbname, username, password)
   - JWT_SECRET (générer un secret de 32+ caractères)
   - CORS (ajouter votre domaine)

2. **Permissions** :
   - `backend/public/uploads/` → 755
   - `backend/logs/` → 755
   - `uploads/` → 755

### 🗄️ Base de Données

**Option 1 - phpMyAdmin (Recommandé) :**
1. Ouvrir phpMyAdmin
2. Sélectionner votre base de données
3. Importer `database/migration.sql`

**Option 2 - Script PHP :**
1. Uploader `database/migrate.php` sur le serveur
2. Accéder via navigateur : `https://votre-domaine.com/database/migrate.php`
3. Supprimer le fichier après migration

### ✅ Vérification

1. **Backend** : `https://votre-domaine.com/backend/public/healthz.php`
   - Doit retourner `{"status":"ok"}`

2. **Frontend** : `https://votre-domaine.com/`
   - Doit charger l'application React

3. **API** : Tester l'inscription via Postman/curl
   ```
   POST https://votre-domaine.com/api/auth/register
   ```

## 🔧 Configuration Rapide

### backend/config/config.php

```php
<?php
return [
    'database' => [
        'host' => 'localhost', // ou 'mysql.hostinger.com'
        'dbname' => 'VOTRE_DB_NAME',
        'username' => 'VOTRE_USER',
        'password' => 'VOTRE_PASSWORD',
        'charset' => 'utf8mb4'
    ],
    'jwt' => [
        'secret' => 'GÉNÉREZ-UN-SECRET-32-CARACTÈRES-MINIMUM',
        'algorithm' => 'HS256',
        'expiration' => 86400
    ],
    'cors' => [
        'allowed_origins' => [
            'https://votre-domaine.com',
        ],
        // ...
    ],
];
```

## 🐛 Problèmes Courants

| Problème | Solution |
|----------|----------|
| 404 sur `/api/*` | Vérifier `.htaccess` à la racine |
| Erreur CORS | Ajouter le domaine dans `allowed_origins` |
| Images non uploadées | Vérifier permissions (755) sur `uploads/` |
| Erreur DB | Vérifier identifiants dans `config.php` |

## 📞 Support

Consultez `README.md` pour le guide complet et détaillé.

