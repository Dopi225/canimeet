# Règles Freemium / Premium — Référence technique

Ce document est un **repère de maintenance**. Les valeurs ci-dessous doivent refléter l’implémentation réelle dans :

- `backend/services/SubscriptionService.php` (limites et messages)
- `backend/services/MatchingService.php` (règles de proximité dans le matching)

---

## Limites par plan (backend)

### Gratuit

| Domaine | Valeur |
|---|---|
| Swipes | 10 / jour |
| Likes | 10 / jour |
| Messages | Illimités |
| Photos | 3 / animal |
| Animaux | 2 / compte |
| Activités (création) | 1 / semaine |
| Rewind | 0 / jour |
| Filtres avancés | Non |
| Voir “Qui m’a liké ?” | Non |
| Statistiques | Non |

### Premium

| Domaine | Valeur |
|---|---|
| Swipes | Illimités |
| Likes | Illimités |
| Messages | Illimités |
| Photos | 10 / animal |
| Animaux | 4 / compte |
| Activités (création) | 5 / mois |
| Rewind | 3 / jour |
| Filtres avancés | Oui |
| Voir “Qui m’a liké ?” | Oui |
| Statistiques | Oui |

### Éleveur

| Domaine | Valeur |
|---|---|
| Swipes / likes / messages | Illimités |
| Photos | 20 / animal |
| Animaux | 10 / compte |
| Activités (création) | Illimité |
| Rewind | 10 / jour |
| Filtres avancés / “Qui m’a liké ?” / stats | Oui |

---

## Règles de proximité dans le matching

Ces règles sont appliquées dans `MatchingService` lors du post-traitement des profils :

- **Gratuit** : les profils à moins de 30 km ne sont pas affichés de manière standard ; un profil proche peut apparaître ponctuellement comme aperçu (champ `is_nearby_teaser` + métadonnée `has_nearby_teaser`).
- **Premium / Éleveur** : accès aux profils proches dans le rayon autorisé.

---

## API : vérification d’action

Le backend expose un endpoint utilitaire :

- `POST /api/subscription/check-action`

Il s’appuie sur `SubscriptionService::checkAction(...)` et peut renvoyer un refus avec un message structuré (incluant éventuellement une suggestion d’upgrade).

---

## Frontend : affichage standard des erreurs de limite

Le composant `src/components/Subscription/LimitError.jsx` affiche :

- le message utilisateur (`error.message`)
- une précision (`error.upgrade_message`) si disponible
- un CTA vers la page abonnement si `upgradeAction` est fourni


