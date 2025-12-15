# 🚀 Configuration Stripe en Production SANS SDK

Guide rapide pour utiliser Stripe Payment Links en production **sans installer le SDK PHP**.

---

## ✅ Avantages

- ✅ **Pas d'installation** : Pas besoin de `composer require stripe/stripe-php`
- ✅ **Simple** : Utilisez directement les URLs des Payment Links
- ✅ **Rapide** : Configuration en 5 minutes

---

## 📋 Étape 1 : Créer les Payment Links dans Stripe Dashboard

### 1.1 Se connecter à Stripe Dashboard

1. Allez sur https://dashboard.stripe.com
2. **Activez le mode Live** (toggle en haut à droite)
3. Allez dans **Products** > **Payment Links**

### 1.2 Créer le Payment Link Premium Mensuel

1. Cliquez sur **Create payment link**
2. **Product** : Sélectionnez "Premium - Mensuel" (ou créez-le si nécessaire)
3. **Price** : Sélectionnez le prix mensuel (ex: €4.99)
4. **After payment** :
   - Type : **Redirect**
   - URL : `https://votre-domaine.com/subscription/success?plan_type=premium&billing_cycle=monthly`
5. Cliquez sur **Create link**
6. **Copiez l'URL complète** (commence par `https://buy.stripe.com/...`)
   - Exemple : `https://buy.stripe.com/test_xxxxxxxxxxxxx`

### 1.3 Créer les autres Payment Links

Répétez pour :
- **Premium Annuel** : URL de redirection `?plan_type=premium&billing_cycle=yearly`
- **Éleveur Mensuel** : URL de redirection `?plan_type=breeder&billing_cycle=monthly`

---

## 📋 Étape 2 : Configurer les Variables d'Environnement

Ajoutez dans votre fichier `.env` (en production) :

```env
# Payment Links - URLs directes (SANS SDK)
# Remplacez par vos URLs réelles depuis Stripe Dashboard
STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=https://buy.stripe.com/xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=https://buy.stripe.com/xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=https://buy.stripe.com/xxxxxxxxxxxxx

# Optionnel : Pour les webhooks (si vous installez le SDK plus tard)
# STRIPE_SECRET_KEY=sk_live_...
# STRIPE_PUBLIC_KEY=pk_live_...
# STRIPE_WEBHOOK_SECRET=whsec_...

# URL de votre application
APP_URL=https://votre-domaine.com
```

⚠️ **Important** : Utilisez les URLs en mode **Live** (pas Test) pour la production !

---

## 📋 Étape 3 : Vérifier le Code

Le code est déjà configuré pour utiliser les Payment Links statiques par défaut.

Dans `SubscriptionController.php`, ligne 81, vous devriez voir :

```php
// PRODUCTION SANS SDK : Utiliser un Payment Link statique
$session = $this->paymentService->getPaymentLinkUrl($planType, $billingCycle);
```

✅ C'est déjà fait ! Pas besoin de modifier le code.

---

## 📋 Étape 4 : Configurer les Webhooks (Optionnel mais Recommandé)

### 4.1 Sans SDK (Webhooks non sécurisés)

⚠️ **ATTENTION** : Sans SDK, les webhooks ne sont pas vérifiés. N'importe qui peut envoyer des webhooks.

**Recommandation** : Utilisez une autre méthode de sécurité (IP whitelist, token secret, etc.)

### 4.2 Avec SDK (Recommandé pour les webhooks)

Si vous voulez activer les webhooks sécurisés plus tard :

1. Installez le SDK : `composer require stripe/stripe-php`
2. Configurez `STRIPE_WEBHOOK_SECRET` dans `.env`
3. Les webhooks seront automatiquement vérifiés

### 4.3 Configuration du Webhook dans Stripe Dashboard

1. Allez dans **Developers** > **Webhooks**
2. Cliquez sur **Add endpoint**
3. **Endpoint URL** : `https://votre-domaine.com/api/subscription/webhook`
4. **Events to send** :
   - ✅ `customer.subscription.created` ⭐ **Principal**
   - ✅ `customer.subscription.updated`
   - ✅ `customer.subscription.deleted`
   - ✅ `invoice.payment_succeeded`
   - ✅ `invoice.payment_failed`
5. Cliquez sur **Add endpoint**
6. **Copiez le Signing secret** (commence par `whsec_...`) → `STRIPE_WEBHOOK_SECRET`

---

## 🧪 Tester en Production

### Test 1 : Vérifier les URLs

1. Testez chaque URL directement dans le navigateur
2. Vous devriez voir la page de paiement Stripe
3. Utilisez une vraie carte de test (petit montant recommandé)

### Test 2 : Flux complet

1. Connectez-vous à votre application
2. Allez sur la page d'abonnement
3. Cliquez sur "Passer Premium"
4. Vous devriez être redirigé vers Stripe
5. Complétez le paiement
6. Vous devriez être redirigé vers `/subscription/success`

### Test 3 : Vérifier l'activation

1. Après le paiement, vérifiez dans votre base de données
2. L'abonnement devrait être activé automatiquement (via webhook)
3. Si pas activé, vérifiez les logs dans `backend/logs/`

---

## 🔍 Dépannage

### Les URLs ne fonctionnent pas

- ✅ Vérifiez que vous êtes en mode **Live** dans Stripe Dashboard
- ✅ Vérifiez que les URLs commencent par `https://buy.stripe.com/`
- ✅ Testez les URLs directement dans le navigateur

### Les abonnements ne s'activent pas

- ✅ Vérifiez que les webhooks sont configurés dans Stripe Dashboard
- ✅ Vérifiez les logs dans `backend/logs/`
- ✅ Vérifiez que l'URL du webhook est accessible publiquement
- ⚠️ Sans SDK, les webhooks ne sont pas vérifiés (risque de sécurité)

### Erreur "Payment Link non configuré"

- ✅ Vérifiez que les variables sont bien dans `.env`
- ✅ Vérifiez que les noms des variables sont corrects
- ✅ Vérifiez que le fichier `.env` est bien chargé

---

## ⚠️ Sécurité en Production

### Sans SDK

- ⚠️ **Webhooks non vérifiés** : N'importe qui peut envoyer des webhooks
- ✅ **Solution** : Utilisez une IP whitelist ou un token secret
- ✅ **Alternative** : Installez le SDK uniquement pour les webhooks

### Recommandations

1. **IP Whitelist** : Limitez les webhooks aux IPs de Stripe
   - IPs Stripe : https://stripe.com/docs/ips

2. **Token Secret** : Ajoutez un token dans l'URL du webhook
   ```
   https://votre-domaine.com/api/subscription/webhook?token=VOTRE_TOKEN_SECRET
   ```

3. **Installer le SDK** : Pour une sécurité maximale
   ```bash
   composer require stripe/stripe-php
   ```

---

## ✅ Checklist Production

- [ ] Mode **Live** activé dans Stripe Dashboard
- [ ] Payment Links créés en mode Live
- [ ] URLs complètes copiées (commence par `https://buy.stripe.com/`)
- [ ] URLs ajoutées dans `.env` (production)
- [ ] URLs testées dans le navigateur
- [ ] Webhook configuré dans Stripe Dashboard
- [ ] Webhook secret copié (si SDK installé)
- [ ] Flux de paiement testé avec vraie carte
- [ ] Abonnement activé automatiquement après paiement
- [ ] Logs vérifiés pour les erreurs

---

## 📊 Comparaison : Test vs Production

| Élément | Mode Test | Mode Production |
|---------|-----------|-----------------|
| URLs | `https://buy.stripe.com/test_...` | `https://buy.stripe.com/...` |
| Clés API | `sk_test_...` / `pk_test_...` | `sk_live_...` / `pk_live_...` |
| Webhook Secret | `whsec_test_...` | `whsec_...` |
| Cartes | Cartes de test | Vraies cartes |
| Paiements | Simulés | Réels |

---

## 🎯 Résumé

1. ✅ Créez les Payment Links dans Stripe Dashboard (mode Live)
2. ✅ Copiez les URLs complètes
3. ✅ Ajoutez-les dans `.env`
4. ✅ Testez le flux de paiement
5. ✅ Configurez les webhooks (optionnel mais recommandé)

**C'est tout !** Votre système de paiement est prêt en production sans SDK.

---

**Dernière mise à jour** : Décembre 2025

