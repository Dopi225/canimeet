# Documentation technique — Matching (moteur vectoriel optionnel)

Ce document décrit les composants de matching présents dans le dépôt et leurs points de configuration. Les détails d’implémentation internes (pondérations exactes, heuristiques détaillées) restent volontairement abstraits.

---

## Vue d’ensemble

Le matching combine :

- **Proximité géographique** (calcul de distance côté backend).
- **Compatibilité** (score calculé à partir des informations d’animal et des préférences).
- **Optimisations de latence** (cache et préchargement de profils).
- **Moteur vectoriel (optionnel)** avec fallback automatique vers la méthode heuristique.

---

## Architecture (composants)

- **`backend/services/MatchingService.php`** : sélection des profils, score, tri final, règles de proximité.
- **Prefetch (réduction de latence côté client)** :
  - route : `GET /api/matches/potential/prefetch`
  - contrôleur : `MatchController@getPotentialMatchesPrefetch`
- **Moteur vectoriel (optionnel)** :
  - `backend/services/EmbeddingService.php`
  - `backend/services/VectorDBService.php`
  - `backend/services/RankerService.php`

---

## Base de données (si moteur vectoriel utilisé)

Appliquer les migrations associées (voir `database/migrations/`) :

```bash
php database/migrate_all.php
```

Backfill des embeddings (si requis) :

```bash
php database/scripts/backfill_embeddings.php
```

---

## Configuration (backend)

Les clés suivantes sont consommées par le backend (via configuration) :

- `VECTOR_MATCHING_ENABLED` : active/désactive le chemin vectoriel.
- `VECTOR_MATCHING_CANARY_PERCENT` : limite l’activation à une fraction des requêtes (utile pour tests contrôlés).

---

## Résilience (fallback)

Lorsque le moteur vectoriel est activé mais indisponible, ou qu’un profil ne dispose pas des données nécessaires (ex. embedding absent), le backend revient automatiquement à la méthode heuristique.


