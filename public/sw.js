// Service Worker CaniMeet PWA - VERSION ULTRA PERFORMANTE
const CACHE_VERSION = 'v15';
const CACHE_NAME = `canimeet-${CACHE_VERSION}`;
const RUNTIME_CACHE = `canimeet-runtime-${CACHE_VERSION}`;
const OFFLINE_QUEUE = 'canimeet-offline-queue';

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
      .catch(err => logger.error('Erreur installation:', err))
  );
});

// ACTIVATION
self.addEventListener('activate', (event) => {
  logger.log('Activation SW', CACHE_VERSION);
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter(key => key.startsWith('canimeet-') && key !== CACHE_NAME && key !== RUNTIME_CACHE && key !== OFFLINE_QUEUE)
            .map(key => caches.delete(key).then(() => logger.log('Cache supprimé:', key)))
      ))
      .then(() => self.clients.claim())
  );
});

// FETCH : stratégie ultra-performante
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  if (request.method !== 'GET') return; // Ignore POST/PUT/DELETE

  // SSE
  const isSSE = url.pathname.includes('/realtime/events') || url.href.includes('/realtime/events');
  if (isSSE) return;

  // ASSETS : Stale-While-Revalidate + chunks critiques haute priorité
  const isAsset = url.pathname.startsWith('/assets/') || url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|webp|avif|woff2?|ttf|eot|ico)$/i) || url.pathname.startsWith('/icon-');
  const isCriticalChunk = url.pathname.includes('react-vendor') || url.pathname.includes('router-vendor') || url.pathname.includes('query-vendor');

  if (isAsset) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        const cached = await cache.match(request);
        // Serve cache immédiatement si disponible
        if (cached) {
          // Mise à jour asynchrone du cache
          fetch(request, isCriticalChunk ? { priority: 'high', cache: 'default' } : {})
            .then(resp => { if (resp && resp.status === 200 && resp.type === 'basic') cache.put(request, resp.clone()).catch(() => {}); })
            .catch(() => {});
          return cached;
        }
        // Pas de cache : fetch réseau avec priorité si critique
        try {
          const networkResp = await fetch(request, isCriticalChunk ? { priority: 'high', cache: 'default' } : {});
          if (networkResp && networkResp.status === 200 && networkResp.type === 'basic') cache.put(request, networkResp.clone()).catch(() => {});
          return ensureResponse(networkResp);
        } catch {
          return new Response('Asset non disponible', { status: 503 });
        }
      })
    );
    return;
  }

  // API : Network First avec fallback cache + cache des cartes vues
  const isApi = url.pathname.startsWith('/api/') || url.pathname.includes('/backend/public/api/');
  if (isApi) {
    const criticalEndpoints = ['/api/matches/potential', '/api/likes', '/api/matching'];
    const isCritical = criticalEndpoints.some(ep => url.pathname.includes(ep));
    
    // Endpoints de matching : cache agressif pour cartes déjà vues
    const isMatchingEndpoint = url.pathname.includes('/api/matches/potential') || 
                                url.pathname.includes('/api/matching') ||
                                url.pathname.includes('/matches/potential/prefetch');

    event.respondWith(
      caches.open(RUNTIME_CACHE).then(async (cache) => {
        if (isCritical) {
          try {
            const networkResp = await fetch(request);
            // Pour les endpoints de matching, mettre en cache même si critique
            if (isMatchingEndpoint && networkResp && networkResp.status === 200) {
              cache.put(request, networkResp.clone()).catch(() => {});
            }
            return ensureResponse(networkResp);
          } catch {
            // Pour matching, essayer le cache même si critique
            if (isMatchingEndpoint) {
              const cached = await cache.match(request);
              if (cached) return cached;
            }
            return new Response(JSON.stringify({ success: false, error: 'Hors ligne. Cette fonctionnalité nécessite une connexion.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
          }
        }

        try {
          const networkResp = await fetch(request);
          if (networkResp && networkResp.status === 200) {
            // Cache agressif pour matching et images
            if (isMatchingEndpoint || url.pathname.includes('/uploads/')) {
              cache.put(request, networkResp.clone()).catch(() => {});
            }
          }
          return ensureResponse(networkResp);
        } catch {
          const cached = await cache.match(request);
          return cached || new Response(JSON.stringify({ success: false, error: 'Hors ligne. Données non disponibles.' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
        }
      })
    );
    return;
  }

  // Pages HTML : Network First avec fallback cache
  const isPage = url.pathname === '/' || url.pathname.startsWith('/matching') || url.pathname.startsWith('/chat');
  if (isPage) {
    event.respondWith(
      fetch(request)
        .then(async (resp) => {
          if (resp && resp.status === 200 && resp.type === 'basic') {
            const cache = await caches.open(RUNTIME_CACHE);
            cache.put(request, resp.clone()).catch(() => {});
          }
          return ensureResponse(resp);
        })
        .catch(async () => {
          const cached = await caches.match(request);
          if (cached) return cached;
          const offline = await caches.match('/offline.html');
          return offline || new Response('Hors ligne', { status: 503 });
        })
    );
    return;
  }

  // Fallback global
  event.respondWith(
    fetch(request).catch(async () => (await caches.match(request)) || new Response('Hors ligne', { status: 503 }))
  );
});

// CLEAN CACHE : taille et ancienneté
// Augmenté pour garder plus de cartes et images en cache
const MAX_CACHE_SIZE = 50 * 1024 * 1024; // 50MB (augmenté de 30MB)
const MAX_CACHE_AGE = 7 * 24 * 60 * 60 * 1000; // 7 jours
const MATCHING_CACHE_AGE = 24 * 60 * 60 * 1000; // 1 jour pour les cartes de matching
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

    // Supprimer vieux caches (avec priorité pour matching)
    for (const entry of entries) {
      const isMatching = entry.key.url && (
        entry.key.url.includes('/api/matches/potential') ||
        entry.key.url.includes('/api/matching') ||
        entry.key.url.includes('/matches/potential/prefetch')
      );
      const maxAge = isMatching ? MATCHING_CACHE_AGE : MAX_CACHE_AGE;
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

// Nettoyage périodique
setInterval(() => cleanOldCache().catch(logger.error), 60 * 60 * 1000);

// MESSAGE EVENT : SKIP_WAITING et SYNC offline
self.addEventListener('message', (event) => {
  if (!event.data) return;
  if (event.data.type === 'SKIP_WAITING') self.skipWaiting().then(() => self.clients.claim());
});
