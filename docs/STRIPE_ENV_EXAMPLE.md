# 🔧 Configuration Stripe - Variables d'Environnement

## Variables Requises pour Payment Links

### Méthode 1 : Payment Links Statiques (Recommandé)

```env
# Clés API Stripe
STRIPE_SECRET_KEY=sk_test_xxxxxxxxxxxxx
STRIPE_PUBLIC_KEY=pk_test_xxxxxxxxxxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxx

# Payment Links (créés dans Stripe Dashboard)
STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=plink_xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=plink_xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=plink_xxxxxxxxxxxxx

# URL de l'application
APP_URL=https://votre-domaine.com
```

### Méthode 2 : Payment Links Dynamiques

```env
# Clés API Stripe
STRIPE_SECRET_KEY=sk_test_xxxxxxxxxxxxx
STRIPE_PUBLIC_KEY=pk_test_xxxxxxxxxxxxx
STRIPE_WEBHOOK_SECRET=whsec_xxxxxxxxxxxxx

# Price IDs (pour créer les Payment Links dynamiquement)
STRIPE_PRICE_PREMIUM_MONTHLY=price_xxxxxxxxxxxxx
STRIPE_PRICE_PREMIUM_YEARLY=price_xxxxxxxxxxxxx
STRIPE_PRICE_BREEDER_MONTHLY=price_xxxxxxxxxxxxx

# URL de l'application
APP_URL=https://votre-domaine.com
```

## 📝 Notes

- **Mode Test** : Utilisez les clés `sk_test_...` et `pk_test_...`
- **Mode Production** : Utilisez les clés `sk_live_...` et `pk_live_...`
- Les Payment Links doivent être créés dans le même mode (Test ou Production)

