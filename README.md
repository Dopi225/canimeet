# 🐾 MattingMatch - Guide de Déploiement Hostinger

Application de mise en relation pour propriétaires d'animaux - Saillies, promenades, rencontres sociales et chat.

## 📋 Architecture du Projet

```
MattingMatch/
├── build/              # Frontend React compilé (à copier à la racine sur Hostinger)
├── backend/            # Backend PHP + API REST (à copier dans /backend)
│   ├── config/
│   │   └── config.php  # Configuration (DB, JWT, CORS)
│   ├── controllers/    # Contrôleurs API
│   ├── core/           # Classes de base (Database, JWT, Router, etc.)
│   ├── routes/          # Définition des routes
│   ├── services/       # Services métier
│   └── public/          # Point d'entrée (index.php)
│       └── uploads/     # Images uploadées
├── database/
│   ├── migration.sql    # Script SQL complet (toutes les tables)
│   └── migrate.php      # Script PHP de migration automatique
├── uploads/             # Dossier uploads (à la racine, pour accès direct)
├── .htaccess           # Configuration Apache (routing SPA + API)
└── README.md            # Ce fichier
```

## 🚀 Déploiement sur Hostinger - Guide Complet

### Prérequis

- Compte Hostinger avec accès FTP/SFTP ou File Manager
- Base de données MySQL créée via le panneau Hostinger
- Accès à phpMyAdmin (fourni par Hostinger)
- Node.js installé localement (pour compiler le frontend)

---

## 📦 ÉTAPE 1 : Préparation Locale

### 1.1 Compiler le Frontend

```bash
# Installer les dépendances (si pas déjà fait)
npm install

# Compiler le frontend React
npm run build
```

Le dossier `build/` sera créé avec tous les fichiers statiques compilés.

### 1.2 Vérifier la Structure

Assurez-vous que vous avez :
- ✅ `build/` avec `index.html` et `assets/`
- ✅ `backend/` avec tous les fichiers PHP
- ✅ `database/migration.sql`
- ✅ `uploads/` (vide, prêt pour les uploads)

---

## 📤 ÉTAPE 2 : Upload sur Hostinger

### 2.1 Connexion au Serveur

**Option A - File Manager (Recommandé pour débutants)**
1. Connectez-vous à votre panneau Hostinger
2. Allez dans **File Manager**
3. Naviguez vers `public_html/` (ou votre domaine racine)

**Option B - FTP/SFTP**
- Utilisez FileZilla ou un autre client FTP
- Connectez-vous avec vos identifiants Hostinger
- Naviguez vers `public_html/`

### 2.2 Copier les Fichiers

#### A. Frontend (dossier `build/`)

**Copiez TOUT le contenu de `build/` directement à la racine de `public_html/`**

```
public_html/
├── index.html          ← Depuis build/index.html
├── assets/             ← Depuis build/assets/
│   ├── index-xxx.js
│   └── index-xxx.css
└── vite.svg            ← Depuis build/vite.svg (si présent)
```

**⚠️ IMPORTANT :** Copiez le **contenu** de `build/`, pas le dossier `build/` lui-même !

#### B. Backend (dossier `backend/`)

**Créez le dossier `backend/` dans `public_html/` et copiez tout son contenu**

```
public_html/
└── backend/
    ├── config/
    │   └── config.php
    ├── controllers/
    ├── core/
    ├── routes/
    ├── services/
    ├── public/
    │   ├── index.php
    │   ├── healthz.php
    │   └── uploads/     ← Créer ce dossier avec permissions 755
    └── logs/            ← Créer ce dossier avec permissions 755
```

#### C. Dossier Uploads

**Créez le dossier `uploads/` à la racine de `public_html/`**

```
public_html/
└── uploads/
    ├── profiles/       ← Créer avec permissions 755
    ├── pets/           ← Créer avec permissions 755
    └── messages/       ← Créer avec permissions 755
```

#### D. Fichier `.htaccess`

**Copiez le fichier `.htaccess` à la racine de `public_html/`**

---

## ⚙️ ÉTAPE 3 : Configuration

### 3.1 Configuration de la Base de Données

1. **Récupérez vos identifiants MySQL depuis Hostinger :**
   - Allez dans **Bases de données MySQL**
   - Notez :
     - **Nom de la base de données** (ex: `u123456789_mattingmatch`)
     - **Nom d'utilisateur** (ex: `u123456789_admin`)
     - **Mot de passe**
     - **Hôte** (généralement `localhost` ou `mysql.hostinger.com`)

2. **Configurez `backend/config/config.php` :**

   Éditez le fichier `public_html/backend/config/config.php` :

```php
<?php
return [
    'database' => [
        'host' => 'localhost', // ou 'mysql.hostinger.com' selon Hostinger
        'dbname' => 'u123456789_mattingmatch', // Votre nom de base
        'username' => 'u123456789_admin', // Votre utilisateur MySQL
        'password' => 'VOTRE_MOT_DE_PASSE', // Votre mot de passe
        'charset' => 'utf8mb4'
    ],
    'jwt' => [
        'secret' => 'GÉNÉREZ-UN-SECRET-ALÉATOIRE-MINIMUM-32-CARACTÈRES-ICI', // ⚠️ CHANGEZ CECI !
        'algorithm' => 'HS256',
        'expiration' => 86400
    ],
    'cors' => [
        'allowed_origins' => [
            'https://votre-domaine.com', // Remplacez par votre domaine
        ],
        'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
        'allowed_headers' => ['Content-Type', 'Authorization', 'X-Requested-With']
    ],
    // ... reste de la config
];
```

**🔐 Générer un secret JWT sécurisé :**

```bash
# Sur Linux/Mac
openssl rand -base64 32

# Sur Windows (PowerShell)
[Convert]::ToBase64String((1..32 | ForEach-Object { Get-Random -Minimum 0 -Maximum 256 }))
```

### 3.2 Permissions des Dossiers

**Via File Manager Hostinger :**
1. Clic droit sur le dossier → **Change Permissions**
2. Définissez :
   - `backend/public/uploads/` → **755**
   - `backend/logs/` → **755**
   - `uploads/` → **755**
   - `uploads/profiles/` → **755**
   - `uploads/pets/` → **755**
   - `uploads/messages/` → **755**

**Via FTP (chmod) :**
```bash
chmod 755 backend/public/uploads
chmod 755 backend/logs
chmod 755 uploads
chmod 755 uploads/profiles
chmod 755 uploads/pets
chmod 755 uploads/messages
```

---

## 🗄️ ÉTAPE 4 : Création de la Base de Données

### Option A : Via phpMyAdmin (Recommandé)

1. **Accédez à phpMyAdmin** depuis le panneau Hostinger
2. **Sélectionnez votre base de données** (celle configurée dans `config.php`)
3. **Onglet "Importer"**
4. **Choisissez le fichier** `database/migration.sql`
5. **Cliquez sur "Exécuter"**

### Option B : Via Script PHP

1. **Téléchargez `database/migrate.php`** sur votre serveur
2. **Placez-le dans** `public_html/database/migrate.php`
3. **Accédez via navigateur** : `https://votre-domaine.com/database/migrate.php`
4. **Supprimez le fichier** après migration (sécurité)

### Option C : Via Ligne de Commande (SSH)

Si vous avez accès SSH :

```bash
cd public_html
mysql -u VOTRE_USER -p VOTRE_DB < database/migration.sql
```

---

## ✅ ÉTAPE 5 : Vérification

### 5.1 Vérifier le Backend

**Test de santé :**
```
https://votre-domaine.com/backend/public/healthz.php
```

**Résultat attendu :**
```json
{"status":"ok","timestamp":"2025-11-25T21:00:00+00:00"}
```

### 5.2 Vérifier l'API

**Test d'endpoint :**
```
https://votre-domaine.com/api/auth/register
```

**Méthode :** POST  
**Body (JSON) :**
```json
{
  "email": "test@example.com",
  "password": "Test123!",
  "first_name": "Test",
  "last_name": "User"
}
```

**Résultat attendu :** Code 201 avec token JWT

### 5.3 Vérifier le Frontend

**Accédez à :**
```
https://votre-domaine.com/
```

Vous devriez voir l'application React se charger.

---

## 🔧 Configuration Avancée

### CORS pour Production

Dans `backend/config/config.php`, ajoutez votre domaine :

```php
'cors' => [
    'allowed_origins' => [
        'https://votre-domaine.com',
        'https://www.votre-domaine.com', // Si vous utilisez www
    ],
    // ...
],
```

### Uploads - Chemin Absolu

Si les uploads ne fonctionnent pas, vérifiez le chemin dans `backend/config/config.php` :

```php
'upload' => [
    'path' => __DIR__ . '/../public/uploads/', // Chemin relatif (recommandé)
    // OU
    'path' => '/home/u123456789/public_html/backend/public/uploads/', // Chemin absolu si nécessaire
],
```

### Logs

Les logs sont dans `backend/logs/`. Vérifiez les permissions (755).

---

## 📝 Endpoints API Principaux

### Authentification
- `POST /api/auth/register` - Inscription
- `POST /api/auth/login` - Connexion
- `GET /api/auth/me` - Profil utilisateur actuel

### Utilisateurs
- `GET /api/users/profile` - Profil utilisateur
- `PUT /api/users/profile` - Mettre à jour le profil
- `POST /api/users/profile-picture` - Upload photo de profil

### Animaux (Pets)
- `GET /api/pets` - Liste des animaux
- `GET /api/pets/:id` - Détails d'un animal
- `POST /api/pets` - Créer un animal
- `PUT /api/pets/:id` - Mettre à jour un animal
- `DELETE /api/pets/:id` - Supprimer un animal
- `POST /api/pets/:id/images` - Upload image
- `PUT /api/pets/:id/preferences` - Préférences de matching
- `PUT /api/pets/:id/heat-period` - Période de chaleur

### Matching
- `GET /api/matches/potential` - Animaux compatibles
- `GET /api/matches` - Liste des matches
- `GET /api/matches/:id` - Détails d'un match

### Likes
- `POST /api/likes` - Liker un animal
- `GET /api/likes` - Liste des likes

### Chat
- `GET /api/conversations` - Liste des conversations
- `GET /api/conversations/:id/messages` - Messages d'une conversation
- `POST /api/conversations/:id/messages` - Envoyer un message

### Signalements & Blocage
- `POST /api/reports` - Signaler un utilisateur/animal
- `POST /api/blocks` - Bloquer un utilisateur
- `GET /api/blocks` - Liste des utilisateurs bloqués
- `DELETE /api/blocks/:userId` - Débloquer un utilisateur

### Admin
- `GET /api/admin/reports` - Liste des signalements (admin)
- `POST /api/admin/reports/:id/action` - Traiter un signalement (admin)

---

## 🐛 Dépannage

### Erreur 404 sur les Routes API

**Problème :** Les routes `/api/*` retournent 404

**Solution :**
1. Vérifiez que `.htaccess` est bien à la racine de `public_html/`
2. Vérifiez que `mod_rewrite` est activé sur Hostinger (généralement oui)
3. Testez : `https://votre-domaine.com/backend/public/healthz.php` (doit fonctionner)

### Erreur CORS

**Problème :** Erreur CORS dans la console du navigateur

**Solution :**
1. Vérifiez `backend/config/config.php` → `allowed_origins`
2. Ajoutez votre domaine exact (avec ou sans www)
3. Videz le cache du navigateur

### Images Non Uploadées

**Problème :** Les images ne s'uploadent pas

**Solution :**
1. Vérifiez les permissions : `backend/public/uploads/` → 755
2. Vérifiez que le dossier existe
3. Vérifiez les logs : `backend/logs/YYYY-MM-DD.log`

### Erreur de Connexion à la Base de Données

**Problème :** "Database connection failed"

**Solution :**
1. Vérifiez `backend/config/config.php` → identifiants MySQL
2. Vérifiez que la base de données existe dans Hostinger
3. Testez la connexion via phpMyAdmin

### Frontend Ne Charge Pas

**Problème :** Page blanche ou erreur 404

**Solution :**
1. Vérifiez que `index.html` est bien à la racine de `public_html/`
2. Vérifiez que `assets/` contient les fichiers JS/CSS
3. Vérifiez la console du navigateur (F12) pour les erreurs
4. Vérifiez que `.htaccess` est présent et correct

### JWT Secret Non Sécurisé

**Problème :** Avertissement de sécurité

**Solution :**
1. Changez `JWT_SECRET` dans `backend/config/config.php`
2. Utilisez un secret d'au moins 32 caractères
3. Ne partagez jamais ce secret

---

## 🔒 Sécurité

### Checklist de Sécurité

- [ ] `JWT_SECRET` changé et sécurisé (32+ caractères)
- [ ] `backend/config/config.php` avec permissions 644 (lecture seule)
- [ ] Dossier `uploads/` avec `.htaccess` (empêche exécution PHP)
- [ ] `.htaccess` présent et configuré
- [ ] Base de données avec mot de passe fort
- [ ] HTTPS activé (certificat SSL)
- [ ] Logs activés et surveillés
- [ ] Permissions des dossiers correctes (755 pour dossiers, 644 pour fichiers)

### Fichiers à NE JAMAIS Partager

- `backend/config/config.php` (contient les mots de passe)
- `backend/logs/*.log` (contient des informations sensibles)
- `.env` (si vous en utilisez un)

---

## 📚 Structure de la Base de Données

### Tables Principales

- `users` - Utilisateurs
- `pets` - Animaux (avec `is_pedigree`)
- `matches` - Matches entre animaux
- `conversations` - Conversations de chat
- `messages` - Messages dans les conversations
- `likes` - Likes entre animaux
- `pet_preferences` - Préférences de matching
- `pet_images` - Images des animaux
- `heat_periods` - Périodes de chaleur
- `locations` - Localisations des utilisateurs
- `reports` - Signalements
- `blocks` - Blocages d'utilisateurs
- `audit_logs` - Logs d'audit (admin)

---

## 🎯 Fonctionnalités

### ✅ Implémentées

- ✅ Authentification JWT
- ✅ CRUD animaux (création, modification, suppression)
- ✅ Upload d'images multiples avec compression
- ✅ Matching algorithmique (score de compatibilité)
- ✅ Chat en temps réel (polling)
- ✅ Périodes de chaleur (suivi et prédiction)
- ✅ Préférences de matching (taille, âge, race, genre)
- ✅ Signalement d'utilisateurs/animaux
- ✅ Blocage d'utilisateurs
- ✅ Dashboard admin pour modération
- ✅ Logs d'audit
- ✅ Support pedigree (`is_pedigree`)

---

## 📞 Support

Pour toute question ou problème :

1. **Vérifiez les logs** : `backend/logs/YYYY-MM-DD.log`
2. **Testez l'API** : `https://votre-domaine.com/backend/public/healthz.php`
3. **Vérifiez la console navigateur** (F12) pour les erreurs frontend
4. **Consultez la documentation Hostinger** pour les problèmes serveur

---

## 🎉 Déploiement Réussi !

Votre application MattingMatch est maintenant déployée sur Hostinger !

**Prochaines étapes :**
1. Créez un compte administrateur via l'API
2. Testez toutes les fonctionnalités
3. Configurez les backups automatiques (via Hostinger)
4. Surveillez les logs régulièrement

**Bon déploiement ! 🚀**
#   c a n i m e e t  
 