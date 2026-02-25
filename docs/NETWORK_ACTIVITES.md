# Requêtes réseau sur la page Activités (`/activities`)

Quand tu es sur **Activités**, voici ce que l’onglet **Network** doit afficher (en situation normale).

---

## 1. Requêtes venant de la page Activités

| Méthode | URL (après proxy) | Origine | Remarque |
|--------|--------------------|--------|-----------|
| GET | `/activities?upcoming=true` (+ `type`, `city` selon filtres) | `Activities.jsx` – liste des activités | `refetchOnMount: 'always'`, `staleTime: 0` → souvent refetch au chargement |
| GET | `/location` | `Activities.jsx` – ville pour filtres / carte | Cache 5 min |
| GET | `/pets?user_id=...` | `Activities.jsx` – animaux de l’utilisateur | Même `queryKey` que le Layout → partagé avec le Layout (une seule requête côté cache React Query) |
| GET | `/walk-status/nearby?status=walking_now&radius=...&limit=50` | `Activities.jsx` – uniquement en **vue Carte** avec option « En balade » | Toutes les 30 s si activé |

En **vue Liste** sans « En balade » : pas d’appel à `/walk-status/nearby`.

---

## 2. Requêtes venant du Layout (toutes les pages dont Activités)

| Méthode | URL | Rôle |
|--------|-----|------|
| GET | `/pets?user_id=...` | Chien actif (badge header) – **même cache** que la page Activités |
| GET | `/location` | Modal « Tu es toujours ici ? » – **autre queryKey** (`layout-location`) donc **2ème appel** possible pour la même ressource |
| GET | `/conversations` | Nombre de messages non lus |
| GET | `/notifications?limit=50` | Panneau notifications |
| GET | `/notifications/unread-count` ou équivalent | Badge notifications |

Prefetch (en arrière-plan, selon la config) : matching, conversations, matches.

---

## 3. Ce qui peut apparaître en erreur (rouge) et pourquoi

- **401** sur une de ces URLs  
  - Token expiré ou invalide.  
  - Comportement attendu : axios tente un `POST /auth/refresh`, puis rejoue la requête.  
  - Si beaucoup de 401 ou refresh qui échoue → vérifier cookie/session et backend.

- **404** sur `/activities`, `/location`, `/pets`, etc.  
  - Route backend manquante ou URL incorrecte (ex. pas de proxy, mauvais préfixe).  
  - Vérifier que le proxy Vite envoie bien vers le bon host/port (ex. `localhost:8000`).

- **500**  
  - Erreur côté backend (PHP). Regarder les logs du serveur (ex. XAMPP, `backend/logs`).

- **CORS**  
  - En dev, avec le proxy Vite, les requêtes partent du même origine (localhost:5173) vers le proxy qui appelle le backend → pas de CORS navigateur typique.  
  - Si tu vois une erreur CORS, vérifier que tu n’appelles pas directement `http://localhost:8000` depuis le front (tout doit passer par `/api`).

- **Requêtes en double**  
  - **Location** : 2 requêtes GET `/location` possibles (Layout avec `layout-location` + Activities avec `location`). C’est voulu (2 queryKeys différents).  
  - Si tu vois **plus de 2** GET `/location` au chargement, ou des refetch en boucle → vérifier les `queryKey` / `refetchInterval` / `enabled` dans les `useQuery`.

---

## 4. Résumé : ce que tu dois voir en ouvrant `/activities`

- Au moins : **GET /activities**, **GET /location** (1 ou 2), **GET /pets** (1), **GET /conversations**, **GET /notifications** (+ unread count).  
- En vue Carte avec « En balade » : **GET /walk-status/nearby** puis répété toutes les 30 s.

Si une de ces URLs est en **rouge** (erreur), noter le **statut** (401, 404, 500, etc.) et l’**URL exacte** pour cibler le correctif (auth, route backend, proxy, CORS).
