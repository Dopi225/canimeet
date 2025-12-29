# Configuration Push Notifications - Guide Complet

## 📋 Prérequis

### 1. Générer les clés VAPID

```bash
# Installer web-push globalement
npm install -g web-push

# Générer les clés
web-push generate-vapid-keys
```

Vous obtiendrez : 
- **Public Key** : À mettre dans `VAPID_PUBLIC_KEY`
- **Private Key** : À mettre dans `VAPID_PRIVATE_KEY` (NE JAMAIS EXPOSER)

### 2. Installer la bibliothèque PHP

```bash
cd backend
composer require minishlink/web-push
```

### 3. Configurer les variables d'environnement

Ajouter dans `backend/config/.env` :

```env
VAPID_PUBLIC_KEY=your_public_key_here
VAPID_PRIVATE_KEY=your_private_key_here
VAPID_SUBJECT=mailto:contact@canimeet.com
```

### 4. Exécuter la migration

```sql
-- Exécuter database/migrations/003_add_push_subscriptions.sql
```

## 🔧 Vérification

### Tester l'abonnement
1. Ouvrir l'app dans Chrome/Edge/Firefox
2. Aller dans Settings
3. Activer "Notifications push natives"
4. Vérifier dans la console : `[PushNotification] Abonnement réussi`

### Tester l'envoi
1. Créer une notification comportementale (ex: balade prévue dans 15 min)
2. Vérifier que la notification push arrive
3. Cliquer sur la notification → doit ouvrir l'app

## ⚠️ Notes importantes

### HTTPS requis
- Web Push API nécessite HTTPS en production
- En développement local, utiliser `localhost` (HTTPS non requis)

### Compatibilité
- **Chrome/Edge** : Support complet ✅
- **Firefox** : Support complet ✅
- **Safari** : Support depuis iOS 16.4+ ✅
- **Mobile** : Support via navigateurs (pas d'app native)

### Sécurité
- **Clés privées** : Jamais exposées au client
- **VAPID** : Authentification serveur
- **HTTPS** : Obligatoire en production

