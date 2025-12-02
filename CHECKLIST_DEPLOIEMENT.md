# ✅ Checklist de Déploiement Hostinger

## 📋 Avant le Déploiement

### Préparation Locale
- [ ] `npm install` exécuté
- [ ] `npm run build` exécuté (dossier `build/` créé)
- [ ] Vérifier que `build/index.html` existe
- [ ] Vérifier que `build/assets/` contient les fichiers JS/CSS

### Informations à Noter
- [ ] Nom de la base de données MySQL (ex: `u123456789_mattingmatch`)
- [ ] Nom d'utilisateur MySQL (ex: `u123456789_admin`)
- [ ] Mot de passe MySQL
- [ ] Hôte MySQL (généralement `localhost` ou `mysql.hostinger.com`)
- [ ] Votre domaine (ex: `https://votre-domaine.com`)

---

## 📤 Upload des Fichiers

### Frontend
- [ ] Copier le **contenu** de `build/` → `public_html/`
  - [ ] `index.html` à la racine
  - [ ] `assets/` avec tous les fichiers
  - [ ] `vite.svg` (si présent)

### Backend
- [ ] Créer `public_html/backend/`
- [ ] Copier tout le contenu de `backend/` → `public_html/backend/`
  - [ ] `config/`
  - [ ] `controllers/`
  - [ ] `core/`
  - [ ] `routes/`
  - [ ] `services/`
  - [ ] `public/` (avec `index.php`, `healthz.php`)
  - [ ] `logs/` (dossier vide)

### Dossiers Uploads
- [ ] Créer `public_html/uploads/`
- [ ] Créer `public_html/uploads/profiles/`
- [ ] Créer `public_html/uploads/pets/`
- [ ] Créer `public_html/uploads/messages/`
- [ ] Créer `public_html/backend/public/uploads/` (si nécessaire)

### Fichiers de Configuration
- [ ] Copier `.htaccess` → `public_html/.htaccess`
- [ ] Copier `backend/public/.htaccess` → `public_html/backend/public/.htaccess` (si créé)

---

## ⚙️ Configuration

### Permissions des Dossiers
- [ ] `backend/public/uploads/` → **755**
- [ ] `backend/logs/` → **755**
- [ ] `uploads/` → **755**
- [ ] `uploads/profiles/` → **755**
- [ ] `uploads/pets/` → **755**
- [ ] `uploads/messages/` → **755**

### Configuration PHP
- [ ] Éditer `public_html/backend/config/config.php`
  - [ ] Base de données : `host`, `dbname`, `username`, `password`
  - [ ] JWT_SECRET : Générer un secret de 32+ caractères
  - [ ] CORS : Ajouter votre domaine dans `allowed_origins`
- [ ] Permissions de `config.php` → **644** (lecture seule)

### Génération du Secret JWT
- [ ] Secret généré (32+ caractères)
- [ ] Secret copié dans `config.php`
- [ ] Secret sauvegardé de manière sécurisée (ne pas partager)

---

## 🗄️ Base de Données

### Création de la Base
- [ ] Base de données créée dans le panneau Hostinger
- [ ] Utilisateur MySQL créé avec tous les privilèges

### Migration
- [ ] **Option A** : Import via phpMyAdmin
  - [ ] phpMyAdmin ouvert
  - [ ] Base de données sélectionnée
  - [ ] `database/migration.sql` importé
  - [ ] Toutes les tables créées (vérifier dans l'onglet "Structure")

- [ ] **Option B** : Script PHP
  - [ ] `database/migrate.php` uploadé sur le serveur
  - [ ] Accès via navigateur : `https://votre-domaine.com/database/migrate.php`
  - [ ] Migration réussie
  - [ ] Fichier `migrate.php` **supprimé** (sécurité)

---

## ✅ Vérifications

### Backend
- [ ] Test de santé : `https://votre-domaine.com/backend/public/healthz.php`
  - [ ] Retourne `{"status":"ok"}`
- [ ] Test API : `https://votre-domaine.com/api/auth/register`
  - [ ] Endpoint accessible
  - [ ] Pas d'erreur 404

### Frontend
- [ ] Accès : `https://votre-domaine.com/`
  - [ ] Page charge sans erreur
  - [ ] Pas de page blanche
  - [ ] Console navigateur (F12) sans erreurs critiques

### Uploads
- [ ] Test d'upload d'image (via l'application)
  - [ ] Image uploadée avec succès
  - [ ] Image accessible via URL
  - [ ] Image affichée correctement

### Authentification
- [ ] Test d'inscription
  - [ ] Compte créé avec succès
  - [ ] Token JWT reçu
- [ ] Test de connexion
  - [ ] Connexion réussie
  - [ ] Token JWT valide

---

## 🔒 Sécurité

### Fichiers Sensibles
- [ ] `backend/config/config.php` avec permissions 644
- [ ] `backend/logs/` avec permissions 755
- [ ] `.htaccess` présent et configuré
- [ ] `uploads/.htaccess` présent (empêche exécution PHP)

### Configuration
- [ ] JWT_SECRET changé (pas le secret par défaut)
- [ ] Mot de passe base de données fort
- [ ] CORS configuré avec votre domaine uniquement
- [ ] HTTPS activé (certificat SSL)

### Nettoyage
- [ ] Fichiers temporaires supprimés
- [ ] `database/migrate.php` supprimé (si utilisé)
- [ ] Fichiers de développement supprimés (si présents)

---

## 📊 Tests Fonctionnels

### Fonctionnalités de Base
- [ ] Inscription utilisateur
- [ ] Connexion utilisateur
- [ ] Création d'un animal
- [ ] Upload d'image d'animal
- [ ] Modification d'un animal
- [ ] Suppression d'un animal

### Matching
- [ ] Affichage des animaux compatibles
- [ ] Like d'un animal
- [ ] Création d'un match (si like mutuel)

### Chat
- [ ] Liste des conversations
- [ ] Envoi de message texte
- [ ] Envoi de message image
- [ ] Réception de messages

### Fonctionnalités Avancées
- [ ] Périodes de chaleur (création/modification)
- [ ] Préférences de matching
- [ ] Signalement d'utilisateur/animal
- [ ] Blocage d'utilisateur
- [ ] Dashboard admin (si compte admin créé)

---

## 🎉 Déploiement Réussi !

- [ ] Toutes les fonctionnalités testées
- [ ] Aucune erreur critique
- [ ] Application accessible publiquement
- [ ] Backups configurés (via Hostinger)

---

## 📝 Notes Post-Déploiement

### À Surveiller
- [ ] Logs dans `backend/logs/` (vérifier régulièrement)
- [ ] Espace disque (uploads)
- [ ] Performance de l'API
- [ ] Erreurs utilisateurs

### Maintenance
- [ ] Backups automatiques configurés
- [ ] Mises à jour de sécurité planifiées
- [ ] Monitoring des erreurs

---

**Date de déploiement :** _______________

**Déployé par :** _______________

**Notes supplémentaires :**
_________________________________________________
_________________________________________________
_________________________________________________

