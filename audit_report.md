# 🔍 Rapport d'Audit - Système de Matching Intelligent

**Date:** 2025-12-03  
**Version:** 1.0  
**Objectif:** Améliorer le système de matching avec intelligence vectorielle, instantanéité et sécurité

---

## 📊 État Actuel du Système

### Architecture Existante

#### Backend
- **Langage:** PHP 8.x
- **Base de données:** MySQL (utf8mb4)
- **Cache:** Système de cache personnalisé (CacheService)
- **Architecture:** MVC (Controllers, Services, Core)
- **Dépendances:** Aucune dépendance externe dans composer.json (code vanilla PHP)

#### Frontend
- **Framework:** React 19.2.0
- **State Management:** Zustand + React Query (@tanstack/react-query)
- **Routing:** React Router DOM 6.28.0
- **Optimisations:** Lazy loading, optimistic UI (useInstantLike)

#### Base de Données
- **Tables principales:** `users`, `pets`, `matches`, `likes`, `conversations`, `messages`
- **Index:** Index composites pour performance
- **Pas de colonnes d'embeddings** actuellement

### Système de Matching Actuel

#### Algorithme Heuristique (`MatchingService.php`)
Le système actuel utilise un algorithme de scoring basé sur des critères :

1. **Type identique** (20 points)
2. **Race identique** (15 points)
3. **Distance géographique** (0-20 points, formule Haversine)
4. **Âge compatible** (0-10 points)
5. **Stérilisation** (5-10 points)
6. **Caractère dominant** (0-15 points)
7. **Taille/poids** (0-10 points)
8. **Cycle de chaleur** (0-10 points)
9. **Préférences utilisateur** (0-30 points)
10. **Pédigrée** (jusqu'à 5 points)

**Score maximum:** 100 points

#### Endpoints Existants

1. **`POST /likes`** (`LikeController::like()`)
   - Gère les likes/passes
   - Vérifie les matches mutuels
   - Retourne le prochain profil (`next_profile`)
   - **Problème:** Pas d'idempotence explicite (unique key existe mais pas de gestion d'erreur)
   - **Problème:** Pas d'event outbox (risque de perte d'événements)

2. **`GET /matches/potential`** (`MatchController::getPotentialMatches()`)
   - Récupère les profils potentiels
   - Cache TTL: 3 secondes
   - **Problème:** Pas de prefetch de deck N+M
   - **Problème:** Pas de hotdeck cache

3. **`GET /matches`** (`MatchController::getMatches()`)
   - Liste des matches confirmés
   - Cache TTL: 2 secondes

#### Frontend - Matching (`Matching.jsx`)

- **Optimistic UI:** Implémenté via `useInstantLike`
- **Prefetch partiel:** Charge 50 profils initialement
- **Filtrage:** Filtre les profils déjà likés/passés côté client
- **Problème:** Pas de prefetch de deck N+M (pas de buffer)
- **Problème:** Attente du retour serveur pour le prochain profil

---

## 🎯 Points de Risque Identifiés

### 🔴 Critiques (Doivent être adressés)

1. **Pas d'atomicité DB + Events**
   - Les likes sont écrits en DB mais les événements temps réel peuvent échouer
   - Risque de désynchronisation entre DB et notifications

2. **Pas d'idempotence explicite**
   - La table `likes` a un `UNIQUE KEY (from_pet_id, to_pet_id)` mais pas de gestion d'erreur idempotente
   - Risque de doublons si requête retry

3. **Pas de fallback automatique**
   - Si le système de matching échoue, pas de fallback vers l'algorithme heuristique
   - Risque de downtime

4. **Pas de vector DB**
   - Matching basé uniquement sur critères heuristiques
   - Pas de matching sémantique (images, descriptions)

### 🟡 Moyens (Améliorations recommandées)

1. **Pas de hotdeck cache**
   - Chaque requête recalcule les profils potentiels
   - Latence plus élevée

2. **Pas de prefetch deck N+M**
   - Le frontend attend le retour serveur après chaque like/pass
   - Expérience utilisateur non instantanée

3. **Pas d'embeddings**
   - Pas de matching sémantique sur images/descriptions
   - Matching limité aux critères structurés

4. **Pas d'observability**
   - Pas de traces OpenTelemetry
   - Pas de métriques Prometheus
   - Difficile de diagnostiquer les problèmes

### 🟢 Faibles (Nice to have)

1. **Pas de ranker ML**
   - Score basé uniquement sur règles heuristiques
   - Pas d'apprentissage automatique

2. **Pas de tests automatisés**
   - Pas de tests unitaires
   - Pas de tests d'intégration
   - Pas de tests E2E

---

## 📋 Checklist d'Actions Non Intrusives

### Phase 1: Préparation (Sécurité)
- [x] Audit du système existant
- [ ] Créer branche `feature/vector-safe-rollout`
- [ ] Ajouter colonne `embedding_v2` (nullable) à `pets`
- [ ] Créer table `event_outbox` pour atomicité
- [ ] Ajouter index sur `event_outbox.status, created_at`

### Phase 2: Infrastructure
- [ ] Setup Redis pour hotdeck cache
- [ ] Setup Milvus (ou Pinecone) pour vector DB
- [ ] Setup OpenTelemetry collector
- [ ] Setup Prometheus + Grafana

### Phase 3: Services
- [ ] Embedding service (ONNX)
- [ ] Hotdeck cache service
- [ ] Vector DB integration service
- [ ] Ranker service (avec fallback heuristique)

### Phase 4: Intégration
- [ ] Event outbox pattern dans `LikeController`
- [ ] Endpoint prefetch deck N+M
- [ ] Frontend: intégration prefetch
- [ ] Fallback automatique si vector DB indisponible

### Phase 5: Tests & Observability
- [ ] Tests unitaires
- [ ] Tests d'intégration (test containers)
- [ ] Tests E2E (like -> match)
- [ ] Load tests (k6)
- [ ] Dashboards Grafana
- [ ] Alertes Prometheus

### Phase 6: Déploiement
- [ ] Canary rollout manifests (Kubernetes)
- [ ] Workflow GitHub Actions / ArgoCD
- [ ] Scripts de rollback
- [ ] Documentation complète

---

## 🔧 Fichiers à Modifier

### Backend (PHP)

1. **`backend/controllers/LikeController.php`**
   - Ajouter event outbox pattern
   - Ajouter idempotence explicite
   - Intégrer hotdeck cache

2. **`backend/controllers/MatchController.php`**
   - Ajouter endpoint prefetch deck N+M
   - Intégrer vector DB avec fallback

3. **`backend/services/MatchingService.php`**
   - Ajouter méthode `findPotentialMatchesV2()` avec vector DB
   - Conserver `findPotentialMatches()` comme fallback
   - Ajouter flag de feature pour canary

4. **Nouveaux fichiers:**
   - `backend/services/EmbeddingService.php`
   - `backend/services/HotdeckService.php`
   - `backend/services/VectorDBService.php`
   - `backend/services/RankerService.php`
   - `backend/services/EventOutboxService.php`

### Base de Données

1. **Migration SQL:**
   - `database/migrations/001_add_embedding_v2.sql`
   - `database/migrations/002_add_event_outbox.sql`
   - `database/migrations/003_add_indexes_embeddings.sql`

2. **Scripts de backfill:**
   - `database/scripts/backfill_embeddings.php`

### Frontend (React)

1. **`src/pages/Matching/Matching.jsx`**
   - Intégrer prefetch deck N+M
   - Optimistic UI amélioré

2. **Nouveaux hooks:**
   - `src/hooks/useHotdeckPrefetch.js`
   - `src/hooks/useVectorMatching.js`

### Infrastructure

1. **Docker Compose:**
   - `docker-compose.yml` (Redis, Milvus, Prometheus, Grafana)

2. **Kubernetes:**
   - `k8s/canary-deployment.yaml`
   - `k8s/service-mesh.yaml`

3. **Scripts:**
   - `scripts/dev_start.sh`
   - `scripts/deploy_canary.sh`
   - `scripts/rollback.sh`

---

## 🚨 Contraintes de Sécurité

### Non Négociables

1. **Pas de changement de comportement pour 100% du traffic**
   - Utiliser feature flags
   - Canary rollout progressif (1% → 5% → 25% → 100%)

2. **Migrations DB non bloquantes**
   - Colonnes nullable
   - Backfill en arrière-plan
   - Pas de locks sur tables de production

3. **Fallback toujours disponible**
   - Si vector DB indisponible → heuristique
   - Si embedding service indisponible → heuristique
   - Si ranker indisponible → heuristique

4. **Gate CI obligatoire**
   - Pas de déploiement sans tests E2E passants
   - Pas de déploiement sans tests de performance

---

## 📈 Métriques de Succès

### Performance
- **Latence p95:** < 200ms pour `GET /matches/potential`
- **Latence p99:** < 500ms pour `POST /likes`
- **Throughput:** > 1000 req/s pour matching

### Qualité
- **Taux d'erreur:** < 0.1%
- **Disponibilité:** > 99.9%
- **Taux de match:** Amélioration de 15% vs heuristique

### Expérience Utilisateur
- **Temps de chargement prochain profil:** < 100ms (instantané)
- **Taux de satisfaction:** > 4.5/5

---

## 🎯 Plan d'Exécution

Voir `EXECUTION_PLAN.md` pour le plan détaillé par étapes.

---

## 📝 Notes Techniques

### Choix Techniques

1. **Vector DB: Milvus vs Pinecone**
   - **Choix:** Milvus (open-source, self-hostable, plus robuste)
   - **Raison:** Contrôle total, pas de dépendance externe, coût prévisible

2. **Embeddings: ONNX vs API externe**
   - **Choix:** ONNX (modèle local)
   - **Raison:** Latence réduite, pas de dépendance externe, coût nul

3. **Event Outbox: Table DB vs Message Queue**
   - **Choix:** Table DB (simplicité, atomicité garantie)
   - **Raison:** Pas besoin de infrastructure supplémentaire, atomicité DB native

4. **Hotdeck Cache: Redis vs Memcached**
   - **Choix:** Redis (structures de données riches, pub/sub)
   - **Raison:** Plus flexible, support pub/sub pour invalidation

---

## ✅ Validation

- [x] Audit système existant
- [x] Identification des risques
- [x] Plan d'action non intrusif
- [ ] Validation avec équipe (à faire)

---

**Prochaines étapes:** Voir `EXECUTION_PLAN.md`

