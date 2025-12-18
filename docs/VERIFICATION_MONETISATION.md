# Vérification — Abonnements, limites et paiement

Cette checklist sert à valider que le module “abonnements” est cohérent (backend + frontend), et que l’intégration Stripe est correctement configurée lorsque le paiement est activé.

Références :
- `docs/STRATEGIE_MONETISATION_FREEMIUM.md`
- `docs/REGLES_LIMITATIONS_FREEMIUM.md`

---

## Backend (PHP)

### Fichiers
- [ ] `backend/services/SubscriptionService.php` (plans, limites, `checkAction`, `getLimits`)
- [ ] `backend/services/PaymentService.php` (Payment Links + webhook)
- [ ] `backend/controllers/SubscriptionController.php`
- [ ] `backend/routes/subscription.php`

### Endpoints
- [ ] `GET /api/subscription`
- [ ] `GET /api/subscription/limits`
- [ ] `POST /api/subscription/checkout`
- [ ] `POST /api/subscription/webhook`
- [ ] `POST /api/subscription/cancel`
- [ ] `GET /api/subscription/invoices`
- [ ] `POST /api/subscription/check-action`

---

## Frontend (React)

### Parcours à valider
- [ ] Page abonnement : affichage du plan courant et des limites
- [ ] Gestion des erreurs de limite (ex. 429 / 403) : affichage cohérent et non bloquant
- [ ] Pages d’aide / FAQ : aucune promesse non garantie (ex. essai gratuit), prix cohérents avec l’offre

---

## Stripe (Payment Links)

### Variables d’environnement
- [ ] `STRIPE_SECRET_KEY`
- [ ] `STRIPE_PUBLIC_KEY`
- [ ] `STRIPE_WEBHOOK_SECRET`
- [ ] `STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY`
- [ ] `STRIPE_PAYMENT_LINK_PREMIUM_YEARLY`
- [ ] `STRIPE_PAYMENT_LINK_BREEDER_MONTHLY`

### Webhooks
- [ ] Réception du payload et traitement sans erreur
- [ ] Mise à jour d’abonnement : statut, plan, dates (si disponibles dans l’événement)
- [ ] Création de facture en base (si activée par les événements factures)

