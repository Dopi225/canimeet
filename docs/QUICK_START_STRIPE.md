# ⚡ Quick Start Stripe - CaniMeet

Guide rapide pour démarrer avec Stripe en 5 minutes.

## 🚀 Installation Express

### 1. Installer Stripe SDK

```bash
cd backend
composer require stripe/stripe-php
```

### 2. Créer le fichier .env

Créez `backend/config/.env` avec :

```env
STRIPE_SECRET_KEY=sk_test_VOTRE_CLE
STRIPE_PUBLIC_KEY=pk_test_VOTRE_CLE
STRIPE_WEBHOOK_SECRET=whsec_VOTRE_SECRET
STRIPE_PRICE_PREMIUM_MONTHLY=price_XXXXX
STRIPE_PRICE_PREMIUM_YEARLY=price_XXXXX
STRIPE_PRICE_BREEDER_MONTHLY=price_XXXXX
APP_URL=http://localhost:5173
```

### 3. Obtenir les clés Stripe

1. Créez un compte : https://stripe.com
2. Dashboard > Developers > API keys
3. Copiez les clés Test (commencent par `sk_test_` et `pk_test_`)

### 4. Créer les produits

Dashboard > Products > Add product :
- **Premium Mensuel** : 4.99 EUR / mois → Copiez le Price ID
- **Premium Annuel** : 49.99 EUR / an → Copiez le Price ID  
- **Éleveur Mensuel** : 19.99 EUR / mois → Copiez le Price ID

### 5. Configurer le webhook

Dashboard > Developers > Webhooks > Add endpoint :
- URL : `https://votre-domaine.com/api/subscription/webhook`
- Events : `checkout.session.completed`, `customer.subscription.*`, `invoice.payment_*`
- Copiez le Signing secret

### 6. Tester

Accédez à : `http://localhost/api/test-stripe.php`

✅ Si tout est vert, c'est prêt !

---

## 📚 Documentation complète

Voir `docs/INSTALLATION_STRIPE.md` pour le guide détaillé.

