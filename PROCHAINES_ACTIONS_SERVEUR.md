# 🔍 PROCHAINES ACTIONS SUR LE SERVEUR

**Situation:** Les erreurs 500 ne sont pas visibles dans les logs applicatifs  
**Cause probable:** Erreurs avant l'initialisation du Logger ou dans les logs système

---

## 📋 ACTIONS IMMÉDIATES

### 1. Analyser les erreurs 500 spécifiquement

```bash
php scripts/analyze_500_errors.php 3
```

Ce script va chercher les vraies erreurs 500 (pas les 404) dans les logs.

### 2. Tester avec logging détaillé

```bash
php scripts/test_with_logging.php
```

Ce script teste chaque étape du chargement et affiche les erreurs.

### 3. Vérifier les logs PHP/Apache directement

```bash
# Logs PHP-FPM
tail -100 /var/log/php-fpm/error.log | grep -iE "500|fatal|exception|error"

# Logs Apache
tail -100 /var/log/apache2/error.log | grep -iE "500|fatal|exception|error"
# ou
tail -100 /var/log/httpd/error_log | grep -iE "500|fatal|exception|error"

# Logs PHP système
tail -100 /var/log/php_errors.log | grep -iE "500|fatal|exception|error"
```

### 4. Tester un endpoint et surveiller en temps réel

```bash
# Terminal 1: Surveiller les logs
tail -f backend/logs/$(date +%Y-%m-%d).log &
tail -f /var/log/php-fpm/error.log &

# Terminal 2: Faire une requête
curl -v https://mattingmatch.simacogroup.com/api/healthz
```

---

## 🔍 CAUSES PROBABLES

### 1. Erreur avant l'initialisation du Logger
**Symptôme:** Pas d'erreurs dans les logs applicatifs  
**Solution:** Vérifier les logs PHP/Apache

### 2. Erreur dans le gestionnaire d'erreurs lui-même
**Symptôme:** Boucle d'erreurs  
**Solution:** Le correctif dans `index.php` devrait résoudre cela

### 3. Problème de configuration Apache/Nginx
**Symptôme:** Erreurs 500 sans stack trace  
**Solution:** Vérifier la configuration du serveur web

### 4. Problème de permissions sur les fichiers
**Symptôme:** Erreurs 500 sur tous les endpoints  
**Solution:** Vérifier les permissions avec `fix_production_500.php`

---

## 🛠️ DIAGNOSTIC AVANCÉ

### Option 1: Activer le mode debug temporairement

Modifier `backend/public/index.php` temporairement pour voir les erreurs:

```php
// En haut du fichier, avant les gestionnaires d'erreurs
error_reporting(E_ALL);
ini_set('display_errors', 1);
ini_set('log_errors', 1);
```

**⚠️ ATTENTION:** Retirer ces lignes après diagnostic !

### Option 2: Créer un endpoint de test minimal

Créer `backend/public/test_minimal.php`:

```php
<?php
error_reporting(E_ALL);
ini_set('display_errors', 1);

echo "Test 1: Chargement load_env...\n";
require_once __DIR__ . '/../config/load_env.php';
echo "OK\n";

echo "Test 2: Chargement config...\n";
$config = require __DIR__ . '/../config/config.php';
echo "OK\n";

echo "Test 3: Connexion DB...\n";
require_once __DIR__ . '/../core/Database.php';
$db = Database::getInstance();
$db->query("SELECT 1");
echo "OK\n";

echo "Tous les tests passés!\n";
```

Tester: `curl https://mattingmatch.simacogroup.com/backend/public/test_minimal.php`

---

## 📊 CHECKLIST DE DIAGNOSTIC

- [ ] Exécuter `analyze_500_errors.php`
- [ ] Exécuter `test_with_logging.php`
- [ ] Vérifier les logs PHP/Apache
- [ ] Tester un endpoint avec surveillance en temps réel
- [ ] Vérifier que le correctif `index.php` est déployé
- [ ] Tester l'endpoint minimal si créé
- [ ] Activer le mode debug temporairement si nécessaire

---

## 🎯 RÉSULTAT ATTENDU

Après ces actions, vous devriez avoir:
1. **L'erreur exacte** qui cause les 500
2. **Le fichier et la ligne** où l'erreur se produit
3. **La stack trace complète** (si disponible)
4. **La cause racine** (DB, env, permissions, etc.)

---

**Prochaine étape:** Exécuter `analyze_500_errors.php` et `test_with_logging.php` sur le serveur.

