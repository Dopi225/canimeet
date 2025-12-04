# 🚨 URGENCE PRODUCTION - ERREURS 500 GÉNÉRALISÉES

**Date:** 2025-12-03  
**Statut:** 🔴 **CRITIQUE - TOUS LES ENDPOINTS EN 500**

---

## ⚠️ SITUATION ACTUELLE

Tous les endpoints renvoient des erreurs 500 :
- ✗ `/api/healthz` - HTTP 500
- ✗ `/api/captcha/check` - HTTP 500
- ✗ `/api/captcha/challenge` - HTTP 500
- ✗ `/api/auth/login` - HTTP 500
- ✗ `/api/csrf/token` - HTTP 500

---

## 🔧 ACTIONS IMMÉDIATES (À EXÉCUTER SUR LE SERVEUR)

### Étape 1: Diagnostic Complet (5 min)

```bash
# Se connecter au serveur
ssh u403742144@fr-int-web1047

# Aller dans le dossier de l'application
cd ~/mattingmatch

# Exécuter le diagnostic
php scripts/diagnostic_production_remote.php
```

**Ce script vérifie:**
- ✅ Fichiers critiques
- ✅ Fichier .env
- ✅ Variables d'environnement
- ✅ Connexion DB
- ✅ Permissions
- ✅ Logs récents

### Étape 2: Correction Automatique (2 min)

```bash
# Exécuter les corrections automatiques
php scripts/fix_production_500.php
```

**Ce script:**
- ✅ Crée les dossiers manquants
- ✅ Corrige les permissions
- ✅ Nettoie le cache
- ✅ Vérifie la syntaxe PHP

### Étape 3: Analyser les Logs (5 min)

```bash
# Logs applicatifs
tail -100 backend/logs/$(date +%Y-%m-%d).log

# Logs PHP (si disponibles)
tail -100 /var/log/php-fpm/error.log
# ou
tail -100 /var/log/apache2/error.log
```

**Chercher:**
- Erreurs fatales (Fatal error)
- Exceptions non capturées
- Problèmes de connexion DB
- Variables d'environnement manquantes

### Étape 4: Vérifier les Causes Fréquentes

#### 4.1. Variables d'environnement manquantes

```bash
# Vérifier que .env existe
ls -la backend/config/.env
# ou
ls -la .env

# Vérifier le contenu (sans afficher les secrets)
grep -E "^[A-Z_]+=" backend/config/.env | cut -d= -f1
```

**Variables requises:**
- `DB_HOST`
- `DB_NAME`
- `DB_USER`
- `DB_PASS`
- `JWT_SECRET`

#### 4.2. Connexion DB

```bash
# Tester la connexion directement
php -r "
\$db = new PDO('mysql:host=' . getenv('DB_HOST') . ';dbname=' . getenv('DB_NAME'), getenv('DB_USER'), getenv('DB_PASS'));
echo 'OK';
"
```

#### 4.3. Permissions

```bash
# Vérifier les permissions
ls -la backend/logs/
ls -la backend/cache/
ls -la backend/public/uploads/

# Corriger si nécessaire
chmod 755 backend/logs backend/cache backend/public/uploads
chown -R u403742144:u403742144 backend/logs backend/cache backend/public/uploads
```

#### 4.4. Extensions PHP manquantes

```bash
# Vérifier les extensions
php -m | grep -E "pdo|mysql|json|mbstring|openssl"
```

---

## 🔍 CAUSES PROBABLES

### 1. Fichier .env manquant ou incomplet
**Symptôme:** Erreurs 500 généralisées  
**Solution:** Vérifier/créer `.env` avec toutes les variables

### 2. Connexion DB échouée
**Symptôme:** Erreurs 500 sur tous les endpoints  
**Solution:** Vérifier MySQL est démarré et credentials corrects

### 3. Permissions incorrectes
**Symptôme:** Erreurs 500 sur écriture (logs, cache)  
**Solution:** Corriger les permissions avec `fix_production_500.php`

### 4. Erreur fatale dans le code
**Symptôme:** Erreurs 500 immédiates  
**Solution:** Vérifier les logs pour identifier le fichier/ligne

### 5. Extension PHP manquante
**Symptôme:** Erreurs 500 au chargement  
**Solution:** Installer les extensions requises

---

## 🛠️ CORRECTIFS APPLIQUÉS

### 1. Amélioration de `index.php`
**Problème:** Le gestionnaire d'erreurs chargeait `config.php`, causant des boucles d'erreurs  
**Solution:** Détermination sécurisée de l'environnement sans charger config.php dans les gestionnaires d'erreurs

**Fichier modifié:** `backend/public/index.php`

### 2. Scripts de diagnostic
- `scripts/diagnostic_production_remote.php` - Diagnostic complet sur serveur
- `scripts/fix_production_500.php` - Corrections automatiques

---

## 📋 CHECKLIST DE RÉSOLUTION

- [ ] Exécuter `diagnostic_production_remote.php`
- [ ] Exécuter `fix_production_500.php`
- [ ] Analyser les logs
- [ ] Vérifier `.env` existe et contient toutes les variables
- [ ] Tester la connexion DB
- [ ] Vérifier les permissions
- [ ] Vérifier les extensions PHP
- [ ] Tester un endpoint: `curl https://mattingmatch.simacogroup.com/api/healthz`
- [ ] Si toujours 500, consulter les logs PHP/Apache
- [ ] Si nécessaire, activer la maintenance: `php scripts/toggle_maintenance.php on`

---

## 🚀 COMMANDES RAPIDES

```bash
# Diagnostic complet
php scripts/diagnostic_production_remote.php > diagnostic.txt 2>&1

# Corrections automatiques
php scripts/fix_production_500.php

# Voir les dernières erreurs
tail -50 backend/logs/$(date +%Y-%m-%d).log | grep -i error

# Tester un endpoint
curl -v https://mattingmatch.simacogroup.com/api/healthz

# Activer maintenance si nécessaire
php scripts/toggle_maintenance.php on
```

---

## 📞 ESCALADE

Si les erreurs persistent après avoir suivi toutes les étapes:

1. **Activer la maintenance** pour éviter l'impact utilisateurs
2. **Analyser les logs PHP/Apache** pour identifier l'erreur exacte
3. **Vérifier les modifications récentes** (git log, déploiements)
4. **Considérer un rollback** si un déploiement récent est suspect

---

## 📝 NOTES

- **Ne jamais exposer les stack traces en production**
- **Toujours faire un backup avant modifications**
- **Documenter toutes les actions prises**
- **Tester en staging avant production**

---

**Dernière mise à jour:** 2025-12-03  
**Statut:** En attente de diagnostic sur serveur

