# 🛡️ Documentation de Sécurité - PetsMatch

## Vue d'ensemble

Ce document décrit toutes les mesures de sécurité implémentées dans PetsMatch pour protéger l'application contre les attaques, le spam, les bots et garantir la protection des données utilisateur.

---

## 🔐 1. Sécurisation API Backend

### JWT Renforcé

- **Expiration courte** : Tokens JWT expirent après 1 heure (au lieu de 24h)
- **Refresh tokens** : Système de refresh tokens avec rotation automatique
- **Blacklist** : Tokens révoqués stockés dans `jwt_blacklist` jusqu'à expiration
- **JTI unique** : Chaque token a un identifiant unique (JTI) pour la rotation

**Fichiers** :
- `backend/core/JWT.php` - Gestion JWT avec blacklist
- `backend/core/RefreshTokenService.php` - Service de refresh tokens
- `backend/controllers/AuthController.php` - Endpoints login/refresh

### Anti-Injection SQL

- **Prepared statements** : Toutes les requêtes utilisent PDO avec prepared statements
- **Détection automatique** : `SecurityService::detectSqlInjection()` détecte les tentatives
- **Validation stricte** : `Validator::sanitizeInput()` bloque les entrées suspectes

**Fichiers** :
- `backend/core/Database.php` - Utilise PDO avec `ATTR_EMULATE_PREPARES => false`
- `backend/core/SecurityService.php` - Détection SQL injection
- `backend/core/Validator.php` - Sanitization avec détection

### Anti-XSS

- **Backend** : `SecurityService::sanitizeOutput()` échappe toutes les sorties
- **Frontend** : React échappe automatiquement les valeurs
- **Détection** : `SecurityService::detectXss()` détecte les tentatives XSS
- **Validation** : Toutes les entrées utilisateur sont validées et nettoyées

**Fichiers** :
- `backend/core/SecurityService.php` - Détection et sanitization XSS
- `backend/core/Response.php` - Sanitization automatique des réponses
- `backend/core/Validator.php` - Validation des entrées

### Anti-CSRF

- **Tokens CSRF** : Génération et vérification de tokens CSRF pour toutes les requêtes modifiantes
- **Expiration** : Tokens expirent après 2 heures
- **Middleware** : `Middleware::csrf()` vérifie automatiquement les tokens

**Fichiers** :
- `backend/core/SecurityService.php` - Gestion tokens CSRF
- `backend/core/Middleware.php` - Middleware CSRF
- `backend/controllers/CsrfController.php` - Endpoint génération token
- `src/lib/csrf.js` - Client-side CSRF

### Vérification des Permissions

- **Middleware auth** : `Middleware::auth()` vérifie l'authentification
- **Middleware admin** : `Middleware::admin()` vérifie les droits admin
- **PermissionChecker** : Service dédié pour vérifier les permissions spécifiques

**Fichiers** :
- `backend/core/Middleware.php` - Middlewares d'authentification
- `backend/core/PermissionChecker.php` - Vérification des permissions

### Filtrage des Fichiers Uploadés

- **Validation MIME** : Vérification du type MIME réel
- **Signatures de fichier** : Vérification des magic bytes pour éviter les faux types
- **Scan malveillant** : Détection de contenu suspect (PHP, JavaScript)
- **Strip EXIF** : Suppression automatique des métadonnées EXIF (GPS, etc.)
- **Compression** : Redimensionnement et compression automatiques

**Fichiers** :
- `backend/core/FileUpload.php` - Validation, scan, strip EXIF

### Obfuscation des Endpoints Sensibles

- **Proxy interne** : `backend/public/proxy.php` pour masquer les endpoints sensibles
- **Obfuscation logs** : `SecurityService::obfuscateEndpoint()` masque les IDs dans les logs
- **Frontend** : Masquage des requêtes sensibles dans la console

**Fichiers** :
- `backend/public/proxy.php` - Proxy pour endpoints sensibles
- `backend/core/SecurityService.php` - Obfuscation
- `backend/core/Logger.php` - Logs obfusqués
- `src/lib/axios.js` - Masquage console frontend

### Audit de Logs Interne

- **Anonymisation IP** : IPs anonymisées (dernier octet masqué)
- **Pas de données personnelles** : Emails, mots de passe, etc. exclus des logs
- **Sanitization contexte** : `Logger::sanitizeContext()` nettoie les données sensibles
- **Obfuscation endpoints** : Endpoints sensibles masqués dans les logs

**Fichiers** :
- `backend/core/Logger.php` - Logging sécurisé avec anonymisation

---

## 🤖 2. Anti-Bot / Anti-Spam

### Captcha Invisible

- **Système de scoring** : Détection automatique des comportements suspects
- **Challenges** : Génération de challenges uniques avec expiration
- **Backend + Frontend** : Intégration complète côté serveur et client

**Fichiers** :
- `backend/core/CaptchaService.php` - Service captcha
- `backend/controllers/CaptchaController.php` - Endpoints captcha
- `src/lib/captcha.js` - Client-side captcha

### Rate Limiting Strict

**Limites générales** :
- Authentifiés : 1000 requêtes/heure, burst 50/min
- Non authentifiés : 100 requêtes/heure, burst 10/min

**Limites spécifiques par route** :
- `/auth/login` : 5 tentatives / 15 min
- `/auth/register` : 3 inscriptions / heure
- `/messages` : 100 messages / heure
- `/likes` : 200 likes / heure
- `/matches` : 50 matches / heure
- `/activities` : 20 activités / heure

**Fichiers** :
- `backend/core/Middleware.php` - Rate limiting avec limites par route
- `backend/config/config.php` - Configuration des limites

### Détection Automatique

- **Brute force** : Détection des tentatives de connexion répétées
- **Flood** : Détection des requêtes en rafale
- **Spam** : Détection des messages/activités répétitives
- **Comportements anormaux** : Score de confiance par utilisateur

**Fichiers** :
- `backend/core/BehaviorDetectionService.php` - Détection comportements

### Auto-Ban Temporaire

- **Blocage IP** : Blocage automatique des IPs suspectes
- **Durée variable** : Blocages temporaires selon la gravité
- **Table ip_blocks** : Stockage des blocages avec expiration

**Fichiers** :
- `backend/core/BehaviorDetectionService.php` - Gestion des blocages

---

## 🔍 3. Protection des Requêtes

### Masquage Console Web

- **Routes sensibles** : Toutes les requêtes vers `/auth`, `/messages`, `/reports`, etc. sont masquées
- **Obfuscation** : IDs remplacés par `[ID]` dans les logs
- **Production** : Masquage complet en production

**Fichiers** :
- `src/lib/axios.js` - Masquage des requêtes sensibles

### Proxy Interne

- **Endpoints sensibles** : `/auth`, `/match`, `/messages`, `/reports`, `/activities`, `/admin`
- **Routage** : Toutes les requêtes sensibles passent par `/api/proxy`
- **CSRF** : Vérification CSRF automatique dans le proxy

**Fichiers** :
- `backend/public/proxy.php` - Proxy interne

### Retrait Stack Traces Production

- **Masquage erreurs** : Stack traces masquées en production
- **Logs serveur** : Erreurs complètes loggées côté serveur uniquement
- **Messages génériques** : Messages d'erreur génériques pour les clients

**Fichiers** :
- `backend/core/Response.php` - Gestion erreurs avec masquage production

---

## 🎯 4. Détection de Comportements Douteux

### Score de Confiance

- **Calcul automatique** : Score 0-100 basé sur plusieurs facteurs
- **Facteurs positifs** : Ancienneté compte, compte vérifié, interactions réussies
- **Facteurs négatifs** : Échecs connexion, signalements reçus, actions suspectes
- **Mise à jour** : Score mis à jour automatiquement

**Fichiers** :
- `backend/core/BehaviorDetectionService.php` - Calcul score de confiance

### Alertes Automatiques

- **Score bas** : Alertes si score < 30
- **Comportements suspects** : Logging automatique des actions suspectes
- **Notifications** : Système d'alertes pour les administrateurs

**Fichiers** :
- `backend/core/BehaviorDetectionService.php` - Système d'alertes

### Surveillance IP

- **IP répétées** : Détection des IPs avec trop de comptes
- **Blocage proxys/Tor** : Détection des IPs suspectes (prêt pour intégration API)
- **Table behavior_logs** : Historique des actions par IP

**Fichiers** :
- `backend/core/BehaviorDetectionService.php` - Surveillance IP

---

## 🖼️ 5. Sécurité des Uploads Images

### Vérifications

- **Taille max** : 5MB maximum
- **Type MIME réel** : Vérification avec `mime_content_type()`
- **Signatures** : Vérification des magic bytes (JPEG, PNG, GIF, WebP)
- **Scan malveillant** : Détection de code PHP/JavaScript dans les images

**Fichiers** :
- `backend/core/FileUpload.php` - Validation complète

### Compression + Strip Metadata

- **Redimensionnement** : Max 1920x1080 avec conservation ratio
- **Compression** : JPEG qualité 85%, PNG niveau 6
- **Strip EXIF** : Suppression automatique des métadonnées EXIF (GPS, etc.)

**Fichiers** :
- `backend/core/FileUpload.php` - Compression et strip EXIF

---

## 🔒 6. Protection des Données

### Chiffrement

- **Messages** : Messages chiffrés avec AES-256-GCM avant stockage
- **Localisation** : Coordonnées GPS chiffrées
- **Clé de chiffrement** : Stockée dans la configuration (variable d'environnement recommandée)

**Fichiers** :
- `backend/core/SecurityService.php` - Chiffrement/déchiffrement
- `backend/controllers/ChatController.php` - Chiffrement messages
- `backend/controllers/LocationController.php` - Chiffrement localisation

### Pas de Données Personnelles dans les Logs

- **Anonymisation IP** : Dernier octet masqué
- **Exclusion champs sensibles** : Email, password, phone, address exclus
- **Sanitization** : `Logger::sanitizeContext()` nettoie automatiquement

**Fichiers** :
- `backend/core/Logger.php` - Logging sécurisé

---

## 📊 Tables de Base de Données

Toutes les tables de sécurité sont créées par le script :
`database/add_security_tables.sql`

**Tables créées** :
- `refresh_tokens` - Refresh tokens avec expiration
- `jwt_blacklist` - Tokens JWT révoqués
- `behavior_logs` - Logs de comportement utilisateur
- `ip_blocks` - Blocages IP temporaires
- `captcha_challenges` - Challenges captcha
- `users.trust_score` - Score de confiance utilisateur

---

## 🧹 Maintenance

### Script de Nettoyage

Le script `backend/public/cron_security_cleanup.php` nettoie automatiquement :
- JWT blacklist expirés
- Refresh tokens expirés
- Challenges captcha expirés
- Blocages IP expirés
- Logs de comportement > 90 jours

**Recommandation** : Exécuter quotidiennement via cron

```bash
# Exemple cron job (tous les jours à 2h du matin)
0 2 * * * php /path/to/backend/public/cron_security_cleanup.php
```

---

## ✅ Checklist de Déploiement

- [ ] Exécuter `database/add_security_tables.sql`
- [ ] Configurer `ENCRYPTION_KEY` dans les variables d'environnement
- [ ] Configurer `JWT_SECRET` dans les variables d'environnement
- [ ] Configurer `APP_ENV=production` dans les variables d'environnement
- [ ] Configurer le cron job pour le nettoyage quotidien
- [ ] Vérifier que les permissions des fichiers sont correctes (755 pour les dossiers, 644 pour les fichiers)
- [ ] Tester le rate limiting
- [ ] Tester le captcha
- [ ] Tester le chiffrement des messages
- [ ] Vérifier que les logs ne contiennent pas de données personnelles

---

## 🔗 Fichiers Clés

### Backend
- `backend/core/SecurityService.php` - Service de sécurité centralisé
- `backend/core/BehaviorDetectionService.php` - Détection comportements
- `backend/core/CaptchaService.php` - Service captcha
- `backend/core/RefreshTokenService.php` - Refresh tokens
- `backend/core/Middleware.php` - Middlewares de sécurité
- `backend/core/FileUpload.php` - Uploads sécurisés
- `backend/core/Logger.php` - Logging sécurisé
- `backend/core/Response.php` - Réponses sécurisées
- `backend/public/proxy.php` - Proxy interne

### Frontend
- `src/lib/axios.js` - Client API avec masquage
- `src/lib/captcha.js` - Client captcha
- `src/lib/csrf.js` - Client CSRF

### Base de Données
- `database/add_security_tables.sql` - Tables de sécurité

---

## 📝 Notes Importantes

1. **Variables d'environnement** : Ne jamais commiter les clés de chiffrement et secrets JWT
2. **HTTPS obligatoire** : Toutes ces mesures nécessitent HTTPS en production
3. **Mise à jour régulière** : Maintenir les dépendances à jour
4. **Monitoring** : Surveiller les logs pour détecter les attaques
5. **Tests** : Tester régulièrement les mesures de sécurité

---

**Dernière mise à jour** : 2025-01-27
**Version** : 1.0

