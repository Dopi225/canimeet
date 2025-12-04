# 🚨 ACTIONS IMMÉDIATES SUR LE SERVEUR

**Date:** 2025-12-03  
**Statut:** Corrections automatiques appliquées ✓

---

## ✅ CORRECTIONS DÉJÀ APPLIQUÉES

- ✓ Permissions `.env` corrigées
- ✓ Cache nettoyé
- ✓ Fichiers critiques vérifiés
- ✓ Extensions PHP OK
- ✓ Dossiers OK

---

## 🔍 ÉTAPE SUIVANTE : DIAGNOSTIC COMPLET

Exécuter sur le serveur :

```bash
php scripts/diagnostic_production_remote.php
```

Ce script va :
- ✅ Vérifier tous les fichiers critiques
- ✅ Vérifier le fichier .env et les variables
- ✅ Tester la connexion DB
- ✅ Vérifier les permissions
- ✅ Analyser les logs récents
- ✅ Générer un rapport détaillé

---

## 📋 APRÈS LE DIAGNOSTIC

### Si le diagnostic montre des erreurs :

1. **Variables d'environnement manquantes**
   ```bash
   # Vérifier .env
   cat .env | grep -E "DB_|JWT_"
   ```

2. **Connexion DB échouée**
   ```bash
   # Tester manuellement
   php -r "
   require 'backend/config/load_env.php';
   \$db = new PDO('mysql:host=' . \$_ENV['DB_HOST'] . ';dbname=' . \$_ENV['DB_NAME'], \$_ENV['DB_USER'], \$_ENV['DB_PASS']);
   echo 'OK';
   "
   ```

3. **Erreurs dans les logs**
   ```bash
   # Voir les dernières erreurs
   tail -50 backend/logs/$(date +%Y-%m-%d).log | grep -iE "error|exception|fatal"
   ```

### Si tout semble OK mais erreurs 500 persistent :

1. **Vérifier les logs PHP/Apache**
   ```bash
   # Logs PHP-FPM (si disponible)
   tail -50 /var/log/php-fpm/error.log
   
   # Logs Apache (si disponible)
   tail -50 /var/log/apache2/error.log
   # ou
   tail -50 /var/log/httpd/error_log
   ```

2. **Tester un endpoint directement**
   ```bash
   curl -v https://mattingmatch.simacogroup.com/api/healthz
   ```

3. **Vérifier que le correctif index.php est déployé**
   ```bash
   # Vérifier que le fichier contient la nouvelle version
   grep -A 5 "Déterminer l'environnement" backend/public/index.php
   ```

---

## 🛠️ SI LE PROBLÈME PERSISTE

### Option 1: Activer la maintenance
```bash
php scripts/toggle_maintenance.php on
```

### Option 2: Vérifier les modifications récentes
```bash
# Si git est disponible
git log --oneline -10
git diff HEAD~1 backend/public/index.php
```

### Option 3: Rollback si déploiement récent
```bash
# Lister les backups
ls -la backups/prod_*

# Restaurer si nécessaire
./scripts/rollback_production.sh <timestamp>
```

---

## 📊 RÉSUMÉ DES OUTILS DISPONIBLES

| Script | Usage |
|--------|-------|
| `diagnostic_production_remote.php` | Diagnostic complet |
| `fix_production_500.php` | Corrections automatiques |
| `test_endpoints_critiques.php` | Test des endpoints |
| `toggle_maintenance.php` | Activer/désactiver maintenance |
| `rollback_production.sh` | Restaurer un backup |

---

## 🎯 PROCHAINE ACTION

**EXÉCUTER MAINTENANT :**
```bash
php scripts/diagnostic_production_remote.php
```

**PUIS PARTAGER LE RÉSULTAT** pour identifier la cause exacte des erreurs 500.

---

**Note:** Le correctif dans `index.php` a été appliqué pour éviter les boucles d'erreurs. Si les erreurs 500 persistent, elles viennent probablement d'une autre cause (DB, variables env, etc.) que le diagnostic identifiera.

