# 🔗 Utiliser Stripe Payment Links SANS SDK

Ce guide explique comment utiliser les Payment Links de Stripe **sans installer le SDK PHP**.

> **🚀 Production** : Voir le guide dédié : [PRODUCTION_STRIPE_SANS_SDK.md](./PRODUCTION_STRIPE_SANS_SDK.md)

## ✅ Avantages

- ✅ **Pas d'installation** : Pas besoin de `composer require stripe/stripe-php`
- ✅ **Plus simple** : Utilisez directement les URLs des Payment Links
- ✅ **Moins de dépendances** : Code plus léger

## ⚠️ Limitations

- ⚠️ **Webhooks** : Nécessite le SDK pour vérifier la signature (sécurité)
- ⚠️ **Pas de création dynamique** : Les Payment Links doivent être créés dans Stripe Dashboard
- ⚠️ **Pas de récupération d'infos** : Impossible de récupérer les détails d'un Payment Link via API

---

## 📋 Configuration SANS SDK

### Étape 1 : Créer les Payment Links dans Stripe Dashboard

1. Connectez-vous au [Stripe Dashboard](https://dashboard.stripe.com)
2. Allez dans **Products** > **Payment Links**
3. Cliquez sur **Create payment link**

#### Pour Premium Mensuel :
- **Product** : Sélectionnez votre produit Premium Mensuel
- **Price** : Sélectionnez le prix mensuel (€4.99)
- **After payment** : 
  - Type : Redirect
  - URL : `https://votre-domaine.com/subscription/success?plan_type=premium&billing_cycle=monthly`
- Cliquez sur **Create link**
- **Copiez l'URL complète** (commence par `https://buy.stripe.com/...`) → `STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY`

#### Pour Premium Annuel :
- Même processus avec le prix annuel (€49.99)
- URL de redirection : `https://votre-domaine.com/subscription/success?plan_type=premium&billing_cycle=yearly`
- **Copiez l'URL complète** → `STRIPE_PAYMENT_LINK_PREMIUM_YEARLY`

#### Pour Éleveur Mensuel :
- Même processus avec le prix éleveur (€19.99)
- URL de redirection : `https://votre-domaine.com/subscription/success?plan_type=breeder&billing_cycle=monthly`
- **Copiez l'URL complète** → `STRIPE_PAYMENT_LINK_BREEDER_MONTHLY`

### Étape 2 : Configurer les Variables d'Environnement

Ajoutez dans votre fichier `.env` **les URLs complètes** (pas les IDs) :

```env
# Payment Links (URLs directes - SANS SDK)
STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=https://buy.stripe.com/xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=https://buy.stripe.com/xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=https://buy.stripe.com/xxxxxxxxxxxxx

# Clés API (optionnelles si vous n'utilisez pas les webhooks)
# STRIPE_SECRET_KEY=sk_test_...
# STRIPE_PUBLIC_KEY=pk_test_...
# STRIPE_WEBHOOK_SECRET=whsec_...
```

### Étape 3 : Activer la Méthode Statique dans le Code

Dans `SubscriptionController.php`, ligne 81, remplacez :

```php
// Option 1 : Créer un Payment Link dynamiquement (nécessite SDK)
$session = $this->paymentService->createSubscriptionSession($userId, $planType, $billingCycle);
```

Par :

```php
// Option 2 : Utiliser un Payment Link statique (SANS SDK)
$session = $this->paymentService->getPaymentLinkUrl($planType, $billingCycle);
```

---

## 🔧 Gestion des Webhooks SANS SDK

### Option 1 : Désactiver les Webhooks (Non recommandé)

Si vous n'activez pas les abonnements automatiquement, vous devrez :
- Activer manuellement les abonnements après paiement
- Vérifier manuellement les paiements dans Stripe Dashboard

### Option 2 : Utiliser Stripe CLI pour les Webhooks (Développement)

Pour tester en local sans SDK :

```bash
# Installer Stripe CLI
# Windows : https://github.com/stripe/stripe-cli/releases
# Mac : brew install stripe/stripe-cli/stripe
# Linux : voir documentation Stripe

# Se connecter
stripe login

# Forwarder les webhooks vers votre serveur local
stripe listen --forward-to http://localhost/api/subscription/webhook
```

### Option 3 : Vérification Manuelle des Webhooks (Avancé)

Vous pouvez vérifier manuellement la signature du webhook sans SDK, mais c'est **complexe et non recommandé** :

```php
// Exemple simplifié (NON RECOMMANDÉ pour la production)
function verifyWebhookSignature($payload, $signature, $secret) {
    // Implémentation manuelle de la vérification HMAC
    // Voir : https://stripe.com/docs/webhooks/signatures
    // ⚠️ Complexe et sujet aux erreurs
}
```

**Recommandation** : Installez le SDK uniquement pour les webhooks si nécessaire.

---

## 📊 Comparaison : Avec vs Sans SDK

| Fonctionnalité | Sans SDK | Avec SDK |
|----------------|----------|----------|
| Payment Links statiques | ✅ Oui (URLs directes) | ✅ Oui (IDs ou URLs) |
| Payment Links dynamiques | ❌ Non | ✅ Oui |
| Webhooks sécurisés | ⚠️ Complexe | ✅ Facile |
| Récupération d'infos | ❌ Non | ✅ Oui |
| Installation | ✅ Aucune | ⚠️ Composer |

---

## 🎯 Recommandation

### Pour un MVP / Test rapide :
✅ **Sans SDK** : Utilisez les URLs directes des Payment Links

### Pour la production :
✅ **Avec SDK** : Plus sécurisé pour les webhooks et plus flexible

### Solution hybride :
✅ **Payment Links sans SDK** + **Webhooks avec SDK** (installation minimale)

---

## 🔍 Dépannage

### Le lien ne fonctionne pas

- ✅ Vérifiez que l'URL commence bien par `https://buy.stripe.com/`
- ✅ Vérifiez que vous êtes en mode Test/Production selon votre configuration
- ✅ Testez l'URL directement dans le navigateur

### Les abonnements ne s'activent pas automatiquement

- ⚠️ Sans SDK, les webhooks ne sont pas vérifiés automatiquement
- ✅ Installez le SDK pour activer les webhooks sécurisés
- ✅ Ou activez manuellement les abonnements après paiement

---

## ✅ Checklist Configuration SANS SDK

- [ ] Payment Links créés dans Stripe Dashboard
- [ ] URLs complètes copiées (commence par `https://buy.stripe.com/`)
- [ ] URLs ajoutées dans `.env`
- [ ] Code modifié pour utiliser `getPaymentLinkUrl()`
- [ ] Testé le flux de paiement
- [ ] (Optionnel) SDK installé pour les webhooks

---

**Dernière mise à jour** : Décembre 2025

