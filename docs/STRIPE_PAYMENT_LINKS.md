# 🔗 Guide Stripe Payment Links - CaniMeet

Ce guide explique comment utiliser les **Payment Links** de Stripe au lieu des Checkout Sessions.

> **💡 Nouveau** : Vous pouvez utiliser les Payment Links **SANS installer le SDK** !  
> Voir le guide dédié : [STRIPE_SANS_SDK.md](./STRIPE_SANS_SDK.md)

## 🎯 Avantages des Payment Links

- ✅ **Plus simple** : Pas besoin de créer des sessions dynamiquement (ou option statique)
- ✅ **Réutilisable** : Un lien statique peut être utilisé plusieurs fois
- ✅ **Moins de code** : Configuration plus légère
- ✅ **Gestion Stripe** : Création et gestion depuis le Dashboard Stripe (option statique)
- ✅ **Même sécurité** : PCI-DSS conforme comme Checkout Sessions
- ✅ **Flexible** : Choix entre liens statiques (simple) ou dynamiques (métadonnées)

---

## 📋 Méthode 1 : Payment Links Statiques

**Avantage** : Simple, réutilisable, gestion depuis Stripe Dashboard  
**Inconvénient** : Pas de métadonnées utilisateur (identification via email avec fallback automatique)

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
- **Copiez le Payment Link ID** (commence par `plink_...`) → `STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY`

#### Pour Premium Annuel :
- Même processus avec le prix annuel (€49.99)
- URL de redirection : `https://votre-domaine.com/subscription/success?plan_type=premium&billing_cycle=yearly`
- **Copiez le Payment Link ID** → `STRIPE_PAYMENT_LINK_PREMIUM_YEARLY`

#### Pour Éleveur Mensuel :
- Même processus avec le prix éleveur (€19.99)
- URL de redirection : `https://votre-domaine.com/subscription/success?plan_type=breeder&billing_cycle=monthly`
- **Copiez le Payment Link ID** → `STRIPE_PAYMENT_LINK_BREEDER_MONTHLY`

### Étape 2 : Configurer les Variables d'Environnement

Ajoutez dans votre fichier `.env` :

```env
# Payment Links (méthode statique)
STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=plink_xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=plink_xxxxxxxxxxxxx
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=plink_xxxxxxxxxxxxx
```

### Étape 3 : Activer la Méthode Statique dans le Code

Dans `SubscriptionController.php`, décommentez la ligne :

```php
// Option 2 : Utiliser un Payment Link statique pré-configuré
$session = $this->paymentService->getPaymentLinkUrl($planType, $billingCycle);
```

Et commentez la ligne de création dynamique.

---

## 📋 Méthode 2 : Payment Links Dynamiques (Recommandé)

**Avantage** : Métadonnées utilisateur incluses, tracking fiable  
**Inconvénient** : Un lien créé à chaque requête (légèrement plus lent)

### Configuration

Les Payment Links sont créés dynamiquement à chaque demande. Aucune configuration supplémentaire nécessaire, juste les Price IDs dans `.env`.

### Avantages
- ✅ Métadonnées utilisateur incluses automatiquement (`user_id`, `plan_type`)
- ✅ Personnalisation par utilisateur
- ✅ Tracking plus précis et fiable
- ✅ Activation automatique via webhook

### Inconvénients
- ⚠️ Un lien créé à chaque requête (légèrement plus lent)
- ⚠️ Plus de requêtes API Stripe

---

## 🔧 Configuration des Webhooks

Les webhooks fonctionnent de la même manière qu'avec Checkout Sessions.

### Événements à écouter :

1. **Developers** > **Webhooks** > **Add endpoint**
2. **Endpoint URL** : `https://votre-domaine.com/api/subscription/webhook`
3. **Events to send** :
   - ✅ `checkout.session.completed` (quand le paiement est complété via Payment Link)
   - ✅ `customer.subscription.created` ⭐ **Principal pour Payment Links**
   - ✅ `customer.subscription.updated`
   - ✅ `customer.subscription.deleted`
   - ✅ `invoice.payment_succeeded`
   - ✅ `invoice.payment_failed`

**Note importante** : Pour les Payment Links, l'événement `customer.subscription.created` est le plus fiable car il contient les métadonnées de l'abonnement.

---

## 🧪 Test en Mode Test

1. Utilisez les clés **Test** de Stripe
2. Créez les Payment Links en mode **Test**
3. Testez le flux complet :
   - Clic sur "Passer Premium"
   - Redirection vers Payment Link
   - Paiement avec carte de test : `4242 4242 4242 4242`
   - Redirection vers `/subscription/success`
   - Vérification de l'activation

### Cartes de Test Stripe

- **Succès** : `4242 4242 4242 4242`
- **Échec** : `4000 0000 0000 0002`
- **3D Secure** : `4000 0025 0000 3155`
- Date d'expiration : N'importe quelle date future
- CVC : N'importe quel 3 chiffres

---

## 🚀 Passage en Production

1. Activez le mode **Live** dans Stripe Dashboard
2. Créez les Payment Links en mode **Live**
3. Mettez à jour les variables d'environnement avec les nouveaux IDs
4. Testez avec une vraie carte (petit montant recommandé)

---

## 📊 Métadonnées et Tracking

### Pour les Payment Links Statiques

Les métadonnées utilisateur ne sont pas incluses automatiquement. Solutions :

1. **Utiliser l'URL de redirection avec paramètres** :
   ```
   /subscription/success?user_id=123&plan_type=premium
   ```

2. **Identifier via l'email** : Stripe associe automatiquement le customer à l'email

3. **Utiliser les webhooks** : Les événements `customer.subscription.created` contiennent les métadonnées

### Pour les Payment Links Dynamiques

Les métadonnées sont incluses automatiquement dans chaque lien créé.

---

## 🔍 Dépannage

### Le lien ne fonctionne pas

- ✅ Vérifiez que le Payment Link ID est correct
- ✅ Vérifiez que vous êtes en mode Test/Production selon votre configuration
- ✅ Vérifiez les logs Stripe Dashboard

### Les webhooks ne sont pas reçus

- ✅ Vérifiez l'URL du webhook dans Stripe Dashboard
- ✅ Vérifiez que le webhook secret est configuré (`STRIPE_WEBHOOK_SECRET`)
- ✅ Vérifiez les logs dans Stripe Dashboard > Webhooks

### L'abonnement n'est pas activé après paiement

- ✅ Vérifiez les logs backend (`Logger::error`)
- ✅ Vérifiez que le webhook est bien reçu
- ✅ Vérifiez que les métadonnées `user_id` et `plan_type` sont présentes

---

## 📝 Comparaison : Payment Links vs Checkout Sessions

| Fonctionnalité | Payment Links | Checkout Sessions |
|----------------|---------------|-------------------|
| Simplicité | ⭐⭐⭐⭐⭐ | ⭐⭐⭐ |
| Personnalisation | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| Réutilisabilité | ⭐⭐⭐⭐⭐ | ⭐⭐ |
| Métadonnées | ⭐⭐⭐ | ⭐⭐⭐⭐⭐ |
| Performance | ⭐⭐⭐⭐ | ⭐⭐⭐⭐⭐ |

**Recommandation** : Utilisez Payment Links statiques pour la simplicité, ou dynamiques si vous avez besoin de métadonnées utilisateur.

---

## ✅ Checklist de Configuration

- [ ] SDK Stripe PHP installé (`composer require stripe/stripe-php`)
- [ ] Clés API Stripe configurées (Test ou Production)
- [ ] Produits et Prices créés dans Stripe
- [ ] Payment Links créés (statiques ou dynamiques)
- [ ] Variables d'environnement configurées
- [ ] Webhook configuré avec les bons événements
- [ ] URL de redirection configurée
- [ ] Testé en mode Test
- [ ] Testé en mode Production (si applicable)

---

**Dernière mise à jour** : Décembre 2025

