# Implémentation — Abonnements & paiement (référence)

Ce document liste les éléments du module abonnements présents dans le dépôt et renvoie vers les documents de référence maintenus.

---

## Références à maintenir

- `docs/STRATEGIE_MONETISATION_FREEMIUM.md` : plans & droits (référence produit/tech)
- `docs/REGLES_LIMITATIONS_FREEMIUM.md` : limites et règles de proximité
- `docs/GUIDE_IMPLEMENTATION_MONETISATION.md` : configuration Stripe (Payment Links) et endpoints

---

## Fichiers principaux

### Backend
- `database/migrations/004_add_subscriptions.sql`
- `backend/services/SubscriptionService.php`
- `backend/services/PaymentService.php`
- `backend/controllers/SubscriptionController.php`
- `backend/routes/subscription.php`

### Frontend
- `src/pages/Subscription/`
- `src/components/Subscription/`
- `src/pages/Tarifs/`
- `src/pages/Help/`

