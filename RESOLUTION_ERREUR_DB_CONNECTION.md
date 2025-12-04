# Résolution de l'erreur de connexion à la base de données

## Problème identifié

**Erreur dans le log:**
```
[2025-12-03 19:48:30] [ERROR] Database::__construct - Connection failed 
{"error":"SQLSTATE[HY000] [2002] Aucune connexion n'a pu être établie car l'ordinateur cible l'a expressément refusée","host":"localhost","dbname":"u403742144_mattingmatch"}
```

Cette erreur indique que la connexion à MySQL est **refusée**. Cela peut avoir plusieurs causes :

## Causes possibles

1. **MySQL/MariaDB n'est pas démarré** sur le serveur
2. **Mauvaise configuration de l'hôte** - Sur certains hébergeurs (comme Hostinger), l'hôte n'est pas `localhost` mais `mysql.hostinger.com`
3. **Port MySQL incorrect** - Le port par défaut est 3306, mais certains hébergeurs utilisent un port différent
4. **Firewall bloquant la connexion** - Le firewall du serveur peut bloquer les connexions MySQL
5. **MySQL n'écoute pas sur localhost** - Certains serveurs MySQL n'acceptent que les connexions depuis 127.0.0.1 ou un hôte spécifique

## Solutions

### 1. Exécuter le script de diagnostic

Un script de diagnostic a été créé pour tester différentes configurations :

```bash
php scripts/test_db_connection.php
```

Ce script va :
- Tester différentes configurations d'hôte (localhost, 127.0.0.1, mysql.hostinger.com)
- Tester différents ports (3306, 3307)
- Identifier la configuration qui fonctionne
- Fournir les instructions pour mettre à jour votre configuration

### 2. Vérifier que MySQL est démarré

Sur un serveur Linux, vérifiez le statut de MySQL :

```bash
# Pour MySQL
systemctl status mysql

# Pour MariaDB
systemctl status mariadb

# Si MySQL n'est pas démarré, démarrez-le
systemctl start mysql
# ou
systemctl start mariadb
```

### 3. Vérifier la configuration de l'hôte

Sur les hébergeurs partagés (comme Hostinger), l'hôte MySQL n'est généralement **pas** `localhost`. 

**Pour Hostinger**, l'hôte est généralement :
- `mysql.hostinger.com` ou
- `localhost` (mais avec un port spécifique)

Vérifiez dans votre panneau d'administration Hostinger (cPanel ou hPanel) :
1. Allez dans "Bases de données MySQL"
2. Notez l'**hôte MySQL** indiqué (peut être `mysql.hostinger.com` ou `localhost`)
3. Notez le **port MySQL** (généralement 3306, mais peut être différent)

### 4. Mettre à jour la configuration

Une fois que vous avez identifié la bonne configuration avec le script de diagnostic, mettez à jour votre fichier `.env` :

```env
DB_HOST=mysql.hostinger.com
DB_PORT=3306
DB_NAME=u403742144_mattingmatch
DB_USER=votre_utilisateur
DB_PASS=votre_mot_de_passe
```

**OU** si vous n'utilisez pas de fichier `.env`, créez-en un dans `backend/config/.env` :

```env
DB_HOST=mysql.hostinger.com
DB_PORT=3306
DB_NAME=u403742144_mattingmatch
DB_USER=u403742144_dev
DB_PASS=@Maxence2025
```

### 5. Modifications apportées au code

Le code a été mis à jour pour supporter le port dans la configuration :

1. **`backend/core/Database.php`** : Support du port dans le DSN
2. **`backend/config/config.php`** : Ajout de la variable `DB_PORT` dans la configuration

Ces modifications permettent de spécifier un port personnalisé si nécessaire.

## Actions immédiates

1. **Exécutez le script de diagnostic** :
   ```bash
   php scripts/test_db_connection.php
   ```

2. **Notez la configuration qui fonctionne** (si une est trouvée)

3. **Mettez à jour votre fichier `.env`** avec la bonne configuration

4. **Testez à nouveau** votre application

## Si aucune configuration ne fonctionne

Si le script de diagnostic ne trouve aucune configuration qui fonctionne :

1. **Vérifiez que MySQL est démarré** :
   ```bash
   systemctl status mysql
   ```

2. **Vérifiez les logs MySQL** :
   ```bash
   tail -f /var/log/mysql/error.log
   ```

3. **Testez la connexion depuis la ligne de commande** :
   ```bash
   mysql -h VOTRE_HOST -u VOTRE_USER -p VOTRE_DB
   ```

4. **Contactez votre hébergeur** pour confirmer :
   - L'hôte MySQL exact
   - Le port MySQL
   - Que votre IP/domaine est autorisé à se connecter
   - Que MySQL est bien démarré et accessible

## Vérification après correction

Après avoir mis à jour la configuration, vérifiez que tout fonctionne :

1. Le script de diagnostic devrait maintenant réussir
2. Votre application devrait pouvoir se connecter à la base de données
3. Les logs ne devraient plus contenir d'erreurs de connexion

## Notes importantes

- **Sécurité** : Ne commitez jamais votre fichier `.env` avec des credentials réels
- **Production** : En production, utilisez toujours des variables d'environnement, jamais de valeurs par défaut dans le code
- **Port** : Si le port est 3306 (port par défaut), vous pouvez omettre `DB_PORT` dans votre `.env`

