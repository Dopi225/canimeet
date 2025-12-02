# 🔍 Diagnostic des Erreurs 500

## Problème

Les endpoints suivants retournent des erreurs 500 :
- `/api/captcha/check?action=auth`
- `/api/captcha/challenge`
- `/api/auth/login`

## Corrections Appliquées

### 1. Gestion d'Erreurs Globale

Ajout dans `backend/public/index.php` :
- `register_shutdown_function()` pour capturer les erreurs fatales PHP
- `set_exception_handler()` pour capturer les exceptions non capturées
- Meilleure gestion des erreurs en production vs développement

### 2. Try-Catch dans Contrôleurs

**`CaptchaController`** :
- Try-catch autour de toutes les méthodes
- Logs détaillés avec stack trace
- Utilisation de `Response::exception()` pour les erreurs

### 3. Vérification des Classes

**`CaptchaService`** :
- Vérification avec `class_exists()` avant d'instancier `BehaviorDetectionService`
- Gestion des erreurs `Error` en plus des `Exception`
- Ne bloque plus si `BehaviorDetectionService` n'est pas disponible

### 4. Autoloader Amélioré

- Logs d'avertissement si une classe n'est pas trouvée
- Meilleur debugging

## Actions de Diagnostic

### 1. Vérifier les Logs

Consultez les logs dans `backend/logs/` :
```bash
tail -f backend/logs/$(date +%Y-%m-%d).log
```

Cherchez les erreurs récentes liées à :
- `CaptchaController`
- `CaptchaService`
- `BehaviorDetectionService`
- `Database`

### 2. Tester le Script de Debug

Accédez à :
```
https://mattingmatch.simacogroup.com/backend/public/debug_errors.php
```

Ce script teste :
- Connexion à la base de données
- Chargement de Logger
- Chargement de CaptchaService
- Chargement de Response

**⚠️ Supprimez ce fichier après diagnostic !**

### 3. Vérifier les Tables

Assurez-vous que ces tables existent :
```sql
SHOW TABLES LIKE 'captcha_challenges';
SHOW TABLES LIKE 'behavior_logs';
SHOW TABLES LIKE 'device_sessions';
```

Si elles n'existent pas, exécutez :
```bash
mysql -u USER -p DATABASE < database/add_security_tables.sql
mysql -u USER -p DATABASE < database/add_device_sessions.sql
```

### 4. Vérifier les Permissions

Vérifiez que le dossier `backend/logs/` est accessible en écriture :
```bash
chmod 755 backend/logs
```

### 5. Vérifier la Configuration

Vérifiez `backend/config/config.php` :
- Les identifiants de base de données sont corrects
- Le chemin vers les logs est correct
- L'environnement est bien configuré

## Erreurs Communes

### Erreur : "Class 'Database' not found"
**Solution :** Vérifiez que `backend/core/Database.php` existe et est lisible

### Erreur : "Table 'captcha_challenges' doesn't exist"
**Solution :** Exécutez `database/add_security_tables.sql`

### Erreur : "Class 'BehaviorDetectionService' not found"
**Solution :** Vérifiez que `backend/core/BehaviorDetectionService.php` existe

### Erreur : "Call to undefined method"
**Solution :** Vérifiez que toutes les dépendances sont chargées dans le bon ordre

## Prochaines Étapes

1. **Consulter les logs** pour identifier l'erreur exacte
2. **Tester le script de debug** pour voir ce qui échoue
3. **Vérifier les tables** en base de données
4. **Vérifier les permissions** des fichiers et dossiers
5. **Tester à nouveau** les endpoints

## Mode Dégradé

Le système fonctionne maintenant en mode dégradé :
- Si `captcha_challenges` n'existe pas → génère quand même un challenge
- Si `behavior_logs` n'existe pas → ignore la vérification
- Si `BehaviorDetectionService` n'est pas disponible → ignore la détection d'IP suspecte

**⚠️ Pour une sécurité complète, créez toutes les tables !**

---

**Date :** 2025-01-27

