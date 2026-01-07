# 🏗️ Documentation Technique - Architecture CaniMeet

Documentation complète de l'architecture technique de CaniMeet.

---

## 📋 Table des Matières

1. [Vue d'Ensemble](#vue-densemble)
2. [Architecture Frontend](#architecture-frontend)
3. [Architecture Backend](#architecture-backend)
4. [Base de Données](#base-de-données)
5. [Sécurité](#sécurité)
6. [Performance](#performance)
7. [Déploiement](#déploiement)

---

## 🎯 Vue d'Ensemble

CaniMeet est une application web moderne construite avec une architecture **frontend/backend séparée**.

### Stack Technologique

**Frontend:**
- React 19
- React Router v6
- React Query (TanStack Query)
- Zustand (state management)
- Vite (build tool)
- PWA (Progressive Web App)

**Backend:**
- PHP 8.1+
- MySQL/MariaDB
- JWT (JSON Web Tokens)
- Server-Sent Events (SSE)

**Infrastructure:**
- Apache/Nginx
- HTTPS (SSL/TLS)
- CDN (optionnel)

### Architecture Générale

```
┌─────────────────────────────────────────────────────────┐
│                    CLIENT (Browser)                      │
│  ┌──────────────────────────────────────────────────┐  │
│  │         React App (SPA)                          │  │
│  │  - React Router                                  │  │
│  │  - React Query (Cache)                           │  │
│  │  - Zustand (State)                               │  │
│  │  - Service Worker (PWA)                          │  │
│  └──────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
                          │
                          │ HTTPS
                          │ REST API
                          │ SSE
                          ▼
┌─────────────────────────────────────────────────────────┐
│                    SERVER                                │
│  ┌──────────────────────────────────────────────────┐  │
│  │         PHP Backend                              │  │
│  │  - Router                                        │  │
│  │  - Controllers                                   │  │
│  │  - Services                                      │  │
│  │  - Middleware (Auth, CSRF, Rate Limit)          │  │
│  └──────────────────────────────────────────────────┘  │
│                          │                               │
│                          ▼                               │
│  ┌──────────────────────────────────────────────────┐  │
│  │         MySQL Database                           │  │
│  │  - Users, Pets, Matches, Messages, etc.        │  │
│  └──────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────┘
```

---

## 🎨 Architecture Frontend

### Structure des Dossiers

```
src/
├── components/          # Composants réutilisables
│   ├── Layout/         # Layout principal
│   ├── ErrorBoundary/  # Gestion d'erreurs React
│   └── ...
├── pages/              # Pages de l'application
│   ├── Auth/           # Authentification
│   ├── Pets/           # Gestion des animaux
│   ├── Matching/       # Matching
│   ├── Chat/           # Chat
│   └── ...
├── hooks/              # Hooks React personnalisés
│   ├── useRealtime.js # SSE (Server-Sent Events)
│   ├── useErrorHandler.js # Gestion d'erreurs
│   └── ...
├── lib/                # Utilitaires
│   ├── axios.js        # Client HTTP
│   ├── errorUtils.js   # Utilitaires d'erreur
│   └── ...
├── store/              # State management (Zustand)
│   └── authStore.js    # Store d'authentification
└── services/           # Services API
    └── api.js          # Définitions des endpoints
```

### Flux de Données

```
┌─────────────┐
│   User      │
│  Action     │
└──────┬──────┘
       │
       ▼
┌─────────────┐      ┌──────────────┐      ┌─────────────┐
│  Component  │─────▶│ React Query  │─────▶│   API Call  │
└─────────────┘      └──────────────┘      └──────┬──────┘
       │                    │                       │
       │                    │                       ▼
       │                    │              ┌─────────────┐
       │                    │              │   Backend   │
       │                    │              │     API     │
       │                    │              └──────┬──────┘
       │                    │                     │
       │                    │◀─────────────────────┘
       │                    │
       │                    ▼
       │            ┌──────────────┐
       │            │    Cache     │
       │            │  (React      │
       │            │   Query)     │
       │            └──────┬───────┘
       │                   │
       └───────────────────┘
              Update UI
```

### Gestion d'État

**Zustand** pour l'état global (authentification):
```javascript
// authStore.js
const useAuthStore = create((set) => ({
  user: null,
  token: null,
  setAuth: (user, token) => set({ user, token }),
  logout: () => set({ user: null, token: null })
}))
```

**React Query** pour le cache des données serveur:
- Cache automatique des requêtes
- Invalidation intelligente
- Synchronisation en temps réel via SSE

### Routing

**React Router v6** avec lazy loading:
```javascript
const Matching = lazy(() => import('./pages/Matching/Matching'))
```

### PWA (Progressive Web App)

- **Service Worker**: Cache des assets et mode offline
- **Manifest**: Configuration de l'application
- **Installation**: Ajout à l'écran d'accueil

---

## ⚙️ Architecture Backend

### Structure des Dossiers

```
backend/
├── config/             # Configuration
│   └── config.php     # Config principale
├── core/              # Classes de base
│   ├── Database.php   # Connexion DB
│   ├── Router.php    # Routing
│   ├── JWT.php       # JWT tokens
│   ├── SecurityService.php # Sécurité (CSRF, encryption)
│   └── ...
├── controllers/       # Contrôleurs API
│   ├── AuthController.php
│   ├── PetController.php
│   ├── MatchController.php
│   └── ...
├── services/          # Services métier
│   ├── MatchingService.php
│   └── ...
├── routes/           # Définition des routes
│   ├── auth.php
│   ├── pets.php
│   └── ...
└── public/           # Point d'entrée
    └── index.php     # Router principal
```

### Flux de Requête

```
┌─────────────┐
│   Client    │
│   Request   │
└──────┬──────┘
       │
       ▼
┌─────────────────────────────────────┐
│         index.php (Router)           │
│  ┌────────────────────────────────┐  │
│  │  1. Middleware                 │  │
│  │     - CORS                     │  │
│  │     - Rate Limiting            │  │
│  │     - CSRF (si POST/PUT/DELETE)│  │
│  │     - Auth (si route protégée) │  │
│  └────────────────────────────────┘  │
│              │                        │
│              ▼                        │
│  ┌────────────────────────────────┐  │
│  │  2. Router                     │  │
│  │     - Parse route              │  │
│  │     - Find controller          │  │
│  └────────────────────────────────┘  │
│              │                        │
│              ▼                        │
│  ┌────────────────────────────────┐  │
│  │  3. Controller                 │  │
│  │     - Validate input           │  │
│  │     - Call service             │  │
│  │     - Return response          │  │
│  └────────────────────────────────┘  │
│              │                        │
│              ▼                        │
│  ┌────────────────────────────────┐  │
│  │  4. Service (Business Logic)   │  │
│  │     - Database operations      │  │
│  │     - Data processing          │  │
│  └────────────────────────────────┘  │
│              │                        │
│              ▼                        │
│  ┌────────────────────────────────┐  │
│  │  5. Response                   │  │
│  │     - Format JSON              │  │
│  │     - Add headers              │  │
│  └────────────────────────────────┘  │
└─────────────────────────────────────┘
       │
       ▼
┌─────────────┐
│   Client    │
│  Response   │
└─────────────┘
```

### Middleware

**Ordre d'exécution:**
1. **CORS**: Vérification des origines autorisées
2. **Rate Limiting**: Limitation du nombre de requêtes
3. **CSRF**: Vérification du token CSRF (POST/PUT/DELETE)
4. **Auth**: Vérification du token JWT (routes protégées)

### Contrôleurs

Chaque contrôleur gère un domaine fonctionnel:
- `AuthController`: Authentification
- `PetController`: Gestion des animaux
- `MatchController`: Matching
- `ChatController`: Messages
- `ActivityController`: Activités

### Services

Services métier pour la logique complexe:
- `MatchingService`: Algorithme de matching
- `RealtimeService`: Gestion des événements SSE

---

## 🗄️ Base de Données

### Schéma Principal

```
┌─────────────┐
│    users    │
│  - id       │
│  - email    │
│  - password │
│  - ...      │
└──────┬──────┘
       │
       │ 1:N
       │
┌──────▼──────┐
│    pets     │
│  - id       │
│  - user_id  │
│  - name     │
│  - ...      │
└──────┬──────┘
       │
       │ 1:N
       │
┌──────▼──────┐      ┌─────────────┐
│   matches   │◀────▶│    likes    │
│  - id       │      │  - id       │
│  - pet1_id  │      │  - from_id  │
│  - pet2_id  │      │  - to_id    │
└──────┬──────┘      └─────────────┘
       │
       │ 1:1
       │
┌──────▼──────┐
│conversations│
│  - id       │
│  - match_id │
└──────┬──────┘
       │
       │ 1:N
       │
┌──────▼──────┐
│   messages  │
│  - id       │
│  - conv_id  │
│  - text     │
└─────────────┘
```

### Tables Principales

- `users`: Utilisateurs
- `pets`: Animaux
- `matches`: Matches entre animaux
- `likes`: Likes entre animaux
- `conversations`: Conversations de chat
- `messages`: Messages (chiffrés)
- `activities`: Activités
- `activity_participants`: Participants aux activités
- `notifications`: Notifications
- `reports`: Signalements
- `blocks`: Blocages

### Indexes

Indexes composites pour optimiser les requêtes fréquentes:
- `pets(user_id, is_matching_active, created_at)`
- `matches(user1_id, user2_id, match_date)`
- `messages(conversation_id, created_at)`
- `activities(activity_date, location_latitude, location_longitude)`

---

## 🔒 Sécurité

### Authentification

**JWT (JSON Web Tokens):**
- Access Token: 15 minutes (courte durée)
- Refresh Token: 7 jours (cookie HTTP-only)
- Rotation automatique des tokens

### Protection CSRF

- Token CSRF généré par session
- Rotation automatique toutes les 30 minutes
- Vérification de l'origine (Origin header)
- Monitoring des tentatives d'attaque

### Rate Limiting

Limites par route:
- `/auth/login`: 5 tentatives / 15 min
- `/auth/register`: 3 tentatives / heure
- Routes API: 200-2000 requêtes / heure selon l'endpoint

### Chiffrement

- Messages de chat: AES-256-GCM
- Mots de passe: `password_hash()` (bcrypt)
- HTTPS obligatoire en production

### Headers de Sécurité

- `Content-Security-Policy`: Protection XSS
- `Strict-Transport-Security`: Force HTTPS
- `X-Frame-Options`: Protection clickjacking
- `X-Content-Type-Options`: Protection MIME sniffing

---

## ⚡ Performance

### Frontend

**Optimisations:**
- Code splitting (lazy loading)
- Virtualisation des listes longues
- Cache React Query (staleTime optimisé)
- Service Worker (cache des assets)
- Compression Gzip/Brotli

**Métriques Cibles:**
- First Contentful Paint: < 1.5s
- Time to Interactive: < 3s
- Largest Contentful Paint: < 2.5s

### Backend

**Optimisations:**
- Indexes database composites
- Requêtes SQL optimisées (pas de SELECT *)
- Pool de connexions DB
- Cache mémoire pour requêtes fréquentes
- Compression JSON automatique (Gzip)

**Métriques:**
- Temps de réponse API: < 200ms (p95)
- Throughput: 100+ requêtes/seconde

### Base de Données

**Optimisations:**
- Indexes composites
- Requêtes préparées (PDO)
- Pas de SELECT *
- Pagination systématique

---

## 🚀 Déploiement

### Structure de Déploiement

```
public_html/
├── index.html          # Frontend React (build)
├── assets/             # JS/CSS compilés
├── backend/            # Backend PHP
│   ├── public/
│   │   └── index.php   # Point d'entrée API
│   └── ...
├── uploads/            # Images uploadées
└── .htaccess           # Routing Apache
```

### Configuration

**Variables d'Environnement:**
- `DB_HOST`: Hôte MySQL
- `DB_NAME`: Nom de la base
- `DB_USER`: Utilisateur MySQL
- `DB_PASS`: Mot de passe MySQL
- `JWT_SECRET`: Secret JWT (32+ caractères)
- `ENCRYPTION_KEY`: Clé de chiffrement (32 bytes)
- `APP_ENV`: `production` ou `development`

### Build Frontend

```bash
npm install
npm run build
# Copier build/ vers public_html/
```

### Base de Données

```bash
# Importer le schéma
mysql -u user -p database < database/CANIMEET_DATABASE_COMPLETE_2025.sql

# Créer les indexes
mysql -u user -p database < database/indexes_audit_2025.sql
```

### Permissions

```bash
chmod 755 backend/public/uploads/
chmod 755 backend/logs/
chmod 755 uploads/
```

---

## 📊 Monitoring

### Logs

**Backend:**
- `backend/logs/YYYY-MM-DD.log`: Logs applicatifs
- Logs structurés JSON pour parsing

**Frontend:**
- Console logs (développement uniquement)
- Erreurs capturées par ErrorBoundary

### Métriques

**À surveiller:**
- Temps de réponse API
- Taux d'erreur (4xx, 5xx)
- Utilisation CPU/Mémoire
- Taille de la base de données
- Nombre de requêtes par seconde

---

## 🔄 Évolutivité

### Scaling Horizontal

**Frontend:**
- CDN pour assets statiques
- Cache navigateur (Service Worker)

**Backend:**
- Load balancer
- Plusieurs instances PHP
- Base de données répliquée (read replicas)

### Scaling Vertical

- Augmenter les ressources serveur
- Optimiser les requêtes SQL
- Cache Redis pour données fréquentes

---

*Dernière mise à jour : Décembre 2025*

