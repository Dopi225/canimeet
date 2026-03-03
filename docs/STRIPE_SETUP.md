# Stripe : branchement et test du webhook

## 1. Où sont utilisées les variables dans le backend

| Variable | Fichier | Usage |
|----------|---------|--------|
| `STRIPE_SECRET_KEY` | `backend/services/PaymentService.php` | Constructeur (clé secrète Stripe). Requise si tu utilises le SDK plus tard. |
| `STRIPE_PUBLIC_KEY` | `backend/services/PaymentService.php` | Clé publique (ex. pour afficher des éléments Stripe côté front). |
| `STRIPE_WEBHOOK_SECRET` | `backend/services/PaymentService.php` | `handleWebhook()` : vérification de signature (recommandé avec SDK). |
| `STRIPE_PAYMENT_LINK_PREMIUM_MONTHLY` | `PaymentService::getPaymentLinkUrl()` | URL du Payment Link mensuel (4,99 €/mois). |
| `STRIPE_PAYMENT_LINK_PREMIUM_YEARLY` | `PaymentService::getPaymentLinkUrl()` | URL du Payment Link annuel (49,99 €/an). |
| `STRIPE_PRICE_PREMIUM_MONTHLY` | `PaymentService::handleSubscriptionUpdated()` | Price ID pour reconnaître le plan « premium » mensuel dans le webhook. |
| `STRIPE_PRICE_PREMIUM_YEARLY` | `PaymentService::handleSubscriptionUpdated()` | Price ID pour reconnaître le plan « premium » annuel. |

Le contrôleur qui appelle le service : **`backend/controllers/SubscriptionController.php`**
- `createCheckoutSession()` : renvoie l’URL du Payment Link (sans auth côté Stripe, l’utilisateur paie puis est reconnu par email).
- `webhook()` : reçoit les événements Stripe (POST sans auth ; Stripe envoie la signature dans le header `Stripe-Signature`).

La route du webhook doit être **sans authentification** (Stripe n’envoie pas de Bearer token). La sécurité repose sur :
- la **whitelist IP** Stripe dans `PaymentService::validateWebhookSource()` ;
- optionnel : **`STRIPE_WEBHOOK_SECRET`** pour vérifier la signature (recommandé en production) ;
- optionnel : **`STRIPE_WEBHOOK_TOKEN`** si tu veux un token personnalisé en plus.

---

## 2. Associer l’abonnement à l’utilisateur (email)

Avec des **Payment Links sans métadonnées**, l’utilisateur est identifié par l’**email** du customer Stripe. Dans `handleSubscriptionUpdated()` le code :
1. Lit `subscription->customer` (souvent un ID uniquement).
2. Si le customer est « expansé » (objet avec `email`), il utilise `customer->email`.
3. Sinon il utilise `subscription->customer_email` si présent.
4. Il fait ensuite `SELECT id FROM users WHERE email = ?` pour obtenir le `user_id` INWOOF.

Pour que l’email soit présent dans le payload du webhook, deux options :

- **Option A – Expand dans l’URL du webhook**  
  Dans le Dashboard Stripe : Développeurs > Webhooks > [votre endpoint] > « Détails ».  
  Certains dashboards permettent d’ajouter des paramètres d’expand. Sinon, à la création de l’endpoint, utiliser une URL du type :
  ```text
  https://votre-domaine.com/api/subscription/webhook?expand[]=data.object.customer
  ```
  (à confirmer selon la doc Stripe pour les webhooks.)

- **Option B – Événement `checkout.session.completed`**  
  L’événement `checkout.session.completed` contient `customer_email`. Le code actuel active surtout l’abonnement dans `customer.subscription.created` / `updated`. Si tu veux t’appuyer sur la session, il faudrait dans `handleWebhook` traiter aussi `checkout.session.completed` et récupérer `customer_email` pour créer/mettre à jour l’abonnement (ou laisser le flux actuel et s’assurer que l’objet subscription reçu contient bien l’email, via l’expand).

En production, **indique clairement** à l’utilisateur d’utiliser **l’email de son compte INWOOF** lors du paiement Stripe.

---

## 3. Tester le webhook en local avec Stripe CLI

En local, Stripe ne peut pas appeler `http://localhost/...`. La solution est d’utiliser **Stripe CLI** pour faire un tunnel.

### Installation (Windows)

1. Télécharger Stripe CLI : https://github.com/stripe/stripe-cli/releases  
2. Ou avec Scoop : `scoop install stripe`

### Connexion

```bash
stripe login
```

(Ouvre le navigateur pour lier ton compte Stripe.)

### Tunnel vers ton backend local

Supposons que ton API tourne sur `http://localhost:8000` (ou le port de ton backend PHP). Par exemple :

```bash
stripe listen --forward-to http://localhost:8000/api/subscription/webhook
```

Ou si ton backend est servi via XAMPP sur le port 80 :

```bash
stripe listen --forward-to http://localhost/api/subscription/webhook
```

La CLI affiche un **webhook signing secret** temporaire, du type `whsec_xxxxx`. **Utilise-le uniquement pour ce tunnel.**

### Utiliser le secret temporaire en local

Dans ton `.env` (ou `.env.dev`) utilisé en local, mets :

```env
STRIPE_WEBHOOK_SECRET=whsec_xxxxx
```

(Remplace `whsec_xxxxx` par la valeur affichée par `stripe listen`.)

Ensuite, déclenche un paiement test (carte `4242 4242 4242 4242`) en passant par ton app : création de session checkout → redirection vers le Payment Link → paiement. Le webhook sera envoyé par la CLI à ton `localhost` et ton backend pourra activer l’abonnement si l’email correspond à un utilisateur en base.

### Déclencher un événement à la main (optionnel)

Pour tester sans faire un vrai paiement :

```bash
stripe trigger customer.subscription.created
```

Tu peux aussi cibler d’autres événements (ex. `invoice.payment_succeeded`). Le payload sera générique ; pour un test réaliste (association par email), un vrai checkout test est préférable.

---

## 4. Récap

- **Variables** : tout est documenté dans `.env.example` (section Backend / Stripe). À renseigner dans le `.env` réel (racine ou backend selon ton chargement).
- **Branchement** : `PaymentService` et `SubscriptionController` utilisent déjà ces variables ; il suffit de les remplir.
- **Webhook** : route `POST /api/subscription/webhook` sans auth ; sécurisation par IP Stripe + optionnellement `STRIPE_WEBHOOK_SECRET` et `STRIPE_WEBHOOK_TOKEN`.
- **Email** : l’abonnement est associé au compte INWOOF via l’email du customer Stripe ; configure l’expand ou vérifie que `customer_email` est bien présent dans les événements que tu traites.
- **Test local** : `stripe listen --forward-to http://.../api/subscription/webhook` et utiliser le `whsec_...` affiché dans `STRIPE_WEBHOOK_SECRET` pour cette session.
