# Abonnements & paiement — mémo technique

Ce document résume les composants “abonnements” et “paiement” présents dans le dépôt, ainsi que la configuration minimale nécessaire.

Références :
- `docs/STRATEGIE_MONETISATION_FREEMIUM.md` (plans & droits)
- `docs/REGLES_LIMITATIONS_FREEMIUM.md` (limites + proximité)
- `docs/GUIDE_IMPLEMENTATION_MONETISATION.md` (configuration Stripe)

---

## Backend (PHP)

- `backend/services/SubscriptionService.php` : plans, limites, vérification d’actions.
- `backend/services/PaymentService.php` : Stripe via **Payment Links** + traitement webhook.
- `backend/controllers/SubscriptionController.php` + `backend/routes/subscription.php` : endpoints REST.

---

## Stripe (Payment Links) — variables d’environnement

```env
STRIPE_SECRET_KEY=...
STRIPE_PUBLIC_KEY=...
STRIPE_WEBHOOK_SECRET=...

STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY=https://buy.stripe.com/...
STRIPE_PAYMENT_LINK_PREMIUM_YEARLY=https://buy.stripe.com/...
STRIPE_PAYMENT_LINK_BREEDER_MONTHLY=https://buy.stripe.com/...
```

---

## Endpoints subscription

- `GET /api/subscription`
- `GET /api/subscription/limits`
- `POST /api/subscription/checkout`
- `POST /api/subscription/webhook`
- `POST /api/subscription/cancel`
- `GET /api/subscription/invoices`
- `POST /api/subscription/check-action`


