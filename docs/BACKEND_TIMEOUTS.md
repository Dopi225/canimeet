# Backend – Timeouts et performances

## Contexte

Les erreurs **timeout of 10000ms exceeded** côté client peuvent venir de routes backend lentes. Ce document décrit les points sensibles et la configuration recommandée.

## Configuration PHP (XAMPP / production)

- **max_execution_time** : au moins **30** secondes pour les routes qui appellent des APIs externes (géocodage) ou des requêtes lourdes.
- Dans `php.ini` : `max_execution_time = 30` (ou plus si besoin).

## Routes sensibles

### POST `/api/pets` (création d’animal)

- **Contrôleur** : `PetController::create`
- **Ralentissements possibles** : vérification abonnement (`SubscriptionService`), requête d’idempotence (SELECT complexe sur `pets`), INSERT + préférences.
- **Recommandation** : index sur `(user_id, created_at)` sur `pets` si la requête d’idempotence est lente.

### POST `/api/location` (mise à jour localisation)

- **Contrôleur** : `LocationController::updateLocation`
- **Ralentissements possibles** :
  - Appels externes à **Nominatim** (OpenStreetMap) : `reverseGeocode()` (lat/lng → ville) ou `geocodeCity()` (ville → coords). CURL timeout backend : **8 secondes** pour chaque appel.
  - Nominatim peut être lent ou rate-limited ; en cas de pic, prévoir un cache (déjà partiel via `CacheService` pour certaines clés).
- **Côté client** : timeout augmenté à 30 s pour cette route.

## Côté client

- **Axios** : timeout par défaut **25 s** (au lieu de 10 s).
- **Création pet** et **update location** : timeout spécifique **30 s** par requête.

## Flux SSE (Server-Sent Events) – timeouts proxy

Les endpoints **GET `/api/realtime/events`** et **GET `/backend/public/realtime/events`** maintiennent une connexion longue (plusieurs minutes). Si un reverse proxy (Nginx, Cloudflare, Hostinger/LiteSpeed, etc.) impose un timeout de lecture plus court (souvent 60–120 s), il ferme la connexion avant le backend, ce qui provoque des reconnexions côté client.

**Recommandation** : configurer un **timeout de lecture** d’au moins **600–900 secondes** pour ces chemins uniquement.

- **Nginx** (exemple dans un `location`) :
  ```nginx
  location /backend/public/realtime/events {
      proxy_read_timeout 900s;
      proxy_send_timeout 900s;
      proxy_http_version 1.1;
      proxy_set_header Connection "";
      # ... reste de la config proxy
  }
  ```
- **Apache** : selon la version, `ProxyTimeout 900` dans la config du proxy ou via `mod_proxy`.
- **Hostinger / LiteSpeed** : vérifier dans le panneau (timeouts PHP ou proxy) et documenter la valeur appliquée.

Le backend envoie un heartbeat toutes les 15 s et la boucle PHP est limitée à 600 itérations ; sans timeout proxy trop court, la reconnexion automatique côté front (avec `lastEventId`) suffit en cas de coupure réseau.

## En cas de timeouts persistants

1. Vérifier les logs PHP (erreurs, lenteurs).
2. Vérifier les logs Apache/XAMPP (timeouts serveur).
3. Tester Nominatim directement (latence réseau, rate limit).
4. Vérifier les index MySQL sur `pets` (user_id, created_at) et `locations` (user_id).
