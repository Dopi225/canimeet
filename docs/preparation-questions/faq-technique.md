# FAQ technique — INWOOF

Réponses types aux questions techniques (stack, sécurité, performance, déploiement).

---

## Stack technique

**Q : Quelles technologies utilise INWOOF ?**

- **Frontend** : React (Vite), React Router v6, TanStack Query (cache), Zustand (état global), Sass, PWA (Service Worker + manifest).
- **Backend** : PHP 8.1+, API REST, MySQL/MariaDB, JWT pour l’authentification, Server-Sent Events (SSE) pour certains événements temps réel.
- **Paiement** : Stripe (Payment Links ; pas de SDK Stripe côté serveur, pas de stockage de données de carte).
- **Infrastructure** : déploiement type Apache/Nginx, HTTPS.

**Référence** : `README.md`, `docs/ARCHITECTURE_TECHNIQUE.md`.

**Q : Pourquoi PHP et React ?**

- Choix du projet : backend PHP pour l’API (hébergement mutualisé courant, déploiement simple), frontend React pour une SPA moderne, maintenable et évolutive. La séparation front/back permet des déploiements et des évolutions indépendants.

---

## Sécurité

**Q : Comment l’authentification est-elle gérée ?**

- **JWT** (JSON Web Tokens) : émis après login, envoyé dans l’en-tête des requêtes API. Le backend valide le token et associe la requête à l’utilisateur. Pas de session serveur classique pour l’API.

**Q : Les données de paiement sont-elles stockées ?**

- Non. Les paiements passent par **Stripe Payment Links**. L’utilisateur est redirigé vers Stripe ; la carte n’est jamais saisie ni stockée sur nos serveurs. Le backend reçoit les webhooks Stripe pour mettre à jour l’état d’abonnement (actif, annulé, etc.).

**Q : CORS et origines ?**

- Les origines autorisées sont configurées côté backend (config / .env). En production, seules les origines légitimes (domaine de l’app) doivent être autorisées pour limiter les appels cross-origin non désirés.

**Q : Modération et sécurité des échanges ?**

- Modération proactive des messages (voir `docs/MODERATION_STRATEGY_2026.md`) : détection de contenus à risque (insultes, menaces, spam). Les violations sont tracées (hash du contenu, score, décision) sans stocker le message en clair. Signalement et blocage utilisateur disponibles.

**Q : Secrets et configuration ?**

- Les secrets (DB, JWT, Stripe, SMTP) ne sont jamais versionnés. Ils sont dans des fichiers `.env` (exclus du dépôt). En production, `.env` de prod avec valeurs réelles ; ne pas utiliser `.env.dev` en prod.

---

## Performance

**Q : Comment le frontend gère-t-il les requêtes ?**

- **TanStack Query** : cache des requêtes, invalidation ciblée, réduction des appels redondants. Les données sont mises à jour selon les mutations (post, put, delete) et les invalidation queries.

**Q : Temps réel ?**

- **SSE** (Server-Sent Events) pour certains flux (ex. notifications, mises à jour de conversations). Le frontend s’abonne aux événements et met à jour l’UI sans polling systématique.

**Q : PWA et offline ?**

- Service Worker et manifest pour une PWA installable. Une partie des assets et des pages peut être mise en cache pour une utilisation hors ligne partielle (détails selon la config du SW).

**Référence** : `docs/ARCHITECTURE_TECHNIQUE.md`, `docs/CACHE_SYSTEM.md` si présent.

---

## Déploiement

**Q : Comment déployer l’application ?**

- **Frontend** : build Vite (`npm run build`) ; déployer le contenu de `build/` à la racine web (ex. `public_html/`).
- **Backend** : copier le dossier `backend/` (ex. `public_html/backend/`) ; le point d’entrée API est `backend/public/` (router, `index.php`).
- **Uploads** : créer le dossier `uploads/` (et sous-dossiers) avec les permissions adaptées ; pas d’exécution de scripts dans ce répertoire.
- **Routing** : configurer `.htaccess` pour le routage SPA (fallback sur `index.html`) et l’accès à l’API (`/api` → backend).
- **Base de données** : importer le schéma (ex. `database/CANIMEET_DATABASE_FINAL.sql`) ; configurer `backend/config/config.php` ou `.env` (DB, JWT, CORS, Stripe, FRONTEND_URL, etc.).

**Q : Y a-t-il un endpoint de santé ?**

- Oui : `backend/public/healthz.php` pour vérifier que le backend répond.

**Référence** : `README.md` section Déploiement, `docs/ARCHITECTURE_TECHNIQUE.md`.

---

## Résumé

- **Stack** : React (Vite) + PHP API + MySQL + JWT + SSE + Stripe Payment Links.
- **Sécurité** : JWT, CORS restreint, pas de stockage CB, modération messages, secrets en .env.
- **Performance** : React Query, SSE, PWA.
- **Déploiement** : SPA + API, .htaccess, config .env prod.
