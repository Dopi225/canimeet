# Offres Freemium & Premium — Référence produit et technique

Ce document décrit **les plans disponibles** et les **droits associés**, tels qu’implémentés dans le backend (contrôle des limites) et utilisés par le frontend.

Il est volontairement factuel et ne détaille pas les mécanismes internes au-delà de ce qui est nécessaire à la maintenance.

---

## Plans

### Plan Gratuit

- **Swipes** : 10 / jour  
- **Likes** : 10 / jour  
- **Messages** : illimités  
- **Animaux** : jusqu’à 2 par compte  
- **Photos** : jusqu’à 3 par animal  
- **Activités** : 1 création / mois  
- **Filtres avancés** : non  
- **Rewind** : non  
- **Voir “Qui m’a liké ?”** : non  
- **Statistiques** : non  

**Proximité dans le matching** (règle appliquée côté matching) :
- Les profils à moins de 30 km ne sont pas affichés de manière standard.
- Un profil “proche” peut apparaître occasionnellement comme aperçu (marqué côté API).

### Plan Premium

- **Swipes** : illimités  
- **Likes** : illimités  
- **Messages** : illimités  
- **Animaux** : jusqu’à 4 par compte  
- **Photos** : jusqu’à 10 par animal  
- **Activités** : 5 créations / mois  
- **Filtres avancés** : oui  
- **Rewind** : 3 / jour  
- **Voir “Qui m’a liké ?”** : oui  
- **Statistiques** : oui  

**Proximité dans le matching** :
- Accès aux profils proches (y compris < 30 km) dans le rayon autorisé.

### Plan Éleveur

Le plan “Éleveur” reprend les droits Premium et augmente certaines limites (ex. nombre d’animaux, photos, activités, rayon).

---

## Référence d’implémentation (backend)

- **Contrôle des droits et limites** : `backend/services/SubscriptionService.php`
- **Application des règles de proximité dans le matching** : `backend/services/MatchingService.php`
  - Minimum “gratuit” : 30 km (avec aperçu proche occasionnel).

---

## Paiement (Stripe) — intégration

Le backend expose des endpoints subscription et une intégration Stripe basée sur **Payment Links** (sans SDK Stripe côté serveur).

Points clés :
- L’application ne stocke pas de données de carte bancaire.
- Les URLs des Payment Links sont configurées via variables d’environnement.
- Les webhooks Stripe actualisent l’état d’abonnement côté base de données.

Fichiers principaux :
- `backend/controllers/SubscriptionController.php`
- `backend/services/PaymentService.php`
- `backend/routes/subscription.php`

---

## Notes opérationnelles

- **Annulation** : le backend marque l’abonnement comme `cancelled` côté base de données. Les contrôles “abonnement actif” considèrent `active` / `trial` uniquement.
- **Essai gratuit** : si un essai existe, il dépend de la configuration de l’offre/paiement (pas de promesse par défaut).

