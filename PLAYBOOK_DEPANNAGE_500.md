# 🚨 Playbook de Dépannage Express - Erreurs 500

## ⚡ Dépannage Rapide (5 minutes)

### 1. Vérifier l'endpoint /healthz

```bash
curl https://mattingmatch.simacogroup.com/api/healthz
```

**Si 503 (Unhealthy):**
- Vérifier la base de données
- Vérifier les permissions sur les dossiers

**Si 200 (Healthy ou Degraded):**
- Les services critiques fonctionnent
- Continuer le diagnostic

### 2. Vérifier les logs récents

```bash
tail -50 backend/logs/$(date +%Y-%m-%d).log | grep -i "error\|500\|exception"
```

**Chercher:**
- `CaptchaService` → Problème captcha
- `AuthController` → Problème login
- `Database` → Problème DB
- `BehaviorDetectionService` → Problème tables

### 3. Vérifier les tables de base de données

```sql
SHOW TABLES LIKE 'captcha_challenges';
SHOW TABLES LIKE 'behavior_logs';
SHOW TABLES LIKE 'device_sessions';
```

**Si manquantes:**
```bash
mysql -u USER -p DATABASE < database/add_security_tables.sql
mysql -u USER -p DATABASE < database/add_device_sessions.sql
```

## 🔧 Solutions par Endpoint

### /api/captcha/check retourne 500

**Cause probable:** Table `captcha_challenges` ou `behavior_logs` manquante

**Solution:**
1. Vérifier les logs: `grep -i captcha backend/logs/*.log`
2. Si "table not found" → Exécuter migrations SQL
3. Le service fonctionne en mode dégradé (pas de captcha requis)

**Vérification:**
```bash
curl "https://mattingmatch.simacogroup.com/api/captcha/check?action=login"
# Devrait retourner: {"success": true, "data": {"requires_captcha": false}}
```

### /api/captcha/challenge retourne 500

**Cause probable:** Erreur DB ou service indisponible

**Solution:**
1. Vérifier la connexion DB: `/api/healthz`
2. Vérifier les logs: `grep -i "CaptchaService\|generateChallenge" backend/logs/*.log`
3. Le service génère quand même un challenge en mode dégradé

**Vérification:**
```bash
curl -X POST https://mattingmatch.simacogroup.com/api/captcha/challenge
# Devrait retourner un challenge même en mode dégradé
```

### /api/auth/login retourne 500

**Cause probable:** Erreur dans BehaviorDetectionService ou DeviceSessionService

**Solution:**
1. Vérifier les logs: `grep -i "AuthController\|login" backend/logs/*.log`
2. Vérifier les tables: `device_sessions`, `behavior_logs`
3. Le login fonctionne en mode dégradé (sans sessions device)

**Vérification:**
```bash
curl -X POST https://mattingmatch.simacogroup.com/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","password":"test123"}'
# Devrait retourner 401 (mauvais credentials) ou 200 (succès)
```

## 🔍 Diagnostic Approfondi

### Vérifier les variables d'environnement

```bash
# Vérifier que les variables sont définies
echo $DB_HOST
echo $DB_NAME
echo $JWT_SECRET
```

**Si manquantes:**
- Vérifier le fichier `.env` ou la configuration serveur
- Les valeurs par défaut sont dans `backend/config/config.php`

### Vérifier les permissions

```bash
ls -la backend/logs/
ls -la backend/cache/
ls -la backend/public/uploads/
```

**Si non accessibles:**
```bash
chmod 755 backend/logs
chmod 755 backend/cache
chmod 755 backend/public/uploads
```

### Vérifier les extensions PHP

```bash
php -m | grep -E "pdo|mysql|json|mbstring|openssl"
```

**Si manquantes:**
- Installer via `apt-get install php-mysql php-json php-mbstring php-openssl`
- Redémarrer PHP-FPM/Apache

## 🚨 Erreurs Répétées (5xx)

### Vérifier ErrorMonitor

```bash
grep -i "ErrorMonitor\|5xx\|threshold" backend/logs/*.log | tail -20
```

**Si alertes:**
- Plus de 5 erreurs 5xx en 5 minutes
- Vérifier le endpoint concerné
- Vérifier les logs détaillés

### Vérifier CircuitBreaker

```bash
grep -i "CircuitBreaker\|circuit open" backend/logs/*.log | tail -20
```

**Si circuit ouvert:**
- Le service est temporairement désactivé (30 secondes)
- Attendre la récupération automatique
- Vérifier la cause racine dans les logs

## 📊 Commandes Utiles

### Logs en temps réel

```bash
tail -f backend/logs/$(date +%Y-%m-%d).log
```

### Chercher une erreur spécifique

```bash
grep -i "ERREUR_RECHERCHEE" backend/logs/*.log | tail -50
```

### Statistiques d'erreurs

```bash
grep -i "error\|exception" backend/logs/$(date +%Y-%m-%d).log | wc -l
```

### Vérifier les erreurs par endpoint

```bash
grep -i "captcha" backend/logs/$(date +%Y-%m-%d).log | grep -i error | tail -10
grep -i "login" backend/logs/$(date +%Y-%m-%d).log | grep -i error | tail -10
```

## ✅ Checklist de Vérification

Avant de déclarer un problème résolu:

- [ ] `/api/healthz` retourne 200 ou 503 avec détails
- [ ] Les logs ne montrent plus d'erreurs 500 récentes
- [ ] Les tables de base de données existent
- [ ] Les permissions sur les dossiers sont correctes
- [ ] Les variables d'environnement sont définies
- [ ] Les extensions PHP sont chargées
- [ ] Les endpoints testés fonctionnent (même en mode dégradé)

## 🆘 Escalade

Si le problème persiste après avoir suivi ce playbook:

1. **Collecter les informations:**
   - Dernières 100 lignes de logs
   - Résultat de `/api/healthz`
   - Liste des tables DB
   - Version PHP: `php -v`

2. **Vérifier les dépendances:**
   - Base de données accessible?
   - Services externes répondent?
   - Espace disque disponible?

3. **Consulter la documentation complète:**
   - `RAPPORT_CORRECTION_500.md`
   - `CORRECTION_ERREURS_500.md`

---

**Dernière mise à jour:** 2025-01-27

