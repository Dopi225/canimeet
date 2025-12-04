# 📝 Configuration des Variables d'Environnement

## 🎯 Vue d'ensemble

L'application utilise maintenant un fichier `.env` pour gérer les variables d'environnement de manière sécurisée.

---

## 🚀 Installation Rapide

### 1. Créer le fichier `.env`

Copiez le fichier `.env.example` en `.env` :

```bash
# Windows (PowerShell)
Copy-Item .env.example .env

# Linux/Mac
cp .env.example .env
```

### 2. Modifier les valeurs

Ouvrez `.env` et modifiez les valeurs selon votre environnement :

```env
APP_ENV=development  # ou 'production'

DB_HOST=localhost
DB_NAME=votre_base_de_donnees
DB_USER=votre_utilisateur
DB_PASS=votre_mot_de_passe

# ⚠️ IMPORTANT : Générer de nouvelles clés en production
JWT_SECRET=votre_jwt_secret_32_bytes
ENCRYPTION_KEY=votre_encryption_key_32_bytes
```

---

## 🔐 Génération des Clés Secrètes

### JWT Secret

```bash
# Générer une clé JWT (32 bytes en hex = 64 caractères)
openssl rand -hex 32
```

### Encryption Key

```bash
# Générer une clé de chiffrement (32 bytes en hex = 64 caractères)
openssl rand -hex 32
```

⚠️ **IMPORTANT** : La clé `ENCRYPTION_KEY` doit être **FIXE** et identique entre toutes les requêtes. Si vous changez cette clé, les messages existants ne pourront plus être déchiffrés.

---

## 📋 Variables Disponibles

### Environnement
- `APP_ENV` : `development` ou `production`

### Base de Données
- `DB_HOST` : Hôte de la base de données
- `DB_NAME` : Nom de la base de données
- `DB_USER` : Utilisateur de la base de données
- `DB_PASS` : Mot de passe de la base de données

### Sécurité
- `JWT_SECRET` : Clé secrète pour signer les tokens JWT (64 caractères hex)
- `ENCRYPTION_KEY` : Clé pour chiffrer les messages (64 caractères hex)

### CORS
- `CORS_ORIGINS` : Origines autorisées (séparées par des virgules)
  - Exemple : `https://mattingmatch.simacogroup.com,https://www.mattingmatch.simacogroup.com`

### Email
- `EMAIL_FROM` : Adresse email expéditrice
- `EMAIL_FROM_NAME` : Nom de l'expéditeur

### Frontend
- `FRONTEND_URL` : URL du frontend

---

## 🔒 Sécurité

### ⚠️ IMPORTANT

1. **Ne JAMAIS commiter le fichier `.env`** (déjà dans `.gitignore`)
2. **En production**, générer de nouvelles clés secrètes
3. **En production**, ne pas utiliser les valeurs par défaut
4. **En production**, toutes les variables doivent être définies (pas de fallback)

### Vérification

Le fichier `config.php` vérifie automatiquement :
- En **production** : Toutes les variables requises doivent être présentes
- En **development** : Les valeurs par défaut sont utilisées si absentes

---

## 📁 Emplacements du Fichier .env

Le loader cherche le fichier `.env` dans cet ordre :

1. `backend/config/.env`
2. `backend/.env`
3. `.env` (racine du projet)

Le premier fichier trouvé sera utilisé.

---

## 🛠️ Dépannage

### Le fichier .env n'est pas chargé

1. Vérifier que le fichier existe
2. Vérifier les permissions (lecture)
3. Vérifier le format (pas d'espaces autour du `=`)
4. Vérifier que `load_env.php` est bien inclus dans `config.php`

### Variables non prises en compte

1. Vérifier que la variable est bien dans `.env`
2. Vérifier qu'il n'y a pas d'espaces autour du `=`
3. Vérifier qu'il n'y a pas de guillemets inutiles
4. Redémarrer le serveur PHP (XAMPP)

### Erreur "Variable d'environnement requise manquante"

En production, toutes les variables doivent être définies. Vérifier que :
- `APP_ENV=production` est défini
- Toutes les variables requises sont présentes dans `.env`

---

## 📝 Exemple de Fichier .env Complet

```env
# Environnement
APP_ENV=development

# Base de données
DB_HOST=localhost
DB_NAME=canimeet_db
DB_USER=canimeet_user
DB_PASS=mon_mot_de_passe_securise

# Sécurité
JWT_SECRET=a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6q7r8s9t0u1v2w3x4y5z6a7b8c9d0e1f2
ENCRYPTION_KEY=1a2b3c4d5e6f7g8h9i0j1k2l3m4n5o6p7q8r9s0t1u2v3w4x5y6z7a8b9c0d1e2

# CORS
CORS_ORIGINS=https://mattingmatch.simacogroup.com

# Email
EMAIL_FROM=noreply@canimeet.com
EMAIL_FROM_NAME=CaniMeet

# Frontend
FRONTEND_URL=https://canimeet.com
```

---

## ✅ Validation

Après configuration, tester avec :

```bash
# Vérifier que le fichier est bien chargé
php -r "require 'backend/config/config.php'; var_dump(\$_ENV['DB_HOST']);"
```

---

**Version** : 1.0  
**Dernière mise à jour** : $(date)

