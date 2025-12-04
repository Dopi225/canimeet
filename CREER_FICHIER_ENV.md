# 🚀 Créer le fichier .env

## Étapes rapides

### 1. Créer le fichier `.env` à la racine du projet

Créez un fichier nommé `.env` à la racine du projet (même niveau que `package.json`).

### 2. Copier ce contenu dans `.env`

```env
# Configuration de l'environnement - CaniMeet
# ⚠️ NE PAS COMMITER CE FICHIER (déjà dans .gitignore)

# ============================================
# ENVIRONNEMENT
# ============================================
APP_ENV=development

# ============================================
# BASE DE DONNÉES
# ============================================
DB_HOST=localhost
DB_NAME=u403742144_mattingmatch
DB_USER=u403742144_dev
DB_PASS=@Maxence2025

# ============================================
# SÉCURITÉ
# ============================================
# ⚠️ En production, générer une nouvelle clé avec: openssl rand -hex 32
JWT_SECRET=DRLOPgUbbrungPdzNH5mgyQ172ltp0Tgx8OiKbq5bKg=

# ⚠️ En production, générer une nouvelle clé avec: openssl rand -hex 32
# ⚠️ IMPORTANT: Cette clé doit être FIXE et identique entre toutes les requêtes
ENCRYPTION_KEY=CHANGEZ_CETTE_CLE_EN_PRODUCTION_GENEREZ_AVEC_OPENSSL_RAND_HEX_32

# ============================================
# CORS
# ============================================
CORS_ORIGINS=https://mattingmatch.simacogroup.com

# ============================================
# EMAIL
# ============================================
EMAIL_FROM=noreply@canimeet.com
EMAIL_FROM_NAME=CaniMeet

# ============================================
# FRONTEND
# ============================================
FRONTEND_URL=https://canimeet.com
```

### 3. Modifier les valeurs selon votre environnement

Ajustez les valeurs (notamment la base de données) selon votre configuration.

### 4. Vérifier que ça fonctionne

Le fichier `config.php` chargera automatiquement le `.env` au démarrage.

---

## 📝 Notes

- Le fichier `.env` est déjà dans `.gitignore` (ne sera pas commité)
- Le loader cherche le `.env` dans cet ordre :
  1. `backend/config/.env`
  2. `backend/.env`
  3. `.env` (racine)
- En **production**, générer de nouvelles clés secrètes avec `openssl rand -hex 32`

---

**C'est tout !** L'application utilisera maintenant les variables du fichier `.env`.

