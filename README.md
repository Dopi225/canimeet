# 🐾 CaniMeet

Application de mise en relation pour propriétaires d'animaux - Saillies, promenades, rencontres sociales et chat.

## 📚 Documentation Principale

**⚡ Quick Start** : `QUICK_START.md` (déploiement en 5 min)  
**⚡ Setup Environnements** : `QUICK_SETUP_ENVIRONNEMENTS.md` (config en 3 étapes)  
**🚀 Guide déploiement complet** : `GUIDE_DEPLOIEMENT_HOSTINGER_FTP.md`  
**🔐 Guide .env production** : `GUIDE_ENV_PRODUCTION.md`  
**🔄 Guide environnements multiples** : `GUIDE_ENVIRONNEMENTS_MULTIPLES.md`  
**✅ Vérification environnements** : `GUIDE_VERIFICATION_ENVIRONNEMENTS.md`  
**💻 Guide CI/CD développement** : `GUIDE_CI_CD_DEVELOPPEMENT.md`  
**📘 Documentation complète** : `DOCUMENTATION_SYNTHESE_COMPLETE.md`  
**✅ Checklist** : `CHECKLIST_PRODUCTION.md`  
**📑 Index** : `INDEX_DOCUMENTATION.md`  
**📄 Guide rapide** : `README_RAPIDE.md`  
**📊 Résumé final** : `RESUME_FINAL.md`

## 🎨 Identité Visuelle

- **Nom** : CaniMeet
- **Ton** : Ludique, fun, simpliste, générationnel
- **Style** : Joyeux, arrondi, friendly, micro-interactions légères

### Palette de Couleurs
- **Primaire** : Jaune solaire `#FFD700`
- **Secondaire** : Orange vif `#FF6B35`
- **Accent** : Vert pomme `#32CD32`
- **Background** : Bleu pastel clair `#E0F7FA`
- **Texte** : Gris très foncé `#212121`
- **Succès** : `#7CFC00`
- **Erreur** : `#FF3B30`

### Typographie
- **Titres & CTA** : Baloo 2
- **Corps de texte** : Nunito

## 📋 Architecture du Projet

```
CaniMeet/
├── build/              # Frontend React compilé (à copier à la racine sur Hostinger)
├── backend/            # Backend PHP + API REST
│   ├── config/
│   │   └── config.php  # Configuration (DB, JWT, CORS)
│   ├── controllers/    # Contrôleurs API
│   ├── core/           # Classes de base (Database, JWT, Router, etc.)
│   ├── routes/          # Définition des routes
│   ├── services/       # Services métier
│   └── public/          # Point d'entrée (index.php)
│       └── uploads/     # Images uploadées
├── database/
│   ├── CANIMEET_DATABASE_COMPLETE_2025.sql  # Script SQL complet et à jour (50+ tables)
│   ├── REINITIALISATION_COMPLETE.sql  # Script SQL de réinitialisation (vide toutes les tables)
│   └── migrations/  # Migrations individuelles (historique)
├── docs/            # Documentation complète
│   ├── API_DOCUMENTATION.md
│   ├── DEPLOYMENT_GUIDE.md
│   ├── GUIDE_CI_CD_COMPLET.md
│   ├── PRODUCTION_SETUP.md
│   └── RGPD_COMPLIANCE.md
├── scripts/         # Scripts utilitaires
│   ├── backup-database.php
│   ├── backup-automated.sh
│   └── cleanup-unused-files.ps1
├── public/
│   ├── manifest.json   # Manifest PWA
│   └── sw.js           # Service Worker
├── src/                # Code source React
├── uploads/            # Dossier uploads (à la racine, pour accès direct)
├── .htaccess           # Configuration Apache (routing SPA + API)
└── README.md            # Ce fichier
```

## 🚀 Déploiement sur Hostinger

### Prérequis

- Compte Hostinger avec accès FTP/SFTP ou File Manager
- Base de données MySQL créée via le panneau Hostinger
- Accès à phpMyAdmin (fourni par Hostinger)
- Node.js installé localement (pour compiler le frontend)

### Étape 1 : Compilation du Frontend

```bash
# Installer les dépendances
npm install

# Compiler le frontend React
npm run build
```

Le dossier `build/` sera créé avec tous les fichiers statiques compilés.

### Étape 2 : Upload sur Hostinger

#### A. Frontend (dossier `build/`)

**Copiez TOUT le contenu de `build/` directement à la racine de `public_html/`**

```
public_html/
├── index.html          ← Depuis build/index.html
├── assets/             ← Depuis build/assets/
└── vite.svg            ← Depuis build/vite.svg (si présent)
```

#### B. Backend (dossier `backend/`)

**Créez le dossier `backend/` dans `public_html/` et copiez tout son contenu**

```
public_html/
└── backend/
    ├── config/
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

#### D. Fichiers PWA

**Copiez les fichiers PWA à la racine de `public_html/`**

```
public_html/
├── manifest.json       ← Depuis public/manifest.json
└── sw.js               ← Depuis public/sw.js
```

#### E. Fichier `.htaccess`

**Copiez le fichier `.htaccess` à la racine de `public_html/`**

### Étape 3 : Configuration

#### 3.1 Base de Données

1. **Récupérez vos identifiants MySQL depuis Hostinger**
2. **Configurez `backend/config/config.php` :**

```php
<?php
return [
    'database' => [
        'host' => 'localhost', // ou 'mysql.hostinger.com' selon Hostinger
        'dbname' => 'u123456789_canimeet', // Votre nom de base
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
    'email' => [
        'smtp_host' => 'smtp.hostinger.com',
        'smtp_port' => 587,
        'smtp_username' => 'noreply@votre-domaine.com',
        'smtp_password' => 'VOTRE_MOT_DE_PASSE_EMAIL',
        'sender_email' => 'noreply@votre-domaine.com',
        'sender_name' => 'CaniMeet'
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

#### 3.2 Permissions des Dossiers

**Via File Manager Hostinger :**
- `backend/public/uploads/` → **755**
- `backend/logs/` → **755**
- `uploads/` → **755**
- `uploads/profiles/` → **755**
- `uploads/pets/` → **755**
- `uploads/messages/` → **755**

### Étape 4 : Création de la Base de Données

1. **Accédez à phpMyAdmin** depuis le panneau Hostinger
2. **Sélectionnez votre base de données**
3. **Onglet "SQL"**
4. **Ouvrez le fichier** `database/CANIMEET_DATABASE_COMPLETE_2025.sql`
5. **Copiez-collez TOUT le contenu** dans la zone SQL
6. **Cliquez sur "Exécuter"**

Le script créera automatiquement toutes les **50+ tables** nécessaires avec l'encodage UTF8MB4, incluant :
- Tables utilisateurs et authentification
- Tables animaux et matching
- Tables activités et balades
- Tables sécurité et modération
- Tables production-ready (support, feature flags, alerts, observability)

#### Réinitialisation de la Base de Données

Si vous devez vider toutes les tables et réinitialiser les auto-incréments (sans modifier la structure) :

1. **Accédez à phpMyAdmin**
2. **Sélectionnez votre base de données**
3. **Onglet "SQL"**
4. **Ouvrez le fichier** `database/REINITIALISATION_COMPLETE.sql`
5. **Copiez-collez TOUT le contenu** dans la zone SQL
6. **Cliquez sur "Exécuter"**

⚠️ **Attention** : Ce script vide toutes les données de toutes les tables. La structure des tables est préservée, mais toutes les données seront supprimées.

### Étape 5 : Vérification

#### Test de santé du Backend

```
https://votre-domaine.com/backend/public/healthz.php
```

**Résultat attendu :**
```json
{"status":"ok","timestamp":"2025-11-27T21:00:00+00:00"}
```

#### Test du Frontend

**Accédez à :**
```
https://votre-domaine.com/
```

Vous devriez voir l'application CaniMeet se charger.

## 🎯 Fonctionnalités

### ✅ Implémentées

- ✅ **Authentification JWT** avec gestion des suspensions/bannissements
- ✅ **Mot de passe oublié** : Flow complet (email, token, reset)
- ✅ **CRUD animaux** : Création, modification, suppression
- ✅ **Upload d'images multiples** avec compression
- ✅ **Matching avancé** : Filtres par ville et distance, cache intelligent
- ✅ **Chat en temps réel** : Polling adaptatif, lightbox pour images
- ✅ **Périodes de chaleur** : Suivi et prédiction
- ✅ **Préférences de matching** : Taille, âge, race, genre
- ✅ **Notifications** : Suppression, codes couleur, animations
- ✅ **Activités** : Création, participation, conversations automatiques
- ✅ **Localisation** : Leaflet avec configuration optimisée
- ✅ **Feedback utilisateur** : Système de bug report et suggestions
- ✅ **Signalement & Blocage** : Modération complète
- ✅ **Dashboard admin** : Gestion des signalements et modération
- ✅ **PWA** : Service Worker, Manifest, mode offline
- ✅ **RGPD** : Consentements, logs légaux, rétention des données
- ✅ **Sécurité** : Rate limiting, CSRF, XSS/SQL Injection prevention

## 📚 Structure de la Base de Données

### Tables Principales

**Tables Utilisateurs & Authentification :**
- `users` - Utilisateurs (avec suspensions, bannissements)
- `user_settings` - Paramètres utilisateurs
- `user_consents` - Consentements RGPD
- `user_warnings` - Avertissements utilisateurs
- `device_sessions` - Sessions d'appareils (single device login)
- `refresh_tokens` - Tokens de rafraîchissement
- `password_reset_tokens` - Tokens de réinitialisation
- `jwt_blacklist` - Liste noire des tokens JWT

**Tables Animaux :**
- `pets` - Animaux (avec `is_pedigree`, `is_matching_active`)
- `pet_images` - Images des animaux
- `pet_preferences` - Préférences de matching
- `pet_views` - Vues de profils d'animaux
- `heat_periods` - Périodes de chaleur

**Tables Matching & Interactions :**
- `matches` - Matches entre animaux
- `likes` - Likes entre animaux
- `conversations` - Conversations de chat
- `messages` - Messages dans les conversations (UTF8MB4)
- `notifications` - Notifications utilisateurs

**Tables Activités :**
- `activities` - Activités (promenades, saillies, rencontres)
- `activity_participants` - Participants aux activités
- `activity_conversations` - Conversations d'activités
- `activity_messages` - Messages d'activités (UTF8MB4)

**Tables Sécurité & Modération :**
- `reports` - Signalements
- `blocks` - Blocages d'utilisateurs
- `moderation_violations` - Violations de modération
- `audit_logs` - Logs d'audit (admin)
- `behavior_logs` - Logs de comportement
- `ip_blocks` - Blocages d'adresses IP
- `captcha_challenges` - Défis CAPTCHA

**Tables Autres :**
- `locations` - Localisations des utilisateurs
- `feedbacks` - Feedback et bug reports
- `legal_logs` - Logs légaux
- `realtime_events` - Événements en temps réel (SSE)

**📄 Fichiers SQL :**
- `database/CANIMEET_DATABASE_COMPLETE_2025.sql` - Création complète de toutes les tables (50+ tables, version 2025)
- `database/REINITIALISATION_COMPLETE.sql` - Réinitialisation (vide toutes les tables et réinitialise les auto-incréments)

**📚 Documentation :**
- `docs/API_DOCUMENTATION.md` - Documentation complète de l'API
- `docs/DEPLOYMENT_GUIDE.md` - Guide de déploiement détaillé
- `docs/GUIDE_CI_CD_COMPLET.md` - Guide CI/CD complet avec explications
- `docs/PRODUCTION_SETUP.md` - Configuration production
- `docs/RGPD_COMPLIANCE.md` - Conformité RGPD

## 📝 Endpoints API Principaux

### Authentification
- `POST /api/auth/register` - Inscription
- `POST /api/auth/login` - Connexion
- `POST /api/auth/forgot-password` - Demande de réinitialisation
- `POST /api/auth/reset-password` - Réinitialisation avec token
- `GET /api/auth/me` - Profil utilisateur actuel

### Utilisateurs
- `GET /api/users/profile` - Profil utilisateur
- `PUT /api/users/profile` - Mettre à jour le profil
- `POST /api/users/profile-picture` - Upload photo de profil
- `PUT /api/users/password` - Modifier le mot de passe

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
- `GET /api/matches/potential?city=&max_distance=` - Animaux compatibles (avec filtres)
- `GET /api/matches` - Liste des matches
- `GET /api/matches/:id` - Détails d'un match

### Likes
- `POST /api/likes` - Liker un animal
- `GET /api/likes` - Liste des likes

### Chat
- `GET /api/conversations` - Liste des conversations
- `GET /api/conversations/:id/messages` - Messages d'une conversation
- `POST /api/conversations/:id/messages` - Envoyer un message

### Activités
- `GET /api/activities` - Liste des activités
- `GET /api/activities/:id` - Détails d'une activité
- `POST /api/activities` - Créer une activité
- `POST /api/activities/:id/join` - Rejoindre une activité
- `DELETE /api/activities/:id/leave` - Quitter une activité

### Notifications
- `GET /api/notifications` - Liste des notifications
- `PUT /api/notifications/:id/read` - Marquer comme lue
- `DELETE /api/notifications/:id` - Supprimer une notification

### Localisation
- `GET /api/location` - Localisation actuelle
- `PUT /api/location` - Mettre à jour la localisation

### Feedback
- `POST /api/feedback` - Envoyer un feedback/bug report

### Signalements & Blocage
- `POST /api/reports` - Signaler un utilisateur/animal
- `POST /api/blocks` - Bloquer un utilisateur
- `GET /api/blocks` - Liste des utilisateurs bloqués
- `DELETE /api/blocks/:userId` - Débloquer un utilisateur

### Admin
- `GET /api/admin/reports` - Liste des signalements (admin)
- `POST /api/admin/reports/:id/action` - Traiter un signalement (admin)
- `GET /api/admin/feedback` - Liste des feedbacks (admin)

## 🐛 Dépannage

### Erreur 404 sur les Routes API

**Solution :**
1. Vérifiez que `.htaccess` est bien à la racine de `public_html/`
2. Vérifiez que `mod_rewrite` est activé sur Hostinger
3. Testez : `https://votre-domaine.com/backend/public/healthz.php`

### Erreur CORS

**Solution :**
1. Vérifiez `backend/config/config.php` → `allowed_origins`
2. Ajoutez votre domaine exact (avec ou sans www)
3. Videz le cache du navigateur

### Images Non Uploadées

**Solution :**
1. Vérifiez les permissions : `backend/public/uploads/` → 755
2. Vérifiez que le dossier existe
3. Vérifiez les logs : `backend/logs/YYYY-MM-DD.log`

### Erreur de Connexion à la Base de Données

**Solution :**
1. Vérifiez `backend/config/config.php` → identifiants MySQL
2. Vérifiez que la base de données existe dans Hostinger
3. Testez la connexion via phpMyAdmin

### Réinitialisation de la Base de Données

**Pour vider toutes les tables et réinitialiser les auto-incréments :**
1. Utilisez le script `database/REINITIALISATION_COMPLETE.sql` dans phpMyAdmin
2. Le script préserve la structure des tables (pas de DROP TABLE)
3. Toutes les données seront supprimées
4. Les auto-incréments seront réinitialisés à 1

### Frontend Ne Charge Pas

**Solution :**
1. Vérifiez que `index.html` est bien à la racine de `public_html/`
2. Vérifiez que `assets/` contient les fichiers JS/CSS
3. Vérifiez la console du navigateur (F12) pour les erreurs
4. Vérifiez que `.htaccess` est présent et correct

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

## 📞 Support

Pour toute question ou problème :

1. **Vérifiez les logs** : `backend/logs/YYYY-MM-DD.log`
2. **Testez l'API** : `https://votre-domaine.com/backend/public/healthz.php`
3. **Vérifiez la console navigateur** (F12) pour les erreurs frontend
4. **Consultez la documentation Hostinger** pour les problèmes serveur

## 🗄️ Maintenance de la Base de Données

### Scripts SQL Disponibles

- **`CANIMEET_DATABASE_COMPLETE_2025.sql`** : Création complète de toutes les tables (50+ tables) avec leurs contraintes, index et encodage UTF8MB4. Version 2025 incluant toutes les tables production-ready.
- **`REINITIALISATION_COMPLETE.sql`** : Réinitialisation complète (vide toutes les tables et réinitialise les auto-incréments)

### Structure de la Base de Données

**50+ tables organisées en catégories :**

- **Utilisateurs & Authentification** (8 tables) : users, user_settings, user_consents, device_sessions, refresh_tokens, password_reset_tokens, jwt_blacklist, user_warnings
- **Animaux** (5 tables) : pets, pet_images, pet_preferences, pet_views, heat_periods
- **Matching & Interactions** (5 tables) : matches, likes, conversations, messages, notifications
- **Activités & Balades** (7 tables) : activities, activity_participants, activity_conversations, activity_messages, walk_statuses, walk_history, walk_views, walk_streaks, walk_badges
- **Sécurité & Modération** (7 tables) : reports, blocks, moderation_violations, audit_logs, behavior_logs, ip_blocks, captcha_challenges
- **Autres** (8 tables) : locations, feedbacks, legal_logs, realtime_events, push_subscriptions, subscriptions, subscription_limits, boosts, invoices, event_outbox, schema_migrations
- **Production-Ready** (5 tables) : support_tickets, faq, feature_flags, system_alerts, observability_events

### Réinitialisation Complète

Le script `REINITIALISATION_COMPLETE.sql` :
- ✅ Désactive les clés étrangères temporairement
- ✅ Vide toutes les 33 tables avec `TRUNCATE TABLE` dans le bon ordre
- ✅ Réinitialise tous les auto-incréments à 1
- ✅ Réactive les clés étrangères
- ✅ Préserve la structure des tables (aucun `DROP TABLE`)

**Utilisation :**
1. Ouvrez phpMyAdmin
2. Sélectionnez votre base de données
3. Onglet "SQL"
4. Copiez-collez le contenu de `database/REINITIALISATION_COMPLETE.sql`
5. Cliquez sur "Exécuter"

⚠️ **Attention** : Toutes les données seront supprimées définitivement !

## 🔄 CI/CD

L'application utilise GitHub Actions pour l'intégration et le déploiement continus.

**Pipeline CI/CD :**
1. **Lint** : Vérification de la qualité du code
2. **Tests unitaires** : Tests automatisés avec Vitest
3. **Tests E2E** : Tests end-to-end avec Playwright
4. **Build** : Compilation du frontend
5. **Déploiement** : Déploiement automatique sur `main` (production)

**Documentation complète** : Voir `docs/GUIDE_CI_CD_COMPLET.md` pour tous les détails.

## 📊 Production-Ready Features

✅ **Monitoring** : Sentry, health checks, observability
✅ **Alerting** : Slack, Email, système d'alertes
✅ **Tests** : Unitaires, E2E, régression
✅ **CI/CD** : Pipeline automatisé GitHub Actions
✅ **Backup** : Scripts automatisés de sauvegarde
✅ **Feature Flags** : Déploiement progressif
✅ **Analytics** : Métriques business (conversion, rétention)
✅ **Support** : Système de tickets et FAQ
✅ **RGPD** : Conformité complète (export, suppression)

## 🎉 Déploiement Réussi !

Votre application CaniMeet est maintenant prête pour la production !

**Prochaines étapes :**
1. Créez un compte administrateur via l'API
2. Testez toutes les fonctionnalités
3. Configurez les backups automatiques (cron jobs)
4. Configurez les alertes (Slack, Email)
5. Surveillez les métriques (Sentry, logs)
6. Activez le CI/CD pour les déploiements automatiques

**Bon déploiement ! 🚀**
