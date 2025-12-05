# 📊 Diagramme du Système de Cache

## Flux de Requête avec Cache

```
┌─────────────────────────────────────────────────────────────┐
│                    CLIENT (Browser)                           │
│  GET /api/users/profile?id=123                               │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              UserController::getProfile()                    │
│                                                               │
│  1. Construire la clé de cache                              │
│     $key = CacheKeyBuilder::userProfile(123)                │
│     → "user:profile:123"                                     │
│                                                               │
│  2. Tentative de récupération depuis le cache               │
│     CacheService::remember($key, $callback, 'user_profile') │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              RedisCacheManager::get()                        │
│                                                               │
│  ┌─────────────────────────────────────────────────────┐   │
│  │  Redis disponible ?                                 │   │
│  └─────────────────────────────────────────────────────┘   │
│              │                    │                          │
│         OUI  │                    │  NON                    │
│              ▼                    ▼                          │
│  ┌──────────────────┐    ┌──────────────────┐            │
│  │  Redis::get()     │    │  MemoryCache::get()│            │
│  │  "user:profile:123"│    │  "user:profile:123"│           │
│  └──────────────────┘    └──────────────────┘            │
│              │                    │                          │
│              └────────┬──────────┘                         │
│                       ▼                                      │
│              ┌─────────────────┐                             │
│              │  Cache HIT ?    │                             │
│              └─────────────────┘                             │
│                  │        │                                  │
│              OUI │        │ NON                              │
│                  ▼        ▼                                  │
│         ┌──────────┐  ┌──────────┐                          │
│         │ Retourner│  │ Retourner│                          │
│         │  valeur  │  │   null   │                          │
│         └──────────┘  └──────────┘                          │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              CacheService::remember()                        │
│                                                               │
│  Si cache HIT :                                              │
│    ┌──────────────────────────────────────────────────┐    │
│    │  ✅ Retourner la valeur depuis le cache          │    │
│    │  Log : "Cache HIT: user:profile:123"            │    │
│    │  Stats : hits++                                  │    │
│    └──────────────────────────────────────────────────┘    │
│                                                               │
│  Si cache MISS :                                             │
│    ┌──────────────────────────────────────────────────┐    │
│    │  1. Exécuter le callback (requête DB)           │    │
│    │     $user = $db->fetchOne(...)                  │    │
│    │                                                  │    │
│    │  2. Mettre en cache avec TTL                    │    │
│    │     CacheService::set($key, $user, 'user_profile')│  │
│    │     → TTL = 300s (5 minutes)                    │    │
│    │                                                  │    │
│    │  3. Retourner la valeur                        │    │
│    │  Log : "Cache MISS: user:profile:123"           │    │
│    │  Stats : misses++                                │    │
│    └──────────────────────────────────────────────────┘    │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Response::success($user)                        │
│  Retourner les données au client                            │
└─────────────────────────────────────────────────────────────┘
```

## Flux d'Invalidation lors d'une Écriture

```
┌─────────────────────────────────────────────────────────────┐
│              UserController::updateProfile()                 │
│                                                               │
│  1. Mise à jour en base de données                          │
│     $db->query("UPDATE users SET ... WHERE id = 123")       │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              CacheService::invalidateUser(123)                │
│                                                               │
│  Invalide automatiquement :                                  │
│  - user:profile:123                                         │
│  - user:settings:123                                         │
│  - user:stats:123                                           │
│  - pet:list:user:123                                         │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              RedisCacheManager::deleteByPattern()            │
│                                                               │
│  Pattern : "user:profile:123:*"                             │
│  Pattern : "user:settings:123:*"                            │
│  Pattern : "user:stats:123:*"                               │
│  Pattern : "pet:list:user:123:*"                            │
│                                                               │
│  Suppression immédiate des clés correspondantes            │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Log d'Invalidation                              │
│                                                               │
│  [INFO] CacheService::invalidateUser                        │
│    user_id: 123                                             │
│    invalidated_keys: 4                                       │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│              Prochaine Requête                               │
│                                                               │
│  GET /api/users/profile?id=123                              │
│  → Cache MISS (clé invalidée)                               │
│  → Requête DB                                                │
│  → Nouvelle mise en cache                                    │
└─────────────────────────────────────────────────────────────┘
```

## Architecture des Composants

```
┌─────────────────────────────────────────────────────────────┐
│                    APPLICATION LAYER                         │
│                                                               │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐    │
│  │UserController│  │MatchController│  │ChatController│    │
│  └──────────────┘  └──────────────┘  └──────────────┘    │
│         │                 │                 │              │
│         └─────────────────┼─────────────────┘              │
│                           │                                 │
└───────────────────────────┼─────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    CACHE SERVICE LAYER                       │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              CacheService                             │  │
│  │  - remember($key, $callback, $type)                  │  │
│  │  - invalidateUser($userId)                           │  │
│  │  - invalidatePet($petId)                              │  │
│  │  - TTL dynamique selon type                           │  │
│  └──────────────────────────────────────────────────────┘  │
│                           │                                 │
│  ┌──────────────────────────────────────────────────────┐  │
│  │          CacheKeyBuilder                             │  │
│  │  - userProfile($userId)                              │  │
│  │  - matchList($userId, $page, $limit)                 │  │
│  │  - conversationList($userId)                         │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    CACHE MANAGER LAYER                      │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐  │
│  │         RedisCacheManager                            │  │
│  │                                                       │  │
│  │  ┌──────────────────────────────────────────────┐   │  │
│  │  │  Redis (si disponible)                        │   │  │
│  │  │  - get($key)                                  │   │  │
│  │  │  - set($key, $value, $ttl)                    │   │  │
│  │  │  - delete($key)                               │   │  │
│  │  │  - deleteByPattern($pattern)                  │   │  │
│  │  └──────────────────────────────────────────────┘   │  │
│  │                                                       │  │
│  │  ┌──────────────────────────────────────────────┐   │  │
│  │  │  MemoryCache (fallback)                      │   │  │
│  │  │  - get($key)                                  │   │  │
│  │  │  - set($key, $value, $ttl)                    │   │  │
│  │  │  - delete($key)                               │   │  │
│  │  └──────────────────────────────────────────────┘   │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
                            │
                            ▼
┌─────────────────────────────────────────────────────────────┐
│                    DATA LAYER                                │
│                                                               │
│  ┌──────────────────────────────────────────────────────┐  │
│  │              Database (MySQL)                         │  │
│  │  - Requêtes SQL                                       │  │
│  │  - Fallback si cache indisponible                     │  │
│  └──────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────┘
```

## Cycle de Vie d'une Entrée de Cache

```
┌─────────────────────────────────────────────────────────────┐
│  1. CRÉATION                                                 │
│                                                               │
│  Cache MISS → Requête DB → CacheService::set()              │
│                                                               │
│  Clé : "user:profile:123"                                    │
│  Valeur : {id: 123, name: "John", ...}                      │
│  TTL : 300 secondes (5 minutes)                             │
│  Expires at : now + 300s                                    │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  2. UTILISATION                                              │
│                                                               │
│  Requêtes suivantes → Cache HIT                              │
│  → Retour immédiat depuis le cache                          │
│  → Pas de requête DB                                         │
│  → Latence : < 10ms                                          │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  3. EXPIRATION OU INVALIDATION                              │
│                                                               │
│  Option A : Expiration naturelle (TTL)                      │
│    → Après 300 secondes                                     │
│    → Prochaine requête = Cache MISS                         │
│                                                               │
│  Option B : Invalidation manuelle                           │
│    → updateProfile() → invalidateUser()                    │
│    → Suppression immédiate                                  │
│    → Prochaine requête = Cache MISS                          │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  4. RENOUVELLEMENT                                           │
│                                                               │
│  Cache MISS → Nouvelle requête DB                           │
│  → Nouvelle mise en cache                                   │
│  → Cycle recommence                                          │
└─────────────────────────────────────────────────────────────┘
```

## Stratégie de TTL par Type de Donnée

```
┌─────────────────────────────────────────────────────────────┐
│  DONNÉES TRÈS VOLATILES (TTL court)                         │
│                                                               │
│  message_list        : 15 secondes                          │
│  conversation_list   : 30 secondes                          │
│  match_list          : 30 secondes                          │
│  notification_list   : 30 secondes                          │
│                                                               │
│  Raison : Changements très fréquents, instantanéité requise │
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  DONNÉES MODÉRÉMENT VOLATILES (TTL moyen)                   │
│                                                               │
│  potential_matches   : 60 secondes                          │
│  match_details       : 60 secondes                          │
│  likes_received      : 60 secondes                          │
│  likes_sent          : 60 secondes                          │
│  user_stats          : 180 secondes (3 min)                 │
│                                                               │
│  Raison : Changements modérés, équilibre performance/fraîcheur│
└─────────────────────────────────────────────────────────────┘
                          │
                          ▼
┌─────────────────────────────────────────────────────────────┐
│  DONNÉES PEU VOLATILES (TTL long)                           │
│                                                               │
│  user_profile        : 300 secondes (5 min)                  │
│  pet_details         : 300 secondes (5 min)                  │
│  pet_list            : 300 secondes (5 min)                  │
│  activity_list       : 300 secondes (5 min)                  │
│  user_settings       : 600 secondes (10 min)                 │
│  activity_details    : 600 secondes (10 min)                 │
│                                                               │
│  Raison : Changements rares, performance prioritaire         │
└─────────────────────────────────────────────────────────────┘
```

---

**Note** : Ce diagramme illustre le fonctionnement complet du système de cache, garantissant l'instantanéité tout en optimisant les performances.

