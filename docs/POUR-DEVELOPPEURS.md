# INWOOF — Pour les développeurs

Document d’accueil pour les développeurs et la communauté technique.

---

## Présentation du projet

**INWOOF** (en production ; le projet est aussi connu sous le nom CaniMeet dans la doc historique) est une plateforme de **mise en relation géolocalisée** pour propriétaires d’animaux. Elle permet :

- La création de profils animaux (photos, infos, préférences)
- Un **matching** par localisation, filtres et compatibilité
- Des **likes** et **matchs**, avec messagerie dédiée
- Des **activités** géolocalisées (création et participation)
- Une **modération** (signalement, blocage, modération proactive des messages)
- Un modèle **freemium / premium** (Stripe)

Slogan : *Des chiens qui se rencontrent, des balades qui commencent.*

---

## Architecture en bref

- **Frontend** : React (Vite), React Router, TanStack Query, Zustand, Sass, PWA.
- **Backend** : API REST PHP 8.1+, MySQL/MariaDB, JWT, Server-Sent Events (SSE).
- **Paiement** : Stripe Payment Links (pas de SDK serveur, pas de stockage CB).

Schéma et détails : [docs/ARCHITECTURE_TECHNIQUE.md](ARCHITECTURE_TECHNIQUE.md).

---

## Démarrer en local

1. **Frontend** : `npm install` puis `npm run dev` (Vite proxifie `/api` vers le backend).
2. **Backend** : depuis la racine, `php -S localhost:8000 -t backend/public`.
3. **Base de données** : importer `database/CANIMEET_DATABASE_FINAL.sql` ; voir `database/README.md`.
4. **Configuration** : copier/configurer `backend/config/config.php` (ou `.env`) : DB, JWT, CORS, etc.

Référence complète : [README.md](../README.md) à la racine du dépôt.

---

## Documentation technique

| Document | Contenu |
|----------|---------|
| [ARCHITECTURE_TECHNIQUE.md](ARCHITECTURE_TECHNIQUE.md) | Architecture front/back, structure, flux, sécurité, déploiement |
| [API_DOCUMENTATION.md](API_DOCUMENTATION.md) | Endpoints de l’API REST |
| [STRATEGIE_MONETISATION_FREEMIUM.md](STRATEGIE_MONETISATION_FREEMIUM.md) | Plans et droits (Gratuit / Premium / Éleveur) |
| [REGLES_LIMITATIONS_FREEMIUM.md](REGLES_LIMITATIONS_FREEMIUM.md) | Limites par plan et règles de proximité |
| [MODERATION_STRATEGY_2026.md](MODERATION_STRATEGY_2026.md) | Modération des messages (niveaux, seuils, audit) |

---

## Bonnes pratiques utilisées

- **Sécurité** : JWT, CORS restreint, pas de stockage des données de carte, modération côté serveur, secrets en variables d’environnement.
- **Modération** : décision serveur, stockage par hash pour l’audit (pas de contenu en clair), seuils configurables (env).
- **Qualité** : séparation front/back, services métier côté backend, cache et invalidation côté front (React Query).

---

## Contribution

Les contributions (correctifs, améliorations de doc, propositions d’évolutions) sont les bienvenues. Voir [CONTRIBUTING.md](../CONTRIBUTING.md) à la racine pour les modalités (branches, style, PR).

---

## Contact

- Technique / projet : voir les Mentions légales dans l’app ou contact@inwoof.app.
- Documentation : les fichiers dans `docs/` sont la référence ; en cas d’écart avec le code, privilégier le code et proposer une mise à jour de la doc.
