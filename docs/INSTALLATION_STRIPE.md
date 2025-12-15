# 🚀 Guide d'Installation Stripe - CaniMeet

Ce guide vous explique comment installer et configurer Stripe pour la monétisation de CaniMeet.

> **💡 Nouveau** : CaniMeet utilise maintenant les **Payment Links** de Stripe au lieu des Checkout Sessions.  
> Voir le guide dédié : [STRIPE_PAYMENT_LINKS.md](./STRIPE_PAYMENT_LINKS.md)

## 📋 Prérequis

- Compte Stripe (gratuit) : https://stripe.com
- Accès SSH/FTP à votre serveur
- Composer installé sur le serveur
- PHP 7.4 ou supérieur

---

## 🔧 Étape 1 : Installation du SDK Stripe PHP

### Sur votre serveur local (XAMPP) ou serveur de production :

```bash
cd backend
composer require stripe/stripe-php
```

Si Composer n'est pas installé globalement :
```bash
php composer.phar require stripe/stripe-php
```

**Vérification :**
```bash
composer show stripe/stripe-php
```

Vous devriez voir la version installée (ex: `stripe/stripe-php v13.0.0`).

---

## 🔑 Étape 2 : Configuration des Clés API Stripe

### 2.1 Créer un compte Stripe

1. Allez sur https://stripe.com
2. Créez un compte (gratuit)
3. Complétez votre profil d'entreprise

### 2.2 Obtenir les clés API (Mode Test)

1. Connectez-vous au Dashboard Stripe : https://dashboard.stripe.com
2. Allez dans **Developers** > **API keys**
3. Vous verrez deux clés :
   - **Publishable key** (commence par `pk_test_...`) → `STRIPE_PUBLIC_KEY`
   - **Secret key** (commence par `sk_test_...`) → `STRIPE_SECRET_KEY`

⚠️ **Important** : Ne partagez JAMAIS votre Secret key publiquement !

### 2.3 Créer les Produits et Prices dans Stripe

1. Allez dans **Products** > **Add product**

#### Produit Premium Mensuel :
- **Name** : Premium - Mensuel
- **Description** : Abonnement Premium CaniMeet (mensuel)
- **Pricing** : 
  - **Price** : 4.99 EUR
  - **Billing period** : Monthly (recurring)
- Cliquez sur **Save**
- **Copiez le Price ID** (commence par `price_...`) → `STRIPE_PRICE_PREMIUM_MONTHLY`

#### Produit Premium Annuel :
- **Name** : Premium - Annuel
- **Description** : Abonnement Premium CaniMeet (annuel)
- **Pricing** :
  - **Price** : 49.99 EUR
  - **Billing period** : Yearly (recurring)
- Cliquez sur **Save**
- **Copiez le Price ID** → `STRIPE_PRICE_PREMIUM_YEARLY`

#### Produit Éleveur Mensuel :
- **Name** : Éleveur - Mensuel
- **Description** : Abonnement Éleveur CaniMeet (mensuel)
- **Pricing** :
  - **Price** : 19.99 EUR
  - **Billing period** : Monthly (recurring)
- Cliquez sur **Save**
- **Copiez le Price ID** → `STRIPE_PRICE_BREEDER_MONTHLY`

### 2.4 Configurer le Webhook

1. Allez dans **Developers** > **Webhooks**
2. Cliquez sur **Add endpoint**
3. **Endpoint URL** : `https://votre-domaine.com/api/subscription/webhook`
   - Remplacez `votre-domaine.com` par votre domaine réel
   - Pour le développement local, utilisez un tunnel (voir section 2.5)
4. **Events to send** : Sélectionnez ces événements :
   - `checkout.session.completed`
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`
5. Cliquez sur **Add endpoint**
6. **Copiez le Signing secret** (commence par `whsec_...`) → `STRIPE_WEBHOOK_SECRET`

### 2.5 Webhook en développement local (Optionnel)

Pour tester les webhooks en local, utilisez Stripe CLI :

```bash
# Installer Stripe CLI
# Windows : Téléchargez depuis https://github.com/stripe/stripe-cli/releases
# Mac : brew install stripe/stripe-cli/stripe
# Linux : Voir https://stripe.com/docs/stripe-cli

# Se connecter
stripe login

# Forwarder les webhooks vers votre serveur local
stripe listen --forward-to http://localhost/api/subscription/webhook
```

Stripe CLI vous donnera un `whsec_...` temporaire à utiliser pour `STRIPE_WEBHOOK_SECRET` en développement.

---

## ⚙️ Étape 3 : Configuration du Fichier .env

### 3.1 Créer le fichier .env

1. Copiez le fichier d'exemple :
```bash
cp backend/.env.example backend/config/.env
```

Ou créez manuellement `backend/config/.env` avec ce contenu :

```env
# Configuration Stripe
STRIPE_SECRET_KEY=sk_test_VOTRE_CLE_SECRETE
STRIPE_PUBLIC_KEY=pk_test_VOTRE_CLE_PUBLIQUE
STRIPE_WEBHOOK_SECRET=whsec_VOTRE_SECRET_WEBHOOK

# Price IDs Stripe
STRIPE_PRICE_PREMIUM_MONTHLY=price_VOTRE_PRICE_ID
STRIPE_PRICE_PREMIUM_YEARLY=price_VOTRE_PRICE_ID
STRIPE_PRICE_BREEDER_MONTHLY=price_VOTRE_PRICE_ID

# URL de l'application
APP_URL=http://localhost:5173
# En production : APP_URL=https://votre-domaine.com
```

### 3.2 Remplir les valeurs

Remplacez toutes les valeurs `VOTRE_...` par les vraies valeurs obtenues dans Stripe Dashboard.

⚠️ **Sécurité** : Ne commitez JAMAIS le fichier `.env` dans Git !

---

## 🧪 Étape 4 : Test de l'Installation

### 4.1 Vérifier que Stripe est chargé

Créez un fichier de test : `backend/public/test-stripe.php`

```php
<?php
require_once __DIR__ . '/../vendor/autoload.php';
require_once __DIR__ . '/../config/load_env.php';

echo "Test Stripe Installation\n";
echo "=======================\n\n";

// Vérifier que la classe Stripe existe
if (class_exists('\Stripe\Stripe')) {
    echo "✅ Stripe SDK installé\n";
} else {
    echo "❌ Stripe SDK non trouvé. Exécutez: composer require stripe/stripe-php\n";
    exit(1);
}

// Vérifier les clés
$secretKey = $_ENV['STRIPE_SECRET_KEY'] ?? '';
$publicKey = $_ENV['STRIPE_PUBLIC_KEY'] ?? '';

if ($secretKey && strpos($secretKey, 'sk_') === 0) {
    echo "✅ STRIPE_SECRET_KEY configurée\n";
} else {
    echo "❌ STRIPE_SECRET_KEY manquante ou invalide\n";
}

if ($publicKey && strpos($publicKey, 'pk_') === 0) {
    echo "✅ STRIPE_PUBLIC_KEY configurée\n";
} else {
    echo "❌ STRIPE_PUBLIC_KEY manquante ou invalide\n";
}

// Tester la connexion
if ($secretKey) {
    try {
        \Stripe\Stripe::setApiKey($secretKey);
        $account = \Stripe\Account::retrieve();
        echo "✅ Connexion à Stripe réussie\n";
        echo "   Mode: " . ($account->charges_enabled ? "Production" : "Test") . "\n";
    } catch (Exception $e) {
        echo "❌ Erreur de connexion: " . $e->getMessage() . "\n";
    }
}

// Vérifier les Price IDs
$prices = [
    'STRIPE_PRICE_PREMIUM_MONTHLY' => $_ENV['STRIPE_PRICE_PREMIUM_MONTHLY'] ?? '',
    'STRIPE_PRICE_PREMIUM_YEARLY' => $_ENV['STRIPE_PRICE_PREMIUM_YEARLY'] ?? '',
    'STRIPE_PRICE_BREEDER_MONTHLY' => $_ENV['STRIPE_PRICE_BREEDER_MONTHLY'] ?? '',
];

foreach ($prices as $key => $value) {
    if ($value && strpos($value, 'price_') === 0) {
        echo "✅ $key configuré\n";
    } else {
        echo "❌ $key manquant ou invalide\n";
    }
}

echo "\n✅ Installation Stripe terminée !\n";
```

Accédez à : `http://localhost/api/test-stripe.php`

### 4.2 Tester la création d'une session Checkout

Utilisez l'API directement ou testez depuis le frontend :

```javascript
// Dans la console du navigateur (après connexion)
fetch('/api/subscription/checkout', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    'Authorization': 'Bearer VOTRE_TOKEN'
  },
  body: JSON.stringify({
    plan_type: 'premium',
    billing_cycle: 'monthly'
  })
})
.then(r => r.json())
.then(data => {
  if (data.success) {
    console.log('✅ Session créée:', data.data.checkout_url);
    window.open(data.data.checkout_url);
  } else {
    console.error('❌ Erreur:', data.error);
  }
});
```

---

## 🌐 Étape 5 : Configuration en Production

### 5.1 Passer en mode Production

1. Dans Stripe Dashboard, activez le mode **Live mode** (toggle en haut à droite)
2. Obtenez les nouvelles clés **Live** :
   - `sk_live_...` → `STRIPE_SECRET_KEY`
   - `pk_live_...` → `STRIPE_PUBLIC_KEY`
3. Créez les produits en mode Live (même processus qu'en test)
4. Créez un nouveau webhook en mode Live avec l'URL de production
5. Mettez à jour votre `.env` avec les clés Live

### 5.2 Mettre à jour APP_URL

Dans votre `.env` de production :
```env
APP_URL=https://votre-domaine.com
```

### 5.3 Vérifier le Webhook

1. Dans Stripe Dashboard > Webhooks
2. Cliquez sur votre endpoint
3. Testez avec **Send test webhook**
4. Vérifiez les logs dans `backend/logs/` pour voir si les événements sont reçus

---

## 🔒 Étape 6 : Sécurité

### 6.1 Protéger le fichier .env

Assurez-vous que `.env` n'est pas accessible publiquement :

```apache
# Dans .htaccess (si Apache)
<Files ".env">
    Order allow,deny
    Deny from all
</Files>
```

### 6.2 Vérifier les permissions

```bash
chmod 600 backend/config/.env
```

### 6.3 Ajouter .env au .gitignore

```bash
echo "backend/config/.env" >> .gitignore
echo ".env" >> .gitignore
```

---

## 📝 Checklist de Vérification

- [ ] Composer installé et Stripe SDK ajouté
- [ ] Compte Stripe créé
- [ ] Clés API (test) obtenues
- [ ] Produits créés dans Stripe (Premium mensuel/annuel, Éleveur)
- [ ] Price IDs copiés
- [ ] Webhook configuré
- [ ] Fichier `.env` créé avec toutes les variables
- [ ] Test de connexion Stripe réussi
- [ ] Test de création de session Checkout réussi
- [ ] Webhook testé (en local avec Stripe CLI ou en production)

---

## 🆘 Dépannage

### Erreur : "Stripe PHP SDK n'est pas installé"

```bash
cd backend
composer install
composer require stripe/stripe-php
```

### Erreur : "Stripe n'est pas configuré"

Vérifiez que :
1. Le fichier `.env` existe dans `backend/config/`
2. Les variables `STRIPE_SECRET_KEY` et `STRIPE_PUBLIC_KEY` sont définies
3. Le fichier `load_env.php` est bien chargé dans `index.php`

### Erreur : "Price ID non configuré"

Vérifiez que :
1. Les produits sont créés dans Stripe
2. Les Price IDs sont copiés correctement dans `.env`
3. Les Price IDs commencent bien par `price_`

### Webhook ne fonctionne pas

1. Vérifiez l'URL du webhook dans Stripe Dashboard
2. Vérifiez que l'URL est accessible publiquement (pas localhost)
3. Utilisez Stripe CLI pour tester en local
4. Vérifiez les logs dans `backend/logs/`

### Erreur 403 sur le webhook

Le webhook ne doit PAS avoir d'authentification. Vérifiez que la route `/subscription/webhook` n'a pas le middleware `auth`.

---

## 📚 Ressources

- Documentation Stripe PHP : https://stripe.com/docs/api/php
- Dashboard Stripe : https://dashboard.stripe.com
- Guide Webhooks : https://stripe.com/docs/webhooks
- Stripe CLI : https://stripe.com/docs/stripe-cli

---

## ✅ Une fois terminé

Votre installation Stripe est prête ! Les utilisateurs peuvent maintenant :
- Voir les plans d'abonnement
- Créer une session de paiement
- Payer via Stripe Checkout
- Recevoir leurs abonnements automatiquement activés via webhook

