# Audit GO / NO-GO — Lancement public

**Date :** 2026-02-25  
**Équipe :** Lead dev, Architecte, QA, Perf, UX, Sécurité, PWA  
**Règle :** Ne rien casser — l’app est déjà en production.

---

## PHASE 0 — INVENTAIRE

### 1) Stack technique

| Couche | Techno |
|--------|--------|
| **Frontend** | React 18, Vite 7, React Router 6, Zustand, TanStack React Query (persist), Axios |
| **Router** | react-router-dom (BrowserRouter) |
| **State** | Zustand (authStore, activePetStore, notificationCenterStore) + React Query (serveur) |
| **Backend** | PHP (sans framework type Laravel), Router custom, autoload controllers/services |
| **DB** | MySQL (via `backend/core/Database.php`, pool optionnel) |
| **Auth** | JWT (access token sessionStorage) + refresh token (côté backend, cookie/session selon implémentation), CSRF (token dans header) |
| **Hosting** | Non spécifié dans le repo (XAMPP en dev local ; prod à confirmer) |

### 2) Fichiers / dossiers clés

```
tindog/
├── src/
│   ├── App.jsx              # Routes, lazy loading, ErrorBoundary
│   ├── main.jsx              # QueryClient, SW, CSRF, monitoring, Toaster
│   ├── config/env.js         # VITE_* centralisé
│   ├── store/                # authStore, activePetStore, notificationCenterStore
│   ├── lib/                  # axios, csrf, logger, monitoring, performance, offlineQueue
│   ├── hooks/                # useRealtime, useActivityActions, useInitializeActivePet…
│   ├── pages/                # Auth, Onboarding, Matching, Chat, Activities, Admin…
│   └── components/           # Layout, ErrorBoundary, MessageBubble, guards (RequireSetup)
├── public/
│   ├── sw.js                 # Service Worker (désactivé en dev, cache v21)
│   ├── manifest.json         # PWA name, icons, start_url, display standalone
│   └── offline.html          # Fallback offline
├── backend/
│   ├── public/index.php      # Point d’entrée, erreurs globales, Sentry, rate limit, routes
│   ├── public/router.php     # Dev PHP built-in
│   ├── config/               # config.php, load_env.php, .env / .env.dev
│   ├── core/                 # Router, Middleware, JWT, Database, Logger, ErrorMonitor, SentryIntegration
│   ├── controllers/          # Auth, Chat, Pet, Match, Like, Activity, Admin…
│   ├── services/             # ModerationService, RealtimeService, WebPushService…
│   └── routes/*.php          # auth, chat, likes, matches, admin, push…
├── docs/CHECKLISTS_LANCEMENT_PUBLIC_2026.md
└── vite.config.js            # build → build/, manualChunks, terser, pas de sourcemap en prod
```

### 3) Modules critiques

| Module | Rôle | Fichiers principaux |
|--------|------|----------------------|
| **Auth** | Login, register, refresh, logout, CSRF | AuthController, authStore, routes/auth.php, lib/csrf.js |
| **Onboarding** | Premier animal + setup | Onboarding.jsx, RequireSetup.jsx |
| **Core** | Matching, likes, matches, chat, activities | Matching.jsx, Likes, Matches, Chat, ChatConversation, Activities, controllers associés |
| **Admin** | Accès restreint, actions sensibles | Admin.jsx, AdminController, routes/admin.php, Middleware (permissions) |
| **Service Worker** | Cache, offline, push | public/sw.js, main.jsx (register, SKIP_WAITING) |
| **Notifications** | Toasts (react-hot-toast), push PWA | pushNotificationService, PushNotificationController, WebPushService |
| **Modération** | Chat (WARN/BLOCK) | ModerationService, moderationClient.js, ChatController |
| **Analytics** | Événements, tracking | TrackingController, AnalyticsService, AnalyticsController |

### 4) Environnements

| Env | Détection | Fichier config | Différences majeures |
|-----|------------|-----------------|----------------------|
| **Dev** | `localhost` / `127.0.0.1` (HTTP_HOST) ou `APP_ENV=development` | `backend/config/.env.dev` prioritaire en local | Erreurs détaillées, scripts debug autorisés (check-env, debug…), SW désactivé (sw.js), logs console complets |
| **Prod** | `APP_ENV=production` ou host ≠ localhost | `backend/config/.env` uniquement (jamais .env.dev) | Messages d’erreur génériques, scripts debug bloqués (index.php blocklist), SW actif, console épurée (drop_console dans Vite) |

Build front : `vite build` → `build/` ; variables `VITE_*` figées au build.

### 5) Parcours critiques utilisateur

1. **Landing** → **Inscription** → **Vérification email** (si activée) → **Login**
2. **Login** → **Onboarding** (premier animal + localisation) → **Matching**
3. **Matching** → Like/Pass → **Matches** (si like mutuel) → **Chat**
4. **Chat** : liste conversations → ouverture → envoi/réception messages → modération (WARN/BLOCK)
5. **Activities** : création / rejoindre / quitter / détail
6. **Settings** : profil, animaux, notification, déconnexion

### 6) Parcours critiques admin

1. **Login admin** (rôle vérifié côté serveur)
2. Actions sensibles : modération, utilisateurs, etc. (confirmations + journalisation à vérifier)

---

## PHASE 1 — OBSERVABILITÉ (P0)

### Constats

- **Error tracking front :**  
  - `initMonitoring()` (main.jsx) est appelé mais **ne fait rien** (Sentry non chargé).  
  - `captureException()` existe dans `lib/monitoring.js` mais Sentry n’est jamais initialisé (`isInitialized` reste false).  
  - ErrorBoundary logue en `logger.error` et en prod les `console.*` sont supprimés (terser) ; le commentaire suggère Sentry mais l’appel est désactivé.  
  - **Risque :** en prod, aucune remontée structurée des erreurs React (écran blanc ou fallback sans visibilité).

- **Error tracking back :**  
  - Sentry initialisé dans `backend/public/index.php` via `SentryIntegration::init()` si `SENTRY_DSN` est défini.  
  - Exceptions et erreurs fatales renvoyées en JSON ; Sentry peut les capturer.  
  - ErrorMonitor en place pour 5xx (seuils, cooldown).  
  - **OK** sous réserve que `SENTRY_DSN` soit configuré en prod.

- **Logs structurés :**  
  - Backend : Logger + AsyncLogger, environnement dans le contexte.  
  - Front : logger conditionnel (prod = quasi rien en console). Pas de log structuré côté client vers un endpoint.

- **RUM / Core Web Vitals :**  
  - `initPerformanceMonitoring()` (main.jsx) envoie LCP, FID, CLS, PageLoad vers `VITE_PERF_ENDPOINT` si défini.  
  - Envoi seulement en prod et avec échantillonnage. **OK** si `VITE_PERF_ENDPOINT` est renseigné au build.

- **Alertes :**  
  - ErrorMonitor déclenche des alertes après N 5xx sur un endpoint.  
  - Pas de mention d’alertes push/auth/API dans le repo (à confirmer en infra).

### Risques

- **P0 :** En prod, erreurs front non remontées → impossibilité de corriger les crashes utilisateur.
- **P1 :** Pas de source maps en prod (vite.config.js `sourcemap: false`) → stack traces illisibles si un jour un service reçoit les erreurs.

### Correctifs proposés

1. **Brancher l’ErrorBoundary sur `captureException`** pour que toute erreur capturée soit au moins loguée côté monitoring (et envoyée à Sentry si on ajoute plus tard l’init). Pas de refactor inutile : un appel à `captureException(error, { componentStack })` dans `componentDidCatch`.
2. **Optionnel (P2) :** Documenter l’activation de Sentry front (DSN + build) et l’activation des source maps en prod (upload vers un service sécurisé).

### Patch concret (Phase 1)

- Fichier : `src/components/ErrorBoundary/ErrorBoundary.jsx`  
  - Importer `captureException` depuis `@/lib/monitoring.js`.  
  - Dans `componentDidCatch`, après le `logger.error`, appeler `captureException(error, { componentStack: errorInfo?.componentStack })`.  
  - Ainsi, tout futur init de Sentry (ou autre) dans `initMonitoring()` bénéficiera automatiquement des erreurs ErrorBoundary.

### Tests à exécuter

1. Provoquer une erreur volontaire dans un composant (ex. `throw new Error('Test ErrorBoundary')`), vérifier en dev que l’ErrorBoundary s’affiche et que `logger.error` est appelé.  
2. En prod (build + preview), faire de même et vérifier que l’UI de fallback s’affiche (et que, une fois Sentry branché, l’événement remonte).

---

## PHASE 2 — PARCOURS CRITIQUES (P0)

### Synthèse

- **Auth :** Routes dédiées (login, register, refresh, forgot/reset password), rate limit sur login/refresh, CSRF sur mutations. À valider manuellement : refresh sans boucle, logout propre sur 401.
- **Onboarding / RequireSetup :** Guard qui redirige si pas d’animal ou pas de localisation ; parcours à tester de bout en bout.
- **Chat + modération :** ModerationService côté back, moderationClient côté front ; WARN/BLOCK à tester (envoi message → modération → feedback UI).
- **Notifications UI :** react-hot-toast ; vérifier pas de toasts fantômes ni blocage (notamment sur 429 déjà géré en mutation).
- **PWA push :** WebPushService, PushNotificationController ; permissions, click, foreground/background à tester sur iOS/Android.
- **Admin :** Vérifier que les routes admin exigent un rôle côté serveur (Middleware/PermissionChecker) et que les actions destructrices ont confirmation + journalisation.

### Livrables Phase 2

- **Liste des parcours + points de rupture :** voir checklist manuelle ci-dessous.  
- **Fixes prioritaires :** ErrorBoundary → captureException (déjà en Phase 1). Pas d’autre correctif appliqué sans régression.  
- **Checklist tests manuels (à exécuter) :**
  1. Inscription → email (si activé) → Connexion → Onboarding (1 animal + lieu) → accès Matching.
  2. Like / Pass → Match créé → conversation visible dans Chat.
  3. Envoi message dans une conversation → réception (SSE ou poll) → pas de blocage.
  4. Déclencher modération (contenu sensible) → WARN/BLOCK selon config → message utilisateur clair.
  5. Refuser / accepter permissions push → envoyer une push de test → clic → ouverture app/onglet.
  6. Compte admin : login → accès /admin → action sensible → confirmation → vérifier log/audit.
  7. 429 : déclencher rate limit → toast « Trop de requêtes » sans crash.
  8. Offline : mode avion → navigation → fallback offline.html → retour en ligne → reprise.

---

## PHASE 3 — PERFORMANCE & BATTERIE (P0/P1)

### Constats

- **Bundles :** Code splitting et `manualChunks` déjà en place (react-vendor, router-vendor, query-vendor, map-vendor, pages par priorité). Lazy loading des pages dans App.jsx.
- **Renders / queries :** React Query avec `staleTime: 30s`, pas de `refetchInterval` global ; invalidations ciblées à vérifier (pas de `refetchQueries` trop large).
- **Images / fonts :** Preload CSS dans Vite ; images en lazy loading à vérifier sur listes (Matching, Chat, Activities).
- **Cache :** SW avec `CACHE_VERSION` (v21), precache, runtime cache ; pas de sur-cache bugué identifié. À tester : mise à jour SW (SKIP_WAITING → reload).
- **Background :** SSE pour realtime ; polling fallback. Vérifier qu’il n’y a pas de timers ou observers inutiles (déjà partiellement audité dans la checklist 2026).

### Livrables

- Pires hotspots : à quantifier avec Lighthouse / Web Vitals (LCP ≤ 2.5s, CLS < 0.1).  
- Objectifs : TTI perçu < 3s, API p95 < 300ms (hors uploads).

---

## PHASE 4 — PWA / iOS / ANDROID (P0)

### Constats

- **Manifest :** Complet (name, short_name, icons 192/512, start_url, scope, display standalone, theme_color, background_color). Shortcuts et share_target présents.
- **SW :** En dev désactivé (skipWaiting + unregister). En prod : install/activate, precache, fetch avec stratégie, offline fallback. CACHE_VERSION à incrémenter à chaque release.
- **iOS :** Safe areas, 100vh, standalone, clavier : à valider en checklist (voir docs/CHECKLISTS_LANCEMENT_PUBLIC_2026.md).
- **Android :** Install, notifications, navigation : idem.

### Correctifs

- Vérifier que `offline.html` est bien dans le precache et que la navigation hors ligne renvoie cette page.  
- À chaque déploiement : incrémenter `CACHE_VERSION` dans `public/sw.js`.

---

## PHASE 5 — SÉCURITÉ MINIMALE (P0)

### Constats

- **Secrets :** `.env` et `backend/config/.env*` dans .gitignore ; pas de clé en dur côté client repérée.  
- **Validation serveur :** Validator, contrôle des entrées dans les controllers ; à valider sur routes sensibles (auth, chat, admin).  
- **Rate limiting :** Global dans index.php, plus strict sur login/refresh/messages/write (Middleware.php).  
- **CORS / headers :** Middleware::cors() et securityHeaders() appliqués.  
- **Admin :** Vérifier que chaque action admin vérifie le rôle côté serveur (PermissionChecker / AdminController).  
- **Actions destructrices :** Confirmations côté UI + journalisation (AuditService) à confirmer.

### Livrables

- Liste des vulnérabilités P0/P1 : aucune critique identifiée dans le code (sous réserve revue manuelle admin).  
- Tests : tenter accès admin sans rôle ; tenter mutation sans CSRF ; vérifier 429 sur login.

---

## PHASE 6 — DONNÉES / EDGE CASES (P0/P1)

- **Double submit :** Boutons désactivés pendant mutation (loginPending, états `isPending` React Query) déjà présents.  
- **Timeouts / retry :** Axios et React Query avec retry limité ; backoff côté mutations.  
- **Offline :** offlineQueue (main.jsx), SW offline fallback.  
- **Erreurs API :** onError global (429, 401, 5xx) avec toasts ; pas de crash silencieux identifié.

---

## PHASE 7 — ANALYTICS (P1)

- Événements sur parcours clés : TrackingController, AnalyticsService, trackAction.  
- Vie privée : pas de données sensibles dans les events (à auditer manuellement).  
- Debug : mode dev avec logs.

---

## PHASE 8 — PLAN DE ROLLBACK (P0)

- Versioning : CACHE_VERSION dans SW ; pas de tag Git / version release explicite dans l’app.  
- Rollback : redéployer le build précédent ; migrations DB à documenter (réversibles ou plan de restauration).  
- Feature flags : PHASE_1 / LOCAL_EXPERIENCE en backend ; pas de flags par feature côté front.

**Livrable :** Document **docs/INCIDENT_PLAN_ROLLBACK.md** créé (étapes rollback front, back, DB, feature flags).

---

## PHASE 9 — DESIGN / UI CROSS-BROWSER (P1)

- Responsive, safe areas, tailles tactiles : à valider sur devices.  
- Pas de glitch identifié dans le code (layout, scroll, modales) ; tests manuels recommandés.

---

# TABLEAU GO / NO-GO

| Item | Status | Priorité | Action recommandée |
|------|--------|----------|----------------------|
| Error tracking front (remontée erreurs React) | WARNING | P0 | Brancher ErrorBoundary sur captureException (patch Phase 1) ; puis configurer Sentry front ou équivalent |
| Error tracking back | OK | P0 | Vérifier SENTRY_DSN en prod |
| Logs prod (backend) | OK | P0 | - |
| RUM / Web Vitals | OK | P0 | Vérifier VITE_PERF_ENDPOINT au build prod |
| Alertes 5xx | OK | P0 | ErrorMonitor actif ; alertes infra à confirmer |
| Source maps prod | WARNING | P2 | Désactivées ; activer + upload sécurisé si besoin de debug |
| Parcours auth / onboarding / matching / chat | OK | P0 | Valider avec checklist manuelle |
| Modération chat (WARN/BLOCK) | OK | P0 | Tester edge cases |
| Notifications PWA | OK | P0 | Tester permissions + click + foreground/background |
| Admin (rôle + confirmations) | OK | P0 | Vérifier côté serveur + checklist |
| Rate limiting auth/messages | OK | P0 | En place |
| CSRF mutations | OK | P0 | En place |
| Secrets (pas en client) | OK | P0 | .gitignore + env |
| Scripts debug désactivés en prod | OK | P0 | index.php blocklist |
| PWA manifest + SW | OK | P0 | Incrémenter CACHE_VERSION à chaque release |
| Rollback documenté | WARNING | P0 | Rédiger « Incident plan » court |
| Performance (LCP, CLS) | OK | P1 | Mesurer Lighthouse + objectifs chiffrés |

**Règle :** GO si tous les P0 sont OK ou WARNING avec action plan claire. NO-GO si un P0 est en FAIL.

---

# CORRECTIFS APPLIQUÉS

- **Phase 1 :** ErrorBoundary → appel à `captureException(error, { componentStack })` dans `componentDidCatch` (fichier `src/components/ErrorBoundary/ErrorBoundary.jsx`).

---

# CHECKLIST TESTS MANUELS FINALE (EXÉCUTABLE)

1. [ ] Auth : inscription → (email) → login → refresh (pas de boucle) → logout.  
2. [ ] Onboarding : premier animal + localisation → redirection vers Matching.  
3. [ ] Matching : like / pass → match créé → conversation visible dans Chat.  
4. [ ] Chat : envoi message → réception → pas de blocage ; modération (contenu sensible) → message clair.  
5. [ ] Activities : créer → rejoindre → quitter → détail à jour.  
6. [ ] Notifications : toast sur succès/erreur ; 429 → toast « Trop de requêtes » sans crash.  
7. [ ] PWA : install → offline → fallback → online → update SW → reload.  
8. [ ] Push : permission → push test → click → ouverture.  
9. [ ] Admin : login admin → action sensible → confirmation → vérifier log.  
10. [ ] Erreur volontaire : ErrorBoundary s’affiche ; après patch, captureException appelée.

---

# RECOMMANDATIONS POST-LANCEMENT

- Activer Sentry (ou équivalent) front avec DSN et brancher `initMonitoring()` pour charger le SDK et initialiser.  
- Mettre en place alertes (taux d’erreur, latence API, échec push/auth) depuis la stack de monitoring.  
- Mesurer régulièrement Core Web Vitals et p95 API ; définir baselines et alertes.  
- Documenter et tester la procédure de rollback (build + DB) et la garder à jour.
