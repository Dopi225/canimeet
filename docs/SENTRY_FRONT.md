# Sentry front (erreurs JavaScript)

L’app envoie les erreurs React (ErrorBoundary + non gérées) à Sentry **si** le DSN est configuré.

## 1. Créer un projet Sentry

1. Va sur [sentry.io](https://sentry.io), crée un compte ou connecte-toi.
2. Crée un projet **JavaScript** (framework : **React**).
3. Récupère le **DSN** (ex. `https://xxx@xxx.ingest.sentry.io/xxx`).

## 2. Configurer le DSN

- **En dev :** dans `.env` ou `.env.local` à la racine du projet :
  ```env
  VITE_SENTRY_DSN=https://xxx@xxx.ingest.sentry.io/xxx
  ```
- **En prod :** définir `VITE_SENTRY_DSN` **au moment du build** (variable d’environnement de ta CI/CD ou serveur). La valeur est figée dans le bundle par Vite.

Redémarre le serveur de dev après avoir ajouté la variable.

## 3. Ce qui est déjà en place

- **Package :** `@sentry/react` (dépendance du projet).
- **Init :** dans `src/lib/monitoring.js`, Sentry est initialisé au démarrage si `VITE_SENTRY_DSN` est défini.
- **ErrorBoundary :** les erreurs React capturées sont envoyées via `captureException()`.
- **Contexte utilisateur :** à la connexion, l’id et le username (sans email) sont envoyés à Sentry ; à la déconnexion, le contexte est effacé.

## 4. Tester

1. Définis `VITE_SENTRY_DSN` et relance `npm run dev`.
2. Dans l’app, provoque une erreur (ex. bouton qui fait `throw new Error('Test Sentry')`).
3. Vérifie dans le dashboard Sentry que l’événement apparaît (quelques secondes de délai possible).

## 5. Optionnel : Session Replay

Pour enregistrer des « replays » de session en cas d’erreur, décommente dans `src/lib/monitoring.js` les lignes :

- `replaysSessionSampleRate`, `replaysOnErrorSampleRate`
- `integrations: [Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true })]`

Cela peut augmenter un peu le volume de données envoyées à Sentry.

## 6. Source maps (optionnel)

Pour des stack traces lisibles en prod, tu peux activer les source maps au build et les envoyer à Sentry avec le plugin Vite :

- [Doc Sentry – Upload des source maps (Vite)](https://docs.sentry.io/platforms/javascript/guides/react/sourcemaps/uploading/vite/)

Sans source maps, les erreurs remontent quand même, mais les numéros de lignes correspondent au code minifié.
