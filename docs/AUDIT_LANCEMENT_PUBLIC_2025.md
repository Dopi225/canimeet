# Audit lancement public — INWOOF PWA

**Date :** Février 2025  
**Objectif :** Rendre l'application 100 % prête pour un lancement public (stabilité, performance, sécurité, UX).

---

## 1. PERFORMANCE & RAPIDITÉ

### Déjà en place
- **Vite** : build avec terser, `drop_console` en prod, code splitting par route et vendors (react-vendor, router-vendor, query-vendor, map-vendor).
- **Preload CSS** : plugin Vite qui injecte `rel="preload"` sur la feuille CSS principale (meilleur LCP).
- **Lazy loading** : toutes les pages en `lazy(() => import(...))` avec un seul `Suspense` et fallback commun.
- **Prefetch** : `prefetchOnIdle` + `prefetchCriticalRoutes` (Landing si non auth, Matching/Chat/Matches/Likes/Activities si auth), avec respect de `saveData` et 2G.
- **PWA** : SW avec cache-first pour assets, network-first pour navigation + preload, stratégies par type d’API (cache agressif pour `/pets`, `/user/profile`, `/location` ; pas de cache pour matching/likes/activities/conversations).
- **React Query** : `staleTime: 30s`, `refetchOnReconnect`, retry limité (2 pour queries, 1 pour mutations), `gcTime` aligné sur la persistance.

### Corrections appliquées
- **Route 404** : la route générique `path="*"` redirigeait vers `/home` (inexistant). Redirection corrigée vers `/matching` pour les utilisateurs authentifiés.

### Recommandations
- Tester LCP/FID/CLS en conditions réelles (Lighthouse, WebPageTest, réseau lent).
- En mobilité faible débit, le prefetch reste conditionné par `saveData` et 2G ; vérifier que le premier écran (Landing ou Matching) reste prioritaire.

---

## 2. CONSOMMATION BATTERIE & RESSOURCES

### Déjà en place
- **Polling adaptatif** : `useAdaptivePolling` ralentit le polling quand l’onglet est caché (×5) ou l’utilisateur inactif (×2 après 30 s, ×3 si `!isActive`).
- **SSE** : quand `window.__realtimeConnected === true`, les intervalles de polling (conversations, notifications, unread count) sont désactivés dans le Layout.
- **SW** : nettoyage du cache toutes les 6 h (`cleanOldCache`), pas de travail inutile en arrière-plan.
- **Performance** : Web Vitals (LCP, FID, CLS, PageLoad) envoyés en prod uniquement, avec taux d’échantillonnage configurable.

### Corrections appliquées
- **useAdaptivePolling** : le state était nommé `interval` avec setter `setInterval`, ce qui masquait `window.setInterval`. Renommage en `pollingInterval` / `setPollingInterval` pour éviter tout conflit et améliorer la lisibilité.

### Recommandations (appliquées)
- **SSE et batterie** : la connexion SSE est maintenant fermée quand l’onglet est caché (`document.hidden`) et rétablie au retour sur l’onglet (délai 800 ms) dans `useRealtime.js`.

---

## 3. STABILITÉ & ZÉRO BUG

### Déjà en place
- **ErrorBoundary** : capture des erreurs React, filtre des ChunkLoadError (pas d’affichage d’erreur globale), reset automatique après 10 s + boutons « Réessayer » et « Recharger la page ».
- **États explicites** : Layout affiche une bannière offline et un loader quand `!isAuthenticated` ; Admin et autres pages utilisent `isLoading` / `error` des queries.
- **Axios** : gestion 401 (refresh token, file d’attente, cooldown), 429 (retry + backoff, erreur non fatale), timeout et erreur réseau (retry avec backoff), offline (queue d’actions).
- **Images 404** : interception dans `main.jsx` (error capture, console.error/warn, unhandledrejection) pour éviter de polluer la console et envoi optionnel vers un endpoint de télémétrie.

### Corrections appliquées
- **ErrorBoundary** : utilisation exclusive de `logger.error` (au lieu de `console.error`). En production, seul le message est loggé ; en dev, stack et componentStack restent disponibles. Évite d’exposer des détails sensibles en prod.

### Recommandations
- Vérifier que chaque écran métier gère au moins : loading, erreur, données vides (liste vide, pas de résultat).
- Tester explicitement : coupure réseau, timeout, 401 après expiration, 429.

---

## 4. LOGIQUE MÉTIER

### Déjà en place
- **Auth** : token en sessionStorage, refresh via cookie HTTP-only, déconnexion sur 401/EXPIRED_TOKEN/DEVICE_SESSION_INVALIDATED, pas de refresh sur les endpoints login/register.
- **Offline** : `networkStore` (online/offline/slow), axios qui met en queue les mutations en offline, SW qui sert offline.html et cache d’app shell.
- **Validation** : CSRF et captcha sur les routes sensibles (axios), validation côté backend à conserver en priorité.

### À surveiller
- Vérifier que les règles métier critiques (likes, matches, abonnements) sont validées côté serveur et que le client ne fait que refléter l’état.

---

## 5. DEV / PROD / ENVIRONNEMENTS

### Déjà en place
- **Config** : `src/config/env.js` centralise `isDev`, `isProd`, `apiUrl`, `perfEndpoint`, `perfSampleRate`, `imageErrorEndpoint`, `phase1`, `realtimeSseDisabled`.
- **Logger** : `src/lib/logger.js` — en prod, seul `error` logue (message uniquement) ; `log`, `warn`, `info`, `debug` sont désactivés.
- **Vite** : `drop_console` et `pure_funcs` en prod pour supprimer les appels console.
- **SW** : en dev (localhost), le SW s’installe puis se désinscrit immédiatement ; pas de fetch/cache/push en dev.

### Recommandations
- Ne pas introduire de branches du type `if (localhost) { ... }` côté métier ; utiliser `env.js` ou des feature flags (ex. `phase1`).

---

## 6. UX & EXPÉRIENCE UTILISATEUR

### Déjà en place
- **Feedback** : toasts (react-hot-toast) pour succès/erreur/warning, mutations avec états pending/error.
- **Offline** : bannière dans le Layout + message explicite ; offline.html avec bouton « Réessayer » et écoute de l’événement `online`.
- **Mise à jour PWA** : toast « Nouvelle version disponible » avec action « Mettre à jour », puis rechargement après `SKIP_WAITING`.
- **Rate limit** : toast warning avec message lisible au lieu d’une erreur brute.

### Recommandations
- S’assurer que chaque action (bouton, formulaire) a un retour visuel immédiat (désactivation, spinner ou toast).
- Vérifier le parcours sur mobile (touch targets, bottom nav, clavier).

---

## 7. TUTORIEL & ONBOARDING

### Déjà en place
- **Onboarding** : page dédiée avec étapes (intro, animal, ville, PWA), liens vers `/pets/new`, `/location`, `/activities`, et rappel d’installation PWA.
- Lien « Tutoriel » dans le Layout (sidebar + menu mobile) vers `/onboarding`.

### Recommandations
- Vérifier que le premier parcours (inscription → premier animal → première ville) est clair et sans ambiguïté.
- Rendre l’aide (ContextualHelp, tooltips) accessible depuis les écrans clés.

---

## 8. PWA & OFFLINE

### Déjà en place
- **SW** : version `CACHE_VERSION = 'v21'` pour invalidation des caches ; precache de `/`, `/index.html`, `/offline.html`, manifest, icônes.
- **Stratégies** : navigation = network-first + preload + fallback cache (index.html puis offline.html) ; assets = cache-first avec SWR pour JS/CSS critiques ; API selon endpoint (cache-first pour profils/pets/location, network-first pour matching/activités/chat).
- **Activation** : claim des clients, nettoyage des anciens caches, `cleanOldCache` au démarrage et toutes les 6 h.
- **Mise à jour** : `updatefound` → toast « Nouvelle version disponible » ; message `SKIP_WAITING` ; après activation, envoi de `SW_UPDATED` aux clients puis rechargement.

### Recommandations (partiellement appliquées)
- **CACHE_VERSION** : un commentaire a été ajouté en tête du bloc prod dans `public/sw.js` : « À chaque déploiement : incrémenter CACHE_VERSION ci-dessous ».
- Tester manuellement : ouvrir l’app → déploiement → retour sur l’app → vérifier que le toast de mise à jour s’affiche et que le rechargement fonctionne.

---

## 9. ADMINISTRATION

### Déjà en place
- **Sécurité** : redirection si `!isAuthenticated` ou `user.role !== 'admin'` (useEffect avec `navigate`).
- **Queries** : `enabled: activeTab === '...' && user?.role === 'admin'` pour ne pas appeler l’API admin sans droit.
- **États** : loading et error gérés par React Query (reports, audit, feedback, analytics, logs, monitoring).

### Recommandations (appliquées)
- **Confirmations** : une confirmation a été ajoutée pour les changements de statut de feedback (résolu/rejeté) via `handleFeedbackUpdate`. Les actions sur les signalements (résoudre/rejeter) et sur les comptes (désactiver utilisateur/animal, vérifier) avaient déjà un `window.confirm`.
- Vérifier que les réponses d’erreur API admin sont affichées de façon lisible (toast ou message dans l’onglet).

---

## 10. SÉCURITÉ & ROBUSTESSE

### Déjà en place
- **Requêtes** : token Bearer depuis sessionStorage, CSRF sur POST/PUT/PATCH/DELETE, captcha sur routes sensibles.
- **Logs** : URLs sensibles obfusquées dans les métadonnées axios ; logger désactivé en prod pour tout sauf `error`.
- **Refresh** : verrou pour éviter plusieurs refresh simultanés ; file d’attente des requêtes en échec ; déconnexion après 3× 401 ou erreur refresh.

### Recommandations
- S’assurer que les validations côté backend (taille des fichiers, types, champs obligatoires) sont complètes et que le client ne fait pas confiance aux seules validations front.

---

## 11. QUALITÉ DU CODE

### Déjà en place
- Alias `@/` pour `src/`, structure par feature (pages, components, hooks, store, lib).
- Gestion d’erreurs et états vides dans les composants principaux (Layout, Admin, etc.).

### Dette / à nettoyer (appliqué)
- **Fichier mort** : `src/lib/prefetchCriticalRoutes.js` a été supprimé (non importé, pages référencées absentes des routes). L’app utilise uniquement `src/lib/routePrefetch.js`.

### Corrections appliquées
- **useAdaptivePolling** : renommage pour éviter le masquage de `setInterval` et clarification du rôle du hook (polling adaptatif batterie/réseau).

---

## 12. VÉRIFICATION FINALE — PARCOURS CRITIQUES

### À valider manuellement
1. **Inscription / Connexion** : formulaire, validation, redirection vers `/matching`, persistance du token après rechargement.
2. **Premier usage** : onboarding → création animal → configuration ville → accès au matching.
3. **Matching** : chargement des cartes, like / pass, passage en liste « Likes » et « Matches ».
4. **Chat** : liste des conversations, ouverture d’une conversation, envoi de message, indicateur de non-lus.
5. **Offline** : couper le réseau → vérifier bannière et comportement (queue, offline.html si navigation).
6. **Mise à jour PWA** : déployer une nouvelle version → rouvrir l’app → accepter la mise à jour → rechargement sans erreur.
7. **Admin** : accès réservé au rôle admin, onglets (reports, audit, feedback, analytics, logs), gestion des erreurs et chargements.

### Corrections appliquées (récap)
| Fichier | Modification |
|--------|---------------|
| `App.jsx` | Route 404 : `Navigate` de `/home` vers `/matching` pour les utilisateurs authentifiés. |
| `ErrorBoundary.jsx` | Utilisation de `logger.error` uniquement ; en prod pas de stack/componentStack dans la console. |
| `useAdaptivePolling.js` | Renommage `interval`/`setInterval` en `pollingInterval`/`setPollingInterval` + commentaire sur l’objectif batterie. |
| `index.html` | Ajout d’un bloc `<noscript>` pour indiquer que JavaScript est requis. |
| **Recommandations supplémentaires (phase 2)** | |
| `src/lib/prefetchCriticalRoutes.js` | **Supprimé** (code mort, non importé). |
| `public/sw.js` | Commentaire rappelant d’incrémenter `CACHE_VERSION` à chaque déploiement. |
| `src/hooks/useRealtime.js` | Gestion de la visibilité : fermeture SSE quand l’onglet est caché, reconnexion au retour (économie batterie). |
| `src/pages/Admin/Admin.jsx` | Confirmation avant mise à jour du statut feedback (résolu/rejeté). |

---

## Synthèse

- **Performance** : build et PWA déjà bien configurés ; correction de la redirection 404 pour éviter un écran cassé.
- **Batterie** : polling adaptatif et désactivation du polling quand SSE est connecté ; clarification du hook sans changer le comportement.
- **Stabilité** : ErrorBoundary et logger alignés avec la politique de logs prod.
- **UX / PWA** : offline et mise à jour SW déjà gérés ; noscript ajouté pour les utilisateurs sans JS.

En complément, il est recommandé de supprimer ou réaffecter `src/lib/prefetchCriticalRoutes.js`, de valider les parcours critiques ci-dessus et de vérifier en conditions réelles (mobile, réseau lent, batterie) avant le lancement public.
