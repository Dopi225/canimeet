# 🚀 Système de Matching Intelligent - Documentation

**Branche:** `feature/vector-safe-rollout`  
**Version:** 1.0  
**Date:** 2025-12-03

---

## 📋 Vue d'Ensemble

Ce système améliore le matching existant avec :
- **Intelligence vectorielle** : Matching sémantique via embeddings
- **Instantanéité** : Affichage immédiat du prochain profil après like/pass
- **Sécurité** : Rollout progressif avec fallback automatique

---

## 🏗️ Architecture

### Composants Principaux

1. **EmbeddingService** : Génère embeddings depuis images + texte
2. **VectorDBService** : Recherche vectorielle (Milvus) avec fallback
3. **RankerService** : Scoring hybride (ML + heuristique)
4. **HotdeckService** : Cache de decks pré-calculés
5. **EventOutboxService** : Atomicité DB + événements

### Flux de Données

```
User Like/Pass
    ↓
LikeController (transaction DB)
    ↓
EventOutbox (atomicité)
    ↓
Worker (traitement asynchrone)
    ↓
RealtimeService (notifications)
```

### Matching Flow

```
Request Potential Matches
    ↓
Feature Flag Check (canary)
    ↓
Vector DB Available?
    ├─ OUI → Vector Search → Ranker → Results
    └─ NON → Heuristic Fallback → Results
```

---

## 🚀 Installation & Configuration

### 1. Migrations Base de Données

```bash
# Exécuter toutes les migrations
php database/migrate_all.php

# Ou manuellement
mysql -u user -p database < database/migrations/001_add_embedding_v2.sql
mysql -u user -p database < database/migrations/002_add_event_outbox.sql
mysql -u user -p database < database/migrations/003_add_indexes_embeddings.sql
```

### 2. Configuration

Ajouter dans `backend/config/config.php` :

```php
'milvus' => [
    'host' => $_ENV['MILVUS_HOST'] ?? 'localhost',
    'port' => $_ENV['MILVUS_PORT'] ?? 19530,
],
'features' => [
    'vector_matching_enabled' => filter_var($_ENV['VECTOR_MATCHING_ENABLED'] ?? false, FILTER_VALIDATE_BOOLEAN),
    'vector_matching_canary_percent' => (int)($_ENV['VECTOR_MATCHING_CANARY_PERCENT'] ?? 0),
],
```

### 3. Backfill Embeddings

```bash
# Backfill pour tous les pets
php database/scripts/backfill_embeddings.php

# Avec options
php database/scripts/backfill_embeddings.php --batch-size=50 --limit=1000

# Dry run (test)
php database/scripts/backfill_embeddings.php --dry-run
```

### 4. Worker Event Outbox

Créer un cron job ou worker pour traiter les événements :

```bash
# Toutes les 5 secondes
*/5 * * * * php backend/workers/process_outbox.php
```

Ou créer un worker continu :

```php
// backend/workers/process_outbox.php
<?php
require_once __DIR__ . '/../services/EventOutboxService.php';

while (true) {
    EventOutboxService::processPending(50);
    sleep(5);
}
```

---

## 🔧 Utilisation

### Backend

#### Endpoint Prefetch

```http
GET /api/matches/potential/prefetch?limit=20&buffer=10
```

**Response:**
```json
{
  "success": true,
  "data": {
    "data": [...profils...],
    "source": "hotdeck",
    "has_more": true
  }
}
```

#### Générer Embedding

```php
require_once 'backend/services/EmbeddingService.php';

$embedding = EmbeddingService::generateForPet($petId);
```

#### Recherche Vectorielle

```php
require_once 'backend/services/VectorDBService.php';

$results = VectorDBService::searchSimilar($embedding, 20, $excludeIds);
```

### Frontend

#### Hook useHotdeckPrefetch

```javascript
import { useHotdeckPrefetch } from '@/hooks/useHotdeckPrefetch'

const { profiles, getNextProfile, removeFromBuffer } = useHotdeckPrefetch(petId, {
  limit: 20,
  buffer: 10,
})

// Après like/pass
const nextProfile = getNextProfile(currentPetId)
removeFromBuffer(currentPetId)
```

---

## 🧪 Tests

### Tests Unitaires

```bash
# PHPUnit (à configurer)
vendor/bin/phpunit backend/tests/unit/
```

### Tests d'Intégration

```bash
# Avec TestContainers
vendor/bin/phpunit backend/tests/integration/
```

### Tests E2E

```bash
# Playwright
npm run test:e2e
```

### Load Tests

```bash
# k6
k6 run tests/load/k6/matching-load.js
```

---

## 📊 Monitoring

### Métriques Prometheus

- `matching_requests_total` : Nombre total de requêtes
- `matching_latency_seconds` : Latence des requêtes
- `matching_fallback_total` : Nombre de fallbacks
- `vector_db_available` : Disponibilité vector DB

### Dashboards Grafana

Voir `grafana/dashboards/matching.json`

### Logs

Tous les logs sont structurés avec contexte :
- `pet_id`
- `user_id`
- `error`
- `source` (vector/heuristic)

---

## 🔄 Canary Rollout

### Activer Canary

```bash
# 1% du traffic
export VECTOR_MATCHING_CANARY_PERCENT=1

# 5%
export VECTOR_MATCHING_CANARY_PERCENT=5

# 25%
export VECTOR_MATCHING_CANARY_PERCENT=25

# 100%
export VECTOR_MATCHING_CANARY_PERCENT=100
```

### Rollback

```bash
# Désactiver complètement
export VECTOR_MATCHING_CANARY_PERCENT=0
```

---

## 🐛 Troubleshooting

### Embeddings non générés

```bash
# Vérifier les pets sans embedding
SELECT COUNT(*) FROM pets WHERE is_active = 1 AND embedding_v2 IS NULL;

# Relancer backfill
php database/scripts/backfill_embeddings.php
```

### Event Outbox bloqué

```bash
# Vérifier événements en attente
SELECT COUNT(*) FROM event_outbox WHERE status = 'pending';

# Retry manuel
php -r "require 'backend/services/EventOutboxService.php'; EventOutboxService::retryFailed();"
```

### Vector DB indisponible

Le système bascule automatiquement vers l'heuristique. Vérifier :
- Connexion Milvus
- Collection créée
- Embeddings upsertés

---

## 📝 Runbook de Rollback

### Rollback Complet

1. **Désactiver feature flag**
   ```bash
   export VECTOR_MATCHING_CANARY_PERCENT=0
   ```

2. **Vérifier métriques**
   - Taux d'erreur < 0.1%
   - Latence p95 < 200ms

3. **Rollback DB (si nécessaire)**
   ```sql
   -- Les colonnes sont nullable, pas de rollback nécessaire
   -- Mais on peut supprimer si besoin :
   ALTER TABLE pets DROP COLUMN embedding_v2;
   DROP TABLE event_outbox;
   ```

### Rollback Partiel

Si seulement le vector DB pose problème :
- Le fallback automatique s'active
- Pas d'action nécessaire

---

## 🔒 Sécurité

### Contraintes Respectées

✅ **Pas de changement pour 100% du traffic** : Canary progressif  
✅ **Migrations non bloquantes** : Colonnes nullable  
✅ **Fallback toujours disponible** : Heuristique en backup  
✅ **Gate CI** : Tests obligatoires avant déploiement

### Idempotence

- Likes : Gestion duplicate key
- Embeddings : Vérification avant génération
- Event Outbox : Retry automatique

---

## 📈 Métriques de Succès

### Performance
- ✅ Latence p95 < 200ms
- ✅ Latence p99 < 500ms
- ✅ Throughput > 1000 req/s

### Qualité
- ✅ Taux d'erreur < 0.1%
- ✅ Disponibilité > 99.9%

### Expérience Utilisateur
- ✅ Temps chargement prochain profil < 100ms
- ✅ Affichage instantané après like/pass

---

## 📚 Références

- [Rapport d'Audit](audit_report.md)
- [Plan d'Exécution](EXECUTION_PLAN.md)
- [Documentation API](docs/API_DOCUMENTATION.md)

---

## 🤝 Support

Pour toute question ou problème :
1. Vérifier les logs : `backend/logs/`
2. Consulter les métriques Grafana
3. Vérifier le statut des services

---

**Dernière mise à jour :** 2025-12-03

