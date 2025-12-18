# Guide technique — Abonnements & Stripe (Payment Links)

Ce guide décrit l’intégration telle qu’elle est présente dans le dépôt : **Stripe via Payment Links**, sans SDK côté serveur.

---

## 1) Base de données

Appliquer la migration :
- `database/migrations/004_add_subscriptions.sql`

Elle crée notamment : `subscriptions`, `subscription_limits`, `invoices` (et `boosts`, table présente mais non requise pour le fonctionnement standard des abonnements).

---

## 2) Backend : endpoints & services

Fichiers :
- `backend/services/SubscriptionService.php`
- `backend/services/PaymentService.php`
- `backend/controllers/SubscriptionController.php`
- `backend/routes/subscription.php`

Endpoints principaux :
- `GET /api/subscription`
- `GET /api/subscription/limits`
- `POST /api/subscription/checkout`
- `POST /api/subscription/webhook`
- `POST /api/subscription/cancel`
- `GET /api/subscription/invoices`

---

## 3) Configuration Stripe (Payment Links)

### Variables d’environnement

```env
STRIPE_SECRET_KEY=...
STRIPE_PUBLIC_KEY=...
STRIPE_WEBHOOK_SECRET=...

STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=https://buy.stripe.com/...
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=https://buy.stripe.com/...
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=https://buy.stripe.com/...
```

### Webhooks

Le service traite notamment :
- `checkout.session.completed`
- `customer.subscription.created`
- `customer.subscription.updated`
- `customer.subscription.deleted`
- `invoice.payment_succeeded`
- `invoice.payment_failed`

Note : sans SDK Stripe côté serveur, la vérification de signature n’est pas réalisée ; l’environnement doit être configuré de manière à réduire ce risque (contrôle d’accès réseau, secret d’application, etc.).

---

## 4) Vérifications recommandées

- `POST /api/subscription/checkout` retourne bien une `checkout_url` valide (Payment Link).
- Le webhook met à jour `subscriptions` (plan, statut, dates si disponibles) et invalide le cache applicatif.
- `GET /api/subscription` et `GET /api/subscription/limits` reflètent le plan en cours et les limites attendues.

