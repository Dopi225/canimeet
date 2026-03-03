# CaniMeet / INWOOF

> **En production**, l’application est commercialisée sous le nom **INWOOF** (rencontre pour chiens, matchs, promenades, activités).

Plateforme de **mise en relation géolocalisée** pour propriétaires d’animaux. L’application met en avant la **proximité** et la **compatibilité** afin de faciliter des rencontres pertinentes (promenades, socialisation, reproduction), avec messagerie et activités.

---

## Fonctionnement (vue produit)

- **Profils** : gestion de profils d’animaux (photos, informations, préférences).
- **Matching** : suggestions de profils selon la localisation, des filtres et des critères de compatibilité.
- **Interactions** : likes, matches et conversations associées.
- **Activités** : création et participation à des activités géolocalisées.
- **Modération** : signalement, blocage et outils d’administration (selon droits).
- **Freemium & Premium** : plans et limites gérés côté backend (voir section dédiée).

> Le détail des algorithmes internes est volontairement abstrait. Les règles fonctionnelles et les limites restent documentées de manière factuelle.

---

## Freemium & Premium (référence)

Les plans et limites sont appliqués côté backend (et reflétés côté frontend).

Références maintenues :
- `docs/STRATEGIE_MONETISATION_FREEMIUM.md` (plans & droits)
- `docs/REGLES_LIMITATIONS_FREEMIUM.md` (limites + proximité)

Point notable sur la **proximité** :
- En plan gratuit, les profils à moins de 30 km ne sont pas affichés de manière standard ; un profil proche peut apparaître ponctuellement comme aperçu.
- En Premium/Éleveur, les profils proches sont accessibles dans le rayon autorisé.

---

## Architecture technique

### Frontend

- React (Vite)
- React Router
- TanStack Query (cache requêtes)
- Zustand (état global)
- Sass
- PWA (Service Worker + manifest)

### Backend

- PHP (API REST)
- MySQL/MariaDB
- Authentification JWT
- Server-Sent Events (SSE) pour certains événements temps réel

Documentation technique :
- `docs/ARCHITECTURE_TECHNIQUE.md`
- `docs/API_DOCUMENTATION.md`

---

## Structure du dépôt (principaux dossiers)

```
build/          # Frontend compilé (sortie Vite)
backend/        # API PHP (controllers, services, routes, public/)
database/       # Schémas, migrations et scripts SQL/PHP
docs/           # Documentation interne (technique, API, paiement)
public/         # Assets PWA (manifest, sw.js, offline.html…)
src/            # Frontend React (pages, composants, hooks, store)
uploads/        # Stockage fichiers (profils, animaux, messages)
```

---

## Installation (développement)

### Prérequis

- Node.js (pour le build frontend)
- PHP 8.1+
- MySQL/MariaDB

### 1) Frontend

```bash
npm install
npm run dev
```

Le serveur Vite est configuré pour proxifier `/api` vers le backend (voir `vite.config.js`).

### 2) Backend (exemple en serveur PHP intégré)

Depuis la racine du projet :

```bash
php -S localhost:8000 -t backend/public
```

### 3) Base de données

- Importer `database/CANIMEET_DATABASE_FINAL.sql` (schéma complet).
- Références : `database/README.md`

### 4) Configuration backend

Configurer `backend/config/config.php` (ou partir de `backend/config/config.php.example`) :
- paramètres DB
- secret JWT
- CORS (origines autorisées)
- configuration email (si utilisée)

---

## Déploiement (Apache / hébergement mutualisé)

Le dépôt est structuré pour un déploiement “SPA + API” :

- **Frontend** : copier le contenu de `build/` à la racine web (ex. `public_html/`).
- **Backend** : copier `backend/` dans un sous-dossier (ex. `public_html/backend/`).
- **Uploads** : créer le dossier `uploads/` (et sous-dossiers) avec des permissions adaptées.
- **Routing** : utiliser `.htaccess` pour le routage SPA + accès API (selon serveur).

Une fois déployé, un endpoint de santé est disponible :
- `backend/public/healthz.php`

---

## Paiement (Stripe)

Le backend prévoit une intégration Stripe basée sur **Payment Links** (sans SDK côté serveur).

Références :
- `docs/GUIDE_IMPLEMENTATION_MONETISATION.md`
- `docs/INSTALLATION_STRIPE.md`

---

## Notes de sécurité

- Ne jamais versionner les secrets (DB, JWT, Stripe, SMTP).
- Restreindre les origines CORS en production.
- Protéger les répertoires d’uploads (pas d’exécution de scripts).


