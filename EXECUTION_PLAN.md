# Notes techniques — Système de matching (cache, compatibilité, moteur vectoriel optionnel)

Ce document décrit **ce qui existe dans le codebase** et comment le paramétrer/maintenir. Il ne constitue pas un plan de déploiement ni une feuille de route.

---

## Objectifs techniques

- **Matching compréhensible et maintenable** : règles explicites (proximité, compatibilité), API stable.
- **Réactivité** : cache côté backend et préchargement côté frontend pour réduire la latence perçue.
- **Résilience** : fallback automatique si un composant optionnel (moteur vectoriel) n’est pas disponible.

---

## Composants (backend)

- **`backend/services/MatchingService.php`** : sélection des profils candidats, calcul de compatibilité, post-traitement (proximité, tri final).
- **`backend/services/HotdeckService.php`** (si activé) : préparation / cache de listes de profils.
- **`backend/services/EventOutboxService.php`** + `backend/workers/process_outbox.php` : traitement asynchrone d’événements (selon configuration).
- **Moteur vectoriel (optionnel)** :
  - `backend/services/EmbeddingService.php`
  - `backend/services/VectorDBService.php`
  - `backend/services/RankerService.php`
  - Utilisé via `MatchingService::findPotentialMatchesV2(...)` avec fallback vers la méthode heuristique.

---

## Base de données : migrations & scripts

Les migrations et scripts associés sont présents dans `database/`.

### Exécuter les migrations

```bash
php database/migrate_all.php
```

Ou manuellement (selon votre environnement) :

```bash
mysql -u user -p database < database/migrations/001_add_embedding_v2.sql
mysql -u user -p database < database/migrations/002_add_event_outbox.sql
mysql -u user -p database < database/migrations/003_add_indexes_embeddings.sql
```

### Backfill des embeddings (si moteur vectoriel utilisé)

```bash
php database/scripts/backfill_embeddings.php
```

---

## Configuration (backend)

La configuration est centralisée dans `backend/config/config.php` (et ses exemples).

### Activation du moteur vectoriel (optionnel)

Les clés suivantes sont utilisées par le code :

- `VECTOR_MATCHING_ENABLED` : active/désactive le chemin vectoriel.
- `VECTOR_MATCHING_CANARY_PERCENT` : permet de limiter l’activation à une fraction des requêtes (utile pour tests contrôlés et observation).

---

## Worker outbox (si utilisé)

Le worker présent dans le dépôt :

- `backend/workers/process_outbox.php`

Peut être exécuté via cron ou en tâche de fond selon votre environnement.

---

## Points de contrôle

- **Stabilité fonctionnelle** : le matching doit continuer à fonctionner si le moteur vectoriel est désactivé ou indisponible.
- **Cohérence des règles “proximité vs Premium”** : les règles sont appliquées lors du post-traitement final dans `MatchingService`.
- **Observabilité minimale** : logs d’erreurs pertinents côté backend, et vérification des endpoints critiques.


