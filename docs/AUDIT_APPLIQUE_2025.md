# Audit appliqué — Février 2025

Résumé des changements effectués pour **performance**, **batterie** et **qualité produit**, sans régression fonctionnelle.

---

## 1. Batterie / CPU

### `useInitializeActivePet` (src/hooks/useInitializeActivePet.js)
- **Avant :** `setInterval(..., 2000)` pendant 20 secondes (jusqu’à 10 réveils).
- **Après :** 2 tentatives différées à 3 s et 8 s, plus la subscription au cache React Query.
- **Effet :** Moins de timers, moins de réveils CPU, même couverture (pets qui arrivent en retard).

### `main.jsx` — filtrage des erreurs 404 images
- **Avant :** `MutationObserver` sur tout le document (`childList` + `subtree`) + listeners sur chaque nouvelle image.
- **Après :** Suppression du MutationObserver. Conservation des listeners globaux (`window.error` en capture + override `console.error`/`console.warn`).
- **Effet :** Moins d’observations DOM, moins de coût batterie, les 404 images restent filtrés.

### Service Worker (public/sw.js)
- **Avant :** Nettoyage du cache toutes les 2 h.
- **Après :** Nettoyage toutes les 6 h.
- **Effet :** Moins de réveils du SW, meilleure autonomie.

---

## 2. Qualité / Cohérence

### Doublon `useInstantLike`
- **Avant :** `useInstantLike.js` et `useInstantLike.jsx` (contenu quasi identique).
- **Après :** Suppression de `useInstantLike.js`, conservation de `useInstantLike.jsx`. L’import `@/hooks/useInstantLike` résout vers le .jsx.
- **Effet :** Une seule source de vérité, moins de confusion et de risque de divergence.

### Admin (src/pages/Admin/Admin.jsx)
- **Imports :** `../../store/authStore` et `../../services/api` remplacés par `@/store/authStore` et `@/services/api`.
- **Sécurité / UX :** Redirection si non authentifié → `/login`, si rôle ≠ admin → `/`.
- **Effet :** Alignement avec le reste du projet et accès admin réservé aux comptes admin.

### App.jsx
- Suppression des commentaires morts `// useSyncStores`.
- Commentaire explicatif : la synchro des stores (auth + activePet) est gérée dans `main.jsx` via `<StoreSync />`.

---

## 3. Déjà en place (inchangé)

- **SW en prod :** Logger désactivé en production (`!isProduction`), pas de `console.log`/`console.warn` côté SW.
- **StoreSync :** Utilisé dans `main.jsx`, pas dans `App.jsx` (évite double appel).
- **Prefetch :** `prefetchOnIdle` + respect `saveData` / 2G dans `routePrefetch.js`.
- **React Query :** `staleTime` 30 s, retry intelligent (pas de retry 4xx), gestion 429 non bloquante.

---

## 4. Suite de l’audit (sans répéter)

### Preload CSS en prod
- **Vite :** Plugin `preload-css` (vite.config.js) qui injecte en build un `<link rel="preload" href="…/xxx.css" as="style">` avant la feuille CSS principale. Améliore le LCP sans 404 (le href vient du build).

### ErrorBoundary
- **Bouton « Réinitialiser » :** Remplacé par « Recharger la page » avec `window.location.reload()` pour offrir un vrai reset (réessayer ne faisait que réinitialiser l’état local).

### Backend — CacheController
- **Cohérence admin :** Vérification des droits basée sur `user_type` remplacée par `role` (comme `Middleware::admin` et le reste du backend). Requête passée de `SELECT user_type` à `SELECT role`.

### Matching (src/pages/Matching/Matching.jsx)
- **Cache React Query :** Suppression du double update (setQueryData + setQueriesData). Une seule mise à jour via `setQueriesData({ queryKey: ['matching'], exact: false })` pour éviter travail redondant.

### Location (src/pages/Location/Location.jsx)
- **Suggestions ville :** Ref `isMountedRef` + vérification avant `setCitySuggestions` / `setIsSuggestingCity` après `suggestCities()` pour éviter setState sur composant démonté (navigation rapide).

### Tutoriel / Onboarding
- **Accessibilité :** Région courante avec `role="region"`, `aria-label` (étape + titre) et `aria-current="step"` sur le contenu de l’étape.

### Env (config)
- **src/config/env.js :** Point d’accès unique pour `VITE_*` (apiUrl, perfEndpoint, imageErrorEndpoint, phase1, etc.) avec valeurs par défaut.
- **.env.example :** Liste des clés VITE_* documentées pour dev/staging/prod.

---

## 6. Requêtes bloquées quand une est en pending

### Cause
Une requête longue (SSE `/api/realtime/events`) tenait une connexion/worker ; doublons (2× setup, 2× EventSource en double mount) et, si une session PHP était ouverte, blocage des autres requêtes (session lock).

### Corrections

- **Backend — RealtimeController::streamEvents()**  
  Appel à `session_write_close()` en début de méthode si une session est active, pour libérer le verrou et ne pas bloquer les autres requêtes (login, API, etc.).

- **Front — useRealtime**  
  - **Déduplication du setup :** cache module-level `_lastSetupToken` / `_lastSetupTime` (30 s). Si le même token a déjà fait un POST `/realtime/setup` récemment, on ne renvoie pas la requête (évite 2× setup en Strict Mode / double mount).  
  - **Délai de connexion SSE :** 600 ms en prod ; **3 s sur localhost** avant d’ouvrir l’EventSource, pour laisser partir en premier csrf, login, location, pets, etc. et limiter la concurrence sur les workers/connexions.  
  - **Désactivation optionnelle en dev :** si `VITE_DISABLE_REALTIME_SSE=true` dans `.env`, la connexion SSE n'est pas ouverte (utile si peu de workers PHP).  
  - **Déconnexion :** réinitialisation du cache setup à la déconnexion (`_lastSetupToken = null`, `_lastSetupTime = 0`).

---

## 8. PWA / réseau lent : ultra rapide en conservant l’état

### Persistance du cache React Query
- **Paquets :** `@tanstack/react-query-persist-client`, `@tanstack/query-sync-storage-persister` (ajoutés dans package.json).
- **src/lib/queryPersister.js :** persister sync sur `localStorage` (clé `INWOOF_RQ_CACHE`, maxAge 24 h), avec gestion de `QuotaExceededError`.
- **main.jsx :** `gcTime` aligné sur 24 h. Si un persister est disponible, utilisation de `PersistQueryClientProvider` ; sinon `QueryClientProvider`. Au chargement, le cache est restauré → affichage immédiat du dernier état ; les refetch se font en arrière-plan.

### Service Worker : fallback cache sur erreur réseau
- **Matching / walk-status :** réseau d’abord ; en cas d’échec, réponse servie depuis le cache si présente, sinon 503. Les réponses 200 sont mises en cache pour les prochains échecs réseau.
- **Endpoints critiques (conversations, etc.) :** même logique (network first, puis cache en fallback). Permet d’afficher la dernière liste même en réseau lent ou instable.

### Helper réseau
- **src/lib/networkUtils.js :** `isSlowOrSaveData()`, `isSaveData()` (basé sur `navigator.connection`). À utiliser pour désactiver le prefetch ou adapter le comportement (déjà utilisé dans routePrefetch).

**À faire après merge :** exécuter `npm install` pour installer les deux paquets de persistance.

---

## 9. Recommandations pour la suite

- **LCP / FCP :** Vérifier que les chunks critiques (react-vendor, matching-critical) sont bien préchargés ou chargés en priorité (manifest / `<link rel="modulepreload">` si pertinent).
- **Admin :** Les routes `/api/admin/*` utilisent déjà `Middleware::admin` (role) ; CacheController aligné sur le même modèle.
- **E2E :** Ajouter un test (ex. Playwright) pour la redirection Admin (non-admin → `/`).
- **Monitoring :** S’assurer que `VITE_PERF_ENDPOINT` et `VITE_IMAGE_ERROR_ENDPOINT` sont bien définis en production si la télémétrie est souhaitée.

---

*Aucune régression fonctionnelle intentionnelle. Tester en staging avant déploiement.*
