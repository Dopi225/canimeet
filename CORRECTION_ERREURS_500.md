# 🔧 Correction des Erreurs 500

## Problème Identifié

Les erreurs 500 sur les endpoints suivants :
- `/api/captcha/check`
- `/api/captcha/challenge`
- `/api/auth/login`

## Causes

1. **Dépendances manquantes** :
   - `CaptchaService` utilisait `BehaviorDetectionService` sans le charger
   - `AuthController` utilisait `ConsentService` sans le charger

2. **Tables manquantes** :
   - La table `device_sessions` n'existe peut-être pas encore en production
   - La table `captcha_challenges` pourrait manquer
   - La table `behavior_logs` pourrait manquer

## Corrections Appliquées

### 1. Dépendances Ajoutées

**`backend/core/CaptchaService.php`** :
```php
require_once __DIR__ . '/BehaviorDetectionService.php';
```

**`backend/controllers/AuthController.php`** :
```php
require_once __DIR__ . '/../services/ConsentService.php';
```

### 2. Gestion d'Erreurs Robuste

**`DeviceSessionService`** :
- Try-catch autour des opérations de base de données
- Retourne une structure valide même si la table n'existe pas
- Logs détaillés pour debugging

**`CaptchaService`** :
- Try-catch autour de `generateChallenge()`
- Try-catch autour de `requiresCaptcha()`
- Gestion gracieuse des tables manquantes
- Ne bloque pas l'application si les tables n'existent pas

## Actions Requises

### 1. Créer les Tables Manquantes

Exécutez les scripts SQL suivants dans l'ordre :

```bash
# 1. Tables de sécurité (si pas déjà fait)
mysql -u USER -p DATABASE < database/add_security_tables.sql

# 2. Table device_sessions (NOUVELLE)
mysql -u USER -p DATABASE < database/add_device_sessions.sql
```

**Via phpMyAdmin :**
1. Ouvrir phpMyAdmin
2. Sélectionner votre base de données
3. Importer `database/add_security_tables.sql`
4. Importer `database/add_device_sessions.sql`

### 2. Vérifier les Tables

Vérifiez que ces tables existent :
- ✅ `device_sessions`
- ✅ `captcha_challenges`
- ✅ `behavior_logs`
- ✅ `refresh_tokens` (peut être supprimée si vous utilisez `device_sessions`)

### 3. Tester

Après avoir créé les tables, testez :
1. `/api/captcha/check?action=auth` → Devrait retourner `{"success": true, "data": {"requires_captcha": false}}`
2. `/api/captcha/challenge` → Devrait retourner un challenge
3. `/api/auth/login` → Devrait fonctionner normalement

## Mode Dégradé

Le système fonctionne maintenant en **mode dégradé** si les tables n'existent pas :
- Les captchas ne seront pas requis (retourne `false`)
- Les device sessions ne seront pas créées (mais le login fonctionne)
- Les logs d'erreur indiquent clairement quelles tables manquent

**⚠️ Important :** Pour une sécurité complète, créez toutes les tables !

## Logs

Vérifiez les logs dans `backend/logs/` pour voir les erreurs détaillées :
- Erreurs de tables manquantes
- Erreurs de dépendances
- Erreurs de base de données

---

**Date de correction :** 2025-01-27

