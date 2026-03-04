# Contribuer à INWOOF

Merci de votre intérêt pour contribuer au projet INWOOF. Ce document décrit comment proposer des changements et les bonnes pratiques attendues.

---

## Prérequis

- Node.js (pour le frontend)
- PHP 8.1+
- MySQL/MariaDB
- Avoir lu le [README](README.md) et, si besoin, [docs/ARCHITECTURE_TECHNIQUE.md](docs/ARCHITECTURE_TECHNIQUE.md) et [docs/API_DOCUMENTATION.md](docs/API_DOCUMENTATION.md)

---

## Comment contribuer

### Signaler un bug ou proposer une idée

- Ouvrir une issue en décrivant le problème ou la suggestion (étapes pour reproduire, environnement, version si pertinent).

### Proposer une modification du code

1. **Fork** du dépôt (si applicable) ou création d’une **branche** à partir de la branche cible (ex. `main` ou `develop`).
2. **Modifications** : respecter la structure existante (frontend dans `src/`, backend dans `backend/`, config dans `config/` ou `.env.example`).
3. **Tests** : vérifier en local que l’app fonctionne (front + back + base de données) et que les régressions évidentes sont évitées.
4. **Commit** : messages clairs (ex. « fix: correction du calcul de proximité » ou « docs: mise à jour API matching »).
5. **Pull Request** : décrire le but du changement, les fichiers modifiés et, si besoin, les instructions pour tester.

---

## Style et conventions

- **Frontend** : JavaScript/JSX, composants React, style cohérent avec l’existant (nommage, structure des dossiers). Sass pour les styles.
- **Backend** : PHP 8.1+, PSR-like si déjà en usage (autoload, namespaces). Controllers légers, logique métier dans les services.
- **Sécurité** : ne pas introduire de dépendances aux secrets en dur ; utiliser la config / .env. Ne pas désactiver la modération ou les contrôles d’accès sans justification.
- **Documentation** : mettre à jour les fichiers dans `docs/` si votre changement affecte le comportement documenté (API, limites freemium, modération, etc.).

---

## Ce qu’il ne faut pas faire

- Commiter des secrets (mots de passe, clés API, JWT secret, Stripe, etc.). Utiliser `.env.example` pour documenter les variables sans valeurs réelles.
- Modifier les règles de modération ou de limites freemium sans alignement avec la doc de référence (`docs/STRATEGIE_MONETISATION_FREEMIUM.md`, `docs/MODERATION_STRATEGY_2026.md`).
- Introduire des dépendances non nécessaires sans discussion (ouverture d’issue recommandée pour les gros changements).

---

## Questions

Pour toute question sur la contribution, vous pouvez ouvrir une issue ou contacter le mainteneur (coordonnées dans les Mentions légales de l’app ou contact@inwoof.app).

Merci de participer à faire évoluer INWOOF.
