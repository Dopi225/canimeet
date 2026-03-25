# Debug : Console et Network

## Modifications récentes (réduction du bruit)

- **Layout** : suppression du `console.log` sur le clic « Mes animaux » (bottom nav).
- **RequireSetup** : suppression du `console.log` à chaque changement de route.
- **React Query** (main.jsx) : les erreurs **401** et **429** ne sont plus loguées en double (déjà gérées par axios / toasts). Les autres erreurs sont loguées en une ligne (message court).

## Ce qu’il faut regarder dans l’onglet Network

1. **Requêtes en rouge (échouées)**
   - **401** : token expiré ou invalide → axios tente un refresh puis rejoue la requête. Si beaucoup de 401, vérifier que le backend renvoie bien un nouveau token sur `POST /api/auth/refresh`.
   - **404** : route ou ressource inexistante (ex. mauvaise URL, ID invalide).
   - **500** : erreur serveur → regarder les logs PHP (backend).

2. **CORS**
   - En dev, le front est sur `http://localhost:5173` et le backend sur `http://localhost:8000`.
   - Les appels passent par le **proxy Vite** (`/api` → `localhost:8000`), donc pas de CORS entre navigateur et backend pour `/api`.
   - Si tu vois des erreurs CORS, vérifier que tu n’appelles pas directement `http://localhost:8000` depuis le front (utiliser des URLs relatives `/api/...`).

3. **Requêtes en double ou en boucle**
   - Vérifier les **refetchInterval** / **refetchOnWindowFocus** dans les `useQuery` (Layout, RequireSetup, etc.).
   - Trop de requêtes identiques = souvent un composant qui monte plusieurs fois ou des dépendances de query qui changent en permanence.

## Ce qu’il faut regarder dans la Console

1. **`Query error` / `Mutation error`**
   - Viennent de React Query (main.jsx). Le message affiché est court (sans tout l’objet error).
   - Les 401 ne sont plus logués ici pour éviter le bruit.

2. **`[authApi.xxx] Erreur:` ou `[activityApi.xxx] Erreur:`**
   - Viennent de `src/services/api.js` (catch des appels API). Une erreur = un log par appel qui échoue.

3. **Erreurs 404 images**
   - Normalement filtrées dans `main.jsx` (pas affichées en console). Si tu en vois encore, une route ou un type d’URL n’est pas couvert.

4. **Native dialog overrides**
   - Message du browser Cursor : « Native dialog overrides installed » → attendu, pas une erreur.

5. **Connexion SSE interrompue**
   - **`The connection to .../realtime/events?lastEventId=... was interrupted while the page was loading`** : message **natif du navigateur** (Chrome/Edge) quand la requête EventSource est annulée pendant le chargement de la page (navigation, refresh, onglet fermé). Ce n’est pas une erreur applicative ; le hook `useRealtime` gère la reconnexion (backoff, `lastEventId`) et ne log qu’en debug dans ce cas. On ne peut pas supprimer ce message côté front.

6. **Erreurs tierces (hors code INWOOF)**
   - **`TypeError: can't access property "language", data.languages[0] is undefined`** (fpTranslator.js) : script partenaire (ex. Fingerprint / traduction). Ce n’est pas une régression de l’app inwoof ; le partenaire doit s’assurer que `data.languages` est un tableau non vide avant d’accéder à `data.languages[0].language`.
   - **`Error: An unexpected error occurred`** (spoofer.js) : script tiers, hors périmètre inwoof.

## Checklist rapide si « beaucoup d’erreurs »

- [ ] Backend bien lancé sur le port 8000 (ou celui configuré).
- [ ] Proxy Vite : dans `vite.config.js`, `proxy['/api'].target` = `http://localhost:8000`.
- [ ] Pas d’URL absolue vers l’API dans le front (pas de `VITE_API_URL` pointant ailleurs en dev si tu utilises le proxy).
- [ ] Token valide : onglet Application → Session Storage → `token` présent après login.
- [ ] Une seule fenêtre / onglet de l’app ouverte (éviter les refresh token concurrents).

Une fois une activité créée, pour le bug « URL change mais l’écran reste sur ActivityDetail » : vérifier que en cliquant sur un lien de la nav (ex. Mes animaux) l’URL devient bien `/pets` et que la page affichée est bien la liste des animaux (pas le détail d’activité). Les correctifs sont dans Layout (sync URL + `v7_startTransition: false`) et dans ActivityDetail (correspondance ID / URL).
