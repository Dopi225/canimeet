# 📚 Scripts SQL - CaniMeet

Ce dossier contient tous les scripts SQL nécessaires pour la gestion de la base de données CaniMeet.

## 📄 Scripts Principaux

### 1. `CANIMEET_DATABASE_FINAL.sql`
**Script de création complète de la base de données**

Ce script crée toutes les tables nécessaires avec :
- ✅ 34 tables complètes
- ✅ Toutes les contraintes de clés étrangères
- ✅ Tous les index de performance
- ✅ Encodage UTF8MB4 pour support des emojis
- ✅ Colonnes pour sécurité et RGPD

**Utilisation :**
1. Ouvrez phpMyAdmin
2. Sélectionnez votre base de données
3. Onglet "SQL"
4. Copiez-collez le contenu complet
5. Cliquez sur "Exécuter"

**Tables créées :**
- `users` (avec `ban_reason`)
- `pets`
- `matches`
- `conversations`
- `messages`
- `activity_conversations`
- `activity_messages`
- `likes`
- `pet_preferences`
- `pet_images`
- `pet_views`
- `heat_periods`
- `locations` (avec `address` et `address_validated`)
- `activities`
- `activity_participants`
- `notifications`
- `reports`
- `blocks`
- `feedbacks`
- `user_settings`
- `user_consents`
- `user_warnings`
- `moderation_violations`
- `audit_logs`
- `legal_logs`
- `device_sessions`
- `refresh_tokens`
- `jwt_blacklist`
- `behavior_logs`
- `ip_blocks`
- `captcha_challenges`
- `password_reset_tokens`
- `realtime_events`

### 2. `REINITIALISATION_COMPLETE.sql`
**Script de réinitialisation complète**

Ce script vide toutes les tables et réinitialise les auto-incréments :
- ✅ Désactive les clés étrangères temporairement
- ✅ Vide toutes les 34 tables avec `TRUNCATE TABLE` dans le bon ordre
- ✅ Réinitialise tous les auto-incréments à 1
- ✅ Réactive les clés étrangères
- ✅ Préserve la structure des tables (aucun `DROP TABLE`)

**⚠️ Attention :** Toutes les données seront supprimées définitivement !

**Utilisation :**
1. Ouvrez phpMyAdmin
2. Sélectionnez votre base de données
3. Onglet "SQL"
4. Copiez-collez le contenu complet
5. Cliquez sur "Exécuter"

## 🔧 Scripts Utilitaires

### 3. `create_admin_user.sql`
**Création d'un utilisateur administrateur**

Crée un compte admin avec :
- Email: `admin@canimeet.com`
- Mot de passe: `dev2025`
- Rôle: `admin`

**Utilisation :** Exécutez dans phpMyAdmin après la création de la base de données.

### 4. `verify_and_fix_admin.sql`
**Vérification et correction du compte admin**

Vérifie si le compte admin existe et corrige son rôle si nécessaire.

**Utilisation :** Exécutez dans phpMyAdmin pour vérifier/corriger le compte admin.

### 5. `indexes_audit_2025.sql`
**Optimisation des index**

Ajoute des index composites supplémentaires pour optimiser les performances des requêtes fréquentes.

**Utilisation :** Exécutez dans phpMyAdmin après la création de la base de données pour améliorer les performances.

### 6. `migrations/004_add_reports_columns.sql`
**Migration : Ajouter les colonnes manquantes à la table reports**

Ajoute les colonnes suivantes à la table `reports` si elles n'existent pas :
- `reported_message_id` (INT NULL)
- `reported_activity_id` (INT NULL)
- `reported_media_url` (VARCHAR(500) NULL)

**Utilisation :** Exécutez dans phpMyAdmin pour mettre à jour la structure de la table reports.

### 7. `migrate.php`
**Script PHP de migration automatique**

Script PHP pour exécuter automatiquement les migrations SQL.

**Utilisation :**
```bash
php database/migrate.php
```

## 📋 Ordre d'Exécution Recommandé

1. **Première installation :**
   - Exécutez `CANIMEET_DATABASE_FINAL.sql`
   - Exécutez `create_admin_user.sql`
   - (Optionnel) Exécutez `indexes_audit_2025.sql` pour optimiser

2. **Réinitialisation complète :**
   - Exécutez `REINITIALISATION_COMPLETE.sql`
   - Exécutez `create_admin_user.sql` pour recréer l'admin

3. **Vérification admin :**
   - Exécutez `verify_and_fix_admin.sql`

## ⚠️ Notes Importantes

- **Toujours faire une sauvegarde** avant d'exécuter `REINITIALISATION_COMPLETE.sql`
- Les scripts utilisent `CREATE TABLE IF NOT EXISTS` pour éviter les erreurs si les tables existent déjà
- Les scripts désactivent temporairement les clés étrangères pour éviter les erreurs d'ordre
- Tous les scripts sont compatibles avec MySQL 5.7+ et MariaDB 10.2+

## 🔒 Sécurité

- Ne partagez jamais les scripts contenant des mots de passe en clair
- Changez le mot de passe admin après la première connexion
- Utilisez des mots de passe forts pour la base de données

