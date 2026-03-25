const IS_DEV = self.location.hostname === 'localhost';

/* ============================================================
   ⛔ SERVICE WORKER DÉSACTIVÉ EN DEV
   ============================================================ */
if (IS_DEV) {
  self.addEventListener('install', () => {
    self.skipWaiting();
  });

  self.addEventListener('activate', (event) => {
    event.waitUntil(
      (async () => {
        try {
          await self.registration.unregister();
          // Ne pas appeler client.navigate après unregister : ce SW n'est plus actif → erreur "not the client's active service worker"
        } catch {
          // Ignorer (quota, etc.)
        }
      })()
    );
  });

  // ⛔ Aucun fetch, aucun cache, aucun push en dev
  self.addEventListener('fetch', () => {});
  self.addEventListener('push', () => {});
  self.addEventListener('sync', () => {});
  self.addEventListener('message', () => {});

/* ============================================================
   ✅ SERVICE WORKER PROD (LOGIQUE INCHANGÉE)
   ============================================================ */
} else {
  // Service Worker INWOOF PWA - VERSION ULTRA PERFORMANTE
// ⚠️ À CHAQUE DÉPLOIEMENT : incrémenter CACHE_VERSION ci-dessous pour invalider les caches clients (ex. v21 → v22).
const CACHE_VERSION = 'v21';
const CACHE_NAME = `inwoof-${CACHE_VERSION}`;
const RUNTIME_CACHE = `inwoof-runtime-${CACHE_VERSION}`;
const OFFLINE_QUEUE = 'inwoof-offline-queue';

// Logger conditionnel
const isProduction = self.location.hostname !== 'localhost';
const logger = {
  log: (...args) => !isProduction && console.log('[SW]', ...args),
  warn: (...args) => !isProduction && console.warn('[SW]', ...args),
  error: (...args) => console.error('[SW]', ...args),
};

// Assets critiques + offline page
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/offline.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
];

// UTILITAIRE : s'assurer qu'on renvoie toujours un Response
function ensureResponse(response) {
  return response instanceof Response
    ? response
    : new Response('Hors ligne ou ressource non disponible', { status: 503 });
}

// INSTALLATION
self.addEventListener('install', (event) => {
  logger.log('Installation SW', CACHE_VERSION);
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(PRECACHE_ASSETS.map(url => new Request(url, { cache: 'reload' }))))
      .then(() => logger.log('Pré-cache terminé'))
      // Ne pas activer immédiatement pour éviter une rupture utilisateur
      .catch(err => logger.error('Erreur installation:', err))
  ); 
});

// ACTIVATION
self.addEventListener('activate', (event) => {
  logger.log('Activation SW', CACHE_VERSION);
  event.waitUntil((async () => {
    // Accélère les navigations : le navigateur peut précharger la requête pendant le boot du SW
    try {
      if (self.registration?.navigationPreload) {
        await self.registration.navigationPreload.enable();
        logger.log('Navigation preload activé');
      }
    } catch (e) {
      logger.warn('Navigation preload non supporté:', e);
    }

    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter(key => key.startsWith('inwoof-') && key !== CACHE_NAME && key !== RUNTIME_CACHE && key !== OFFLINE_QUEUE)
        .map(key => caches.delete(key).then(() => logger.log('Cache supprimé:', key)))
    );

    await self.clients.claim();
    cleanOldCache().catch(logger.error);

    // Notifier les clients que le SW est actif (permet à l'app de recharger si nécessaire)
    try {
      const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      clients.forEach((client) => {
        try {
          client.postMessage({ type: 'SW_UPDATED', version: CACHE_VERSION });
        } catch {
          // ignore
        }
      });
    } catch {
      // ignore
    }
  })());
});

// FETCH : stratégie ultra-performante
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return; // Ignore POST/PUT/DELETE

  // NAVIGATION (SPA) : Network First + Navigation Preload + fallback cache (app shell)
  // -> Rend l'app "instantanée" au relancement et robuste hors ligne pour toutes les routes
  const isSameOrigin = url.origin === self.location.origin;
  if (request.mode === 'navigate' && isSameOrigin) {
    event.respondWith((async () => {
      const cache = await caches.open(RUNTIME_CACHE);
      try {
        // Si navigation preload disponible, on la consomme en priorité
        const preloadResp = await event.preloadResponse;
        if (preloadResp) {
          if (preloadResp.status === 200 && preloadResp.type === 'basic') {
            cache.put(request, preloadResp.clone()).catch(() => {});
          }
          return ensureResponse(preloadResp);
        }

        // Sinon, fetch réseau classique
        const networkResp = await fetch(request);
        if (networkResp && networkResp.status === 200 && networkResp.type === 'basic') {
          cache.put(request, networkResp.clone()).catch(() => {});
        }
        return ensureResponse(networkResp);
      } catch {
        // Fallback : d'abord la navigation en cache, sinon l'app shell
        const cachedNav = await cache.match(request);
        if (cachedNav) return cachedNav;
        const shell =
          (await caches.match('/index.html')) ||
          (await caches.match('/')) ||
          (await caches.match('/offline.html'));
        return shell || new Response('Hors ligne', { status: 503 });
      }
    })());

    // 👇 Empêche l’annulation prématurée du preload
    event.waitUntil(
      (async () => {
        try {
          await event.preloadResponse;
        } catch (e) {
          logger.warn('Erreur preload:', e);
        }
      })()
    );

    return;
  }

  // SSE
  const isSSE = url.pathname.includes('/realtime/events') || url.href.includes('/realtime/events');
  if (isSSE) return;

  // 🔥 PWA ULTRA-RAPIDE : Cache-First pour assets (instantané en PWA)
  // Exclure /api/ pour que /api/uploads/... soient gérés en NetworkOnly (isApi), pas en cache-first
  const isAsset = !url.pathname.startsWith('/api/') && (url.pathname.startsWith('/assets/') || url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|webp|avif|woff2?|ttf|eot|ico)$/i) || url.pathname.startsWith('/icon-'));
  const isCriticalChunk = url.pathname.includes('react-vendor') || url.pathname.includes('router-vendor') || url.pathname.includes('query-vendor') || url.pathname.includes('ui-vendor');
  const isMapVendor = url.pathname.includes('map-vendor'); // 🔥 NOUVEAU : Chunk Leaflet (critique pour carte)
  const isImage = url.pathname.match(/\.(png|jpg|jpeg|gif|svg|webp|avif)$/i);
  
  // 🔥 NOUVEAU : Détecter les tuiles Leaflet (OpenStreetMap) pour cache agressif
  const isLeafletTile = url.hostname.includes('tile.openstreetmap.org') || 
                        url.hostname.includes('tile.openstreetmap.fr') ||
                        url.pathname.match(/\/\d+\/\d+\/\d+\.png$/); // Format /z/x/y.png

  if (isAsset) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        // 🔥 CACHE-FIRST : Servir depuis le cache immédiatement (0ms en PWA)
        const cached = await cache.match(request);
        if (cached) {
          // Pour les tuiles Leaflet : cache permanent (ne changent jamais)
          if (isLeafletTile) {
            return cached; // Pas de mise à jour en arrière-plan pour les tuiles
          }
          // Pour les images, servir immédiatement sans mise à jour en arrière-plan
          if (isImage) {
            return cached;
          }
          // Pour JS/CSS critiques : mise à jour en arrière-plan (Stale-While-Revalidate)
          if (isCriticalChunk || isMapVendor) {
            // 🔥 NOUVEAU : Leaflet est critique, priorité haute
            fetch(request, { priority: 'high', cache: 'default' })
              .then(resp => { 
                if (resp && resp.status === 200 && resp.type === 'basic') {
                  cache.put(request, resp.clone()).catch(() => {});
                }
              })
              .catch(() => {});
          } else {
            // Pour autres assets : mise à jour en arrière-plan
            fetch(request)
              .then(resp => { 
                if (resp && resp.status === 200 && resp.type === 'basic') {
                  cache.put(request, resp.clone()).catch(() => {});
                }
              })
              .catch(() => {});
          }
          return cached;
        }
        // Pas de cache : fetch réseau avec priorité si critique
        try {
          const networkResp = await fetch(request, (isCriticalChunk || isMapVendor) ? { priority: 'high', cache: 'default' } : {});
          if (networkResp && networkResp.status === 200 && networkResp.type === 'basic') {
            // 🔥 NOUVEAU : Cache agressif pour tuiles Leaflet (cache permanent)
            if (isLeafletTile) {
              // Les tuiles ne changent jamais, cache permanent
              cache.put(request, networkResp.clone()).catch(() => {});
            } else {
              cache.put(request, networkResp.clone()).catch(() => {});
            }
          }
          return ensureResponse(networkResp);
        } catch {
          // Pour les tuiles Leaflet, essayer de servir depuis le cache même si fetch échoue
          if (isLeafletTile) {
            const cachedTile = await cache.match(request);
            if (cachedTile) return cachedTile;
          }
          return new Response('Asset non disponible', { status: 503 });
        }
      })
    );
    return;
  }

  // 🔥 STRATÉGIE API STRICTE : NetworkOnly pour toutes les données dynamiques
  // AUCUNE réponse d'API utilisateur n'est servie depuis le cache du Service Worker.
  const isApi = url.pathname.startsWith('/api/') || url.pathname.includes('/backend/public/api/');
  if (isApi) {
    const noCacheRequest = new Request(request, { cache: 'no-store' });
    event.respondWith(
      (async () => {
        try {
          const networkResp = await fetch(noCacheRequest);
          // Ne jamais mettre en cache les réponses d'API
          return ensureResponse(networkResp);
        } catch {
          // Réponse offline explicite pour les appels JSON
          const accept = request.headers.get('accept') || '';
          if (accept.includes('application/json')) {
            return new Response(
              JSON.stringify({
                success: false,
                error: 'Hors ligne. Données non disponibles.',
              }),
              {
                status: 503,
                headers: { 'Content-Type': 'application/json' },
              }
            );
          }
          // Fallback générique
          return new Response('Hors ligne. Données non disponibles.', { status: 503 });
        }
      })()
    );
    return;
  }

  // Fallback global
  event.respondWith(
    fetch(request).catch(async () => (await caches.match(request)) || new Response('Hors ligne', { status: 503 }))
  );
});


// CLEAN CACHE : taille et ancienneté
// 🔥 NOUVEAU : Augmenté pour garder plus de cartes, images et données de balade en cache
const MAX_CACHE_SIZE = 30 * 1024 * 1024; // 30MB (batterie + stockage)
const MAX_CACHE_AGE = 7 * 24 * 60 * 60 * 1000; // 7 jours
const MATCHING_CACHE_AGE = 24 * 60 * 60 * 1000; // 1 jour pour les cartes de matching
const MAP_DATA_CACHE_AGE = 5 * 60 * 1000; // 🔥 NOUVEAU : 5 minutes pour les données de carte (fréquemment mises à jour)
const WALK_STATUS_CACHE_AGE = 2 * 60 * 1000; // 🔥 NOUVEAU : 2 minutes pour les statuts de balade (très fréquemment mis à jour)
async function cleanOldCache() {
  try {
    const cache = await caches.open(RUNTIME_CACHE);
    const keys = await cache.keys();
    const now = Date.now();
    let totalSize = 0;
    const entries = [];

    for (const key of keys) {
      const resp = await cache.match(key);
      if (!resp) continue;
      const blob = await resp.blob();
      const size = blob.size;
      const timestamp = resp.headers.get('date') ? new Date(resp.headers.get('date')).getTime() : now;
      const age = now - timestamp;
      entries.push({ key, size, timestamp, age });
      totalSize += size;
    }

    // 🔥 NOUVEAU : Supprimer vieux caches (avec priorité pour matching, carte et balades)
    for (const entry of entries) {
      if (!entry.key.url) continue;
      
      const isMatching = entry.key.url.includes('/api/matches/potential') ||
                         entry.key.url.includes('/api/matching') ||
                         entry.key.url.includes('/matches/potential/prefetch');
      
      const isMapData = entry.key.url.includes('/api/walk-status/map-data');
      const isWalkStatus = entry.key.url.includes('/api/walk-status/my') ||
                           entry.key.url.includes('/api/walk-status/nearby') ||
                           entry.key.url.includes('/api/walk-status/all');
      
      let maxAge = MAX_CACHE_AGE;
      if (isMatching) maxAge = MATCHING_CACHE_AGE;
      else if (isMapData) maxAge = MAP_DATA_CACHE_AGE;
      else if (isWalkStatus) maxAge = WALK_STATUS_CACHE_AGE;
      
      if (entry.age > maxAge) {
        await cache.delete(entry.key);
        totalSize -= entry.size;
      }
    }

    // Supprimer les plus anciens si dépasse limite
    if (totalSize > MAX_CACHE_SIZE) {
      entries.sort((a, b) => a.timestamp - b.timestamp);
      let toRemove = totalSize - MAX_CACHE_SIZE;
      for (const entry of entries) {
        if (toRemove <= 0) break;
        await cache.delete(entry.key);
        toRemove -= entry.size;
      }
    }
  } catch (e) { logger.error(e); }
}

// Pas de timer global dans le SW:
// le nettoyage est déjà fait à l'activation et évite des réveils périodiques inutiles côté batterie.

// MESSAGE EVENT : SKIP_WAITING et SYNC offline
self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') self.skipWaiting().then(() => self.clients.claim());
  if (event.data.type === 'SYNC_OFFLINE_QUEUE') {
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        clientList.forEach((client) => {
          try {
            client.postMessage({ type: 'SYNC_OFFLINE_QUEUE' });
          } catch {
            // ignore
          }
        });
      })
    );
  }
});

// BACKGROUND SYNC : tenter une synchronisation offline (best effort)
self.addEventListener('sync', (event) => {
  if (event.tag !== 'offline-queue-sync') return;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      clientList.forEach((client) => {
        try {
          client.postMessage({ type: 'SYNC_OFFLINE_QUEUE' });
        } catch {
          // ignore
        }
      });
    })
  );
});

// PUSH NOTIFICATIONS : Recevoir les notifications push même quand l'app est fermée
self.addEventListener('push', (event) => {
  logger.log('[SW] Push notification reçue', event);
  
  const getDefaultActions = (type) => {
    if (type === 'message') return [{ action: 'open', title: 'Ouvrir' }]
    if (type === 'match') return [{ action: 'view', title: 'Voir' }]
    if (type === 'walk') return [{ action: 'open', title: 'Ouvrir' }]
    if (type === 'activity') return [{ action: 'view', title: 'Voir' }]
    return [{ action: 'open', title: 'Ouvrir' }]
  };

  let notificationData = { 
    title: 'INWOOF',
    body: 'Vous avez une nouvelle notification',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'inwoof-notification',
    requireInteraction: false,
    data: {},
    // 🔥 NOUVEAU : Support des types de notifications
    type: null,
  };

  // Parser les données du push
  if (event.data) {
    try {
      const data = event.data.json();
      notificationData = {
        ...notificationData,
        title: data.title || notificationData.title,
        body: data.body || data.message || notificationData.body,
        icon: data.icon || notificationData.icon,
        badge: data.badge || notificationData.badge,
        tag: data.tag || notificationData.tag,
        requireInteraction: data.requireInteraction || false,
        data: data.data || {},
        type: data.type || data.data?.type || null, // 🔥 NOUVEAU : Type de notification
      };
    } catch {
      // Si ce n'est pas du JSON, utiliser comme texte
      notificationData.body = event.data.text() || notificationData.body;
    }
  }

  const resolvedType = notificationData.type || notificationData.data?.type || null;
  if (resolvedType) {
    notificationData.tag = `inwoof-${resolvedType}`;
  }

  const resolvedActions = notificationData.data?.actions?.length
    ? notificationData.data.actions
    : getDefaultActions(resolvedType);

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      const hasVisibleClient = clientList.some((client) => client.visibilityState === 'visible')

      // App au premier plan: on notifie l'UI et on évite la notif système en doublon.
      if (hasVisibleClient) {
        clientList.forEach((client) => {
          try {
            client.postMessage({
              type: 'PUSH_IN_FOREGROUND',
              payload: {
                title: notificationData.title,
                body: notificationData.body,
                tag: notificationData.tag,
                type: resolvedType,
                data: notificationData.data,
              },
            })
          } catch {
            // ignore
          }
        })
        return Promise.resolve()
      }

      return self.registration.showNotification(notificationData.title, {
        body: notificationData.body,
        icon: notificationData.icon,
        badge: notificationData.badge,
        tag: notificationData.tag,
        requireInteraction: notificationData.requireInteraction,
        data: notificationData.data,
        vibrate: [200, 100, 200],
        actions: resolvedActions,
      })
    })
  );
});

// CLICK NOTIFICATION : Ouvrir l'app quand l'utilisateur clique sur une notification
self.addEventListener('notificationclick', (event) => {
  logger.log('[SW] Notification cliquée', event);
  
  event.notification.close();

  const notificationData = event.notification.data || {};
  // 🔥 NOUVEAU : Routes améliorées pour les notifications
  let urlToOpen = notificationData.url || '/';
  
  // 🔥 NOUVEAU : Mapping des types de notifications vers les routes
  const notificationType = notificationData.type || notificationData.notificationType;
  if (notificationType === 'walk' || notificationData.walkId) {
    urlToOpen = '/matching';
  } else if (notificationType === 'match' || notificationData.matchId) {
    urlToOpen = '/matches';
  } else if (notificationType === 'message' || notificationData.conversationId) {
    urlToOpen = notificationData.conversationId ? `/chat/${notificationData.conversationId}` : '/chat';
  } else if (notificationType === 'like' || notificationData.likeId) {
    urlToOpen = '/likes';
  } else if (notificationType === 'activity' || notificationData.activityId) {
    urlToOpen = notificationData.activityId ? `/activities/${notificationData.activityId}` : '/activities';
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      // Si une fenêtre est déjà ouverte, la focus
      for (let i = 0; i < clientList.length; i++) {
        const client = clientList[i];
        // 🔥 NOUVEAU : Vérification plus flexible pour les routes SPA
        if (client.url && (client.url.includes(urlToOpen) || urlToOpen === '/')) {
          if ('focus' in client) {
            return client.focus();
          }
        }
      }
      // Sinon, ouvrir une nouvelle fenêtre
      if (self.clients.openWindow) {
        return self.clients.openWindow(urlToOpen);
      }
    })
  );
});
}