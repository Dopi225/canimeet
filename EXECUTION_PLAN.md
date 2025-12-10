# 📋 Plan d'Exécution - Système de Matching Intelligent

**Branche:** `feature/vector-safe-rollout`  
**Objectif:** Amélioration incrémentale et sécurisée du système de matching

---

## 🎯 Vue d'Ensemble

Ce plan suit une approche **incrémentale** et **non intrusive** :
1. Préparation (migrations DB, infrastructure)
2. Services de base (embeddings, vector DB, hotdeck)
3. Intégration progressive (event outbox, prefetch)
4. Tests et observability
5. Canary rollout

---

## Phase 1: Préparation (Sécurité) ⚠️

### 1.1 Créer la branche
```bash
git checkout -b feature/vector-safe-rollout
```

### 1.2 Migrations Base de Données

#### Migration 1: Ajouter colonne `embedding_v2`
**Fichier:** `database/migrations/001_add_embedding_v2.sql`

```sql
-- Migration non bloquante: colonne nullable
ALTER TABLE pets 
ADD COLUMN embedding_v2 JSON NULL COMMENT 'Embedding vectoriel (format JSON array)',
ADD INDEX idx_embedding_v2_exists (id) WHERE embedding_v2 IS NOT NULL;
```

**Validation:**
- [ ] Colonne créée (nullable)
- [ ] Index créé
- [ ] Pas de lock sur table
- [ ] Rollback possible

#### Migration 2: Table Event Outbox
**Fichier:** `database/migrations/002_add_event_outbox.sql`

```sql
CREATE TABLE IF NOT EXISTS event_outbox (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    event_type VARCHAR(100) NOT NULL COMMENT 'like, match, pass',
    aggregate_id VARCHAR(255) NOT NULL COMMENT 'pet_id ou match_id',
    payload JSON NOT NULL,
    status ENUM('pending', 'processing', 'completed', 'failed') DEFAULT 'pending',
    retry_count INT DEFAULT 0,
    error_message TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    processed_at TIMESTAMP NULL,
    INDEX idx_status_created (status, created_at),
    INDEX idx_aggregate (aggregate_id, event_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
```

**Validation:**
- [ ] Table créée
- [ ] Index créés
- [ ] Pas d'impact sur tables existantes

#### Migration 3: Index pour embeddings
**Fichier:** `database/migrations/003_add_indexes_embeddings.sql`

```sql
-- Index pour requêtes avec embeddings
ALTER TABLE pets 
ADD INDEX idx_embedding_active (is_active, is_matching_active) 
WHERE embedding_v2 IS NOT NULL;
```

### 1.3 Script de Backfill Embeddings
**Fichier:** `database/scripts/backfill_embeddings.php`

- Script idempotent (peut être relancé)
- Traite par batch (100 pets à la fois)
- Logs détaillés
- Peut être interrompu et repris

**Validation:**
- [ ] Script idempotent
- [ ] Pas de doublons
- [ ] Logs clairs

---

## Phase 2: Infrastructure 🏗️

### 2.1 Docker Compose pour Dev
**Fichier:** `docker-compose.dev.yml`

Services:
- Redis (hotdeck cache)
- Milvus (vector DB)
- Prometheus (metrics)
- Grafana (dashboards)
- OpenTelemetry Collector

**Validation:**
- [ ] Tous les services démarrent
- [ ] Connexions fonctionnelles
- [ ] Health checks OK

### 2.2 Configuration Environnement
**Fichier:** `backend/config/config.php.example` (mise à jour)

Variables à ajouter:
```php
'redis' => [
    'host' => $_ENV['REDIS_HOST'] ?? 'localhost',
    'port' => $_ENV['REDIS_PORT'] ?? 6379,
],
'milvus' => [
    'host' => $_ENV['MILVUS_HOST'] ?? 'localhost',
    'port' => $_ENV['MILVUS_PORT'] ?? 19530,
],
'features' => [
    'vector_matching_enabled' => filter_var($_ENV['VECTOR_MATCHING_ENABLED'] ?? false, FILTER_VALIDATE_BOOLEAN),
    'vector_matching_canary_percent' => (int)($_ENV['VECTOR_MATCHING_CANARY_PERCENT'] ?? 0),
],
```

---

## Phase 3: Services de Base 🔧

### 3.1 Embedding Service
**Fichier:** `backend/services/EmbeddingService.php`

**Responsabilités:**
- Générer embeddings depuis images + texte
- Utiliser modèle ONNX (CLIP ou équivalent)
- Cache des embeddings générés

**Endpoints:**
- `POST /api/embeddings/generate` (pour un pet)
- `POST /api/embeddings/batch` (pour plusieurs pets)

**Validation:**
- [ ] Embeddings générés correctement
- [ ] Format JSON array
- [ ] Cache fonctionnel

### 3.2 Vector DB Service
**Fichier:** `backend/services/VectorDBService.php`

**Responsabilités:**
- Connexion à Milvus
- Upsert embeddings
- Query HNSW (similarity search)
- Gestion des erreurs (fallback)

**Méthodes:**
- `upsertEmbedding($petId, $embedding)`
- `searchSimilar($embedding, $limit, $excludeIds)`
- `isAvailable()` (health check)

**Validation:**
- [ ] Connexion Milvus OK
- [ ] Upsert fonctionne
- [ ] Query retourne résultats pertinents
- [ ] Fallback si indisponible

### 3.3 Hotdeck Service
**Fichier:** `backend/services/HotdeckService.php`

**Responsabilités:**
- Générer hotdeck pour un user_id
- Stocker dans Redis (TTL 5 minutes)
- Invalidation automatique après like/pass

**Structure Redis:**
```
hotdeck:{user_id} -> JSON array de pet_ids
```

**Méthodes:**
- `generateHotdeck($userId, $petId, $limit = 20)`
- `getHotdeck($userId)`
- `invalidateHotdeck($userId)`

**Validation:**
- [ ] Hotdeck généré
- [ ] Stockage Redis OK
- [ ] Invalidation fonctionne

### 3.4 Ranker Service
**Fichier:** `backend/services/RankerService.php`

**Responsabilités:**
- Scoring batch de candidats
- Modèle ML simple (peut être amélioré plus tard)
- Fallback vers heuristique si indisponible

**Méthodes:**
- `scoreBatch($petId, $candidates)`
- `trainModel($dataset)` (pour plus tard)

**Validation:**
- [ ] Scoring fonctionne
- [ ] Fallback automatique

### 3.5 Event Outbox Service
**Fichier:** `backend/services/EventOutboxService.php`

**Responsabilités:**
- Écrire événements dans outbox
- Traitement asynchrone (worker)
- Retry automatique en cas d'échec

**Méthodes:**
- `publish($eventType, $aggregateId, $payload)`
- `processPending()` (worker)
- `retryFailed()`

**Validation:**
- [ ] Événements écrits
- [ ] Traitement asynchrone OK
- [ ] Retry fonctionne

---

## Phase 4: Intégration Progressive 🔄

### 4.1 Event Outbox dans LikeController
**Fichier:** `backend/controllers/LikeController.php`

**Modifications:**
1. Après écriture DB du like, écrire dans outbox
2. Transaction DB + outbox (atomicité)
3. Worker traite outbox en arrière-plan

**Code:**
```php
// Dans LikeController::like()
$this->db->beginTransaction();
try {
    // ... écriture like existante ...
    
    // Écrire dans outbox (même transaction)
    EventOutboxService::publish('like', $fromPet['id'], [
        'from_pet_id' => $fromPet['id'],
        'to_pet_id' => $toPetId,
        'is_liked' => $data['is_liked'] ?? true,
    ]);
    
    $this->db->commit();
} catch (Exception $e) {
    $this->db->rollBack();
    throw $e;
}
```

**Validation:**
- [ ] Atomicité garantie
- [ ] Pas de régression
- [ ] Tests passants

### 4.2 Idempotence dans LikeController
**Fichier:** `backend/controllers/LikeController.php`

**Modifications:**
- Gérer erreur duplicate key gracieusement
- Retourner like existant si déjà présent

**Code:**
```php
try {
    $this->db->query(
        "INSERT INTO likes (...) VALUES (...)",
        [...]
    );
} catch (PDOException $e) {
    if ($e->getCode() === '23000') { // Duplicate key
        // Récupérer le like existant
        $existingLike = $this->db->fetchOne(...);
        return Response::success(['idempotent' => true, ...]);
    }
    throw $e;
}
```

### 4.3 Endpoint Prefetch Deck N+M
**Fichier:** `backend/controllers/MatchController.php`

**Nouveau endpoint:**
- `GET /matches/potential/prefetch?limit=20&buffer=10`

**Logique:**
1. Récupérer hotdeck depuis Redis
2. Si pas de hotdeck, générer et stocker
3. Retourner `limit + buffer` profils
4. Client garde buffer en mémoire

**Validation:**
- [ ] Endpoint fonctionne
- [ ] Hotdeck utilisé
- [ ] Buffer retourné

### 4.4 Frontend Prefetch
**Fichier:** `src/pages/Matching/Matching.jsx`

**Modifications:**
1. Appel prefetch au chargement
2. Buffer de N+M profils en mémoire
3. Affichage instantané après like/pass

**Code:**
```javascript
const { data: prefetchData } = useQuery({
  queryKey: ['matches', 'prefetch', petId],
  queryFn: () => api.get('/matches/potential/prefetch?limit=20&buffer=10'),
  staleTime: 30000,
});

// Buffer en mémoire
const [profileBuffer, setProfileBuffer] = useState([]);

// Après like/pass, retirer du buffer et afficher suivant
```

**Validation:**
- [ ] Prefetch fonctionne
- [ ] Affichage instantané
- [ ] Pas de régression UX

### 4.5 Vector Matching avec Fallback
**Fichier:** `backend/services/MatchingService.php`

**Nouvelle méthode:**
- `findPotentialMatchesV2($petId, $limit, $offset)` (avec vector DB)
- Conserver `findPotentialMatches()` comme fallback

**Logique:**
```php
public function findPotentialMatchesV2($petId, $limit, $offset) {
    // Feature flag canary
    if (!$this->shouldUseVectorMatching($petId)) {
        return $this->findPotentialMatches($petId, $limit, $offset);
    }
    
    try {
        // Récupérer embedding du pet
        $pet = $this->db->fetchOne("SELECT embedding_v2 FROM pets WHERE id = ?", [$petId]);
        
        if (!$pet || !$pet['embedding_v2']) {
            // Pas d'embedding, fallback heuristique
            return $this->findPotentialMatches($petId, $limit, $offset);
        }
        
        // Query vector DB
        $vectorResults = VectorDBService::searchSimilar(
            json_decode($pet['embedding_v2'], true),
            $limit * 2, // Récupérer plus pour filtres
            $this->getExcludedPetIds($petId)
        );
        
        // Ranker les résultats
        $ranked = RankerService::scoreBatch($petId, $vectorResults);
        
        return ['pets' => $ranked, 'metadata' => ['source' => 'vector']];
        
    } catch (Exception $e) {
        Logger::error('Vector matching failed, falling back', ['error' => $e->getMessage()]);
        return $this->findPotentialMatches($petId, $limit, $offset);
    }
}

private function shouldUseVectorMatching($petId) {
    // Canary rollout: hash pet_id pour déterminer si utiliser vector
    $canaryPercent = $this->config['features']['vector_matching_canary_percent'] ?? 0;
    if ($canaryPercent === 0) return false;
    
    $hash = crc32($petId);
    return ($hash % 100) < $canaryPercent;
}
```

**Validation:**
- [ ] Vector matching fonctionne
- [ ] Fallback automatique
- [ ] Canary rollout fonctionne

---

## Phase 5: Tests & Observability 📊

### 5.1 Tests Unitaires
**Fichier:** `backend/tests/unit/`

- `EmbeddingServiceTest.php`
- `VectorDBServiceTest.php`
- `HotdeckServiceTest.php`
- `RankerServiceTest.php`
- `EventOutboxServiceTest.php`

**Validation:**
- [ ] Tous les tests passent
- [ ] Coverage > 80%

### 5.2 Tests d'Intégration
**Fichier:** `backend/tests/integration/`

- Utiliser TestContainers (Redis, MySQL, Milvus)
- `LikeControllerIntegrationTest.php`
- `MatchControllerIntegrationTest.php`

**Validation:**
- [ ] Tests passent avec containers
- [ ] Pas de dépendances externes

### 5.3 Tests E2E
**Fichier:** `tests/e2e/`

- `like-to-match.spec.js` (Playwright ou équivalent)
- Scénario: Like → Match → Conversation

**Validation:**
- [ ] Scénario complet fonctionne
- [ ] Pas de régression

### 5.4 Load Tests
**Fichier:** `tests/load/`

- `k6/matching-load.js`
- Scénarios:
  - 100 req/s pendant 5 min
  - 500 req/s pendant 2 min
  - 1000 req/s pendant 1 min

**Validation:**
- [ ] p95 < 200ms
- [ ] p99 < 500ms
- [ ] Taux d'erreur < 0.1%

### 5.5 Observability
**Fichiers:**
- `backend/core/OpenTelemetryTracer.php`
- `backend/core/PrometheusMetrics.php`
- `grafana/dashboards/matching.json`

**Métriques:**
- Latence endpoints matching
- Taux d'erreur
- Utilisation vector DB
- Taux de fallback

**Validation:**
- [ ] Traces visibles
- [ ] Métriques exposées
- [ ] Dashboards fonctionnels

---

## Phase 6: Canary Rollout 🚀

### 6.1 Manifests Kubernetes
**Fichier:** `k8s/canary-deployment.yaml`

- Deployment canary (1 replica)
- Service avec routing conditionnel
- Istio/Linkerd pour traffic splitting

**Validation:**
- [ ] Déploiement OK
- [ ] Routing fonctionne

### 6.2 Workflow GitHub Actions / ArgoCD
**Fichier:** `.github/workflows/canary-deploy.yml`

**Étapes:**
1. Tests (unit, integration, E2E)
2. Build image
3. Déploy canary (1%)
4. Monitoring 5 min
5. Si OK → augmenter à 5%
6. Monitoring 10 min
7. Si OK → augmenter à 25%
8. Monitoring 15 min
9. Si OK → augmenter à 100%

**Rollback automatique si:**
- Taux d'erreur > 1%
- Latence p95 > 500ms
- Taux de fallback > 50%

**Validation:**
- [ ] Workflow fonctionne
- [ ] Rollback automatique OK

### 6.3 Scripts
**Fichiers:**
- `scripts/dev_start.sh` (démarrer environnement local)
- `scripts/deploy_canary.sh` (déployer canary)
- `scripts/rollback.sh` (rollback manuel)

**Validation:**
- [ ] Scripts fonctionnent
- [ ] Documentation claire

---

## 📝 Checklist Finale

### Avant Merge
- [ ] Tous les tests passent
- [ ] Documentation complète
- [ ] README mis à jour
- [ ] Runbook de rollback créé
- [ ] Code review effectué
- [ ] Migration DB testée en staging
- [ ] Canary rollout testé en staging

### Après Merge
- [ ] Monitoring actif
- [ ] Alertes configurées
- [ ] Dashboards vérifiés
- [ ] Métriques baseline établies

---

## 🎯 Timeline Estimé

- **Phase 1:** 2 jours
- **Phase 2:** 1 jour
- **Phase 3:** 3 jours
- **Phase 4:** 3 jours
- **Phase 5:** 2 jours
- **Phase 6:** 2 jours

**Total:** ~13 jours (avec tests et validation)

---

## ⚠️ Points d'Attention

1. **Ne jamais déployer en production sans canary**
2. **Toujours tester les migrations en staging**
3. **Monitorer les métriques pendant le rollout**
4. **Avoir un plan de rollback prêt**
5. **Documenter tous les changements**

---

**Prochaine étape:** Commencer Phase 1 - Migrations DB

