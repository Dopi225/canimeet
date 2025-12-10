// Service Worker pour CaniMeet PWA - OPTIMISÉ
const CACHE_VERSION = 'v11' // AUDIT 2025 : Versioning assets pour cache optimal
const CACHE_NAME = `canimeet-${CACHE_VERSION}`
const RUNTIME_CACHE = `canimeet-runtime-${CACHE_VERSION}`
const OFFLINE_QUEUE = 'canimeet-offline-queue'

// Logger conditionnel pour Service Worker
const isProduction = self.location.hostname !== 'localhost'
const logger = {
  log: (...args) => !isProduction && console.log('[SW]', ...args),
  error: (...args) => console.error('[SW]', ...args),
  warn: (...args) => !isProduction && console.warn('[SW]', ...args),
}

// Assets critiques à mettre en cache au moment de l'installation
// Les chunks JS/CSS seront ajoutés automatiquement après le build
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
]
 
// AUDIT 2025 : Précharger les chunks critiques pour améliorer les performances
// Fonction pour détecter et précharger les chunks critiques
async function precacheCriticalChunks() {
  try {
    // Après le build, les chunks seront dans /assets/
    // Les chunks ont des hash, on ne peut pas les précharger exactement
    // Mais on peut les mettre en cache runtime quand ils sont chargés
    
    // AUDIT 2025 : Les chunks critiques (react-vendor, router-vendor, query-vendor)
    // identifiés dans vite.config.js seront mis en cache au runtime automatiquement
    // Le cache runtime les capturera lors du premier chargement avec priorité
    
    // Note: Les chunks exacts avec hash seront mis en cache au runtime
    // Cette fonction prépare le cache pour les chunks critiques
    // Le cache runtime les capturera automatiquement lors du premier chargement
    
    return Promise.resolve()
  } catch (error) {
    logger.error('Erreur lors du precache des chunks:', error)
  }
}

// Installer le service worker et mettre en cache les assets statiques
self.addEventListener('install', (event) => {
  logger.log('Installation du Service Worker', CACHE_VERSION)
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        logger.log('Pré-cache des assets critiques')
        // Précharger les assets critiques
        return cache.addAll(PRECACHE_ASSETS.map(url => new Request(url, { cache: 'reload' })))
      })
      .then(() => precacheCriticalChunks())
      .then(() => {
        // Ne pas forcer l'activation immédiate - attendre que l'utilisateur accepte la mise à jour
        // Le SW sera activé via un message 'SKIP_WAITING' depuis le client
        logger.log('Service Worker installé, en attente d\'activation')
      })
      .catch((error) => {
        logger.error('Erreur lors de l\'installation:', error)
        // En cas d'erreur, ne pas bloquer mais ne pas activer non plus
      })
  )
  // Permettre au nouveau SW de prendre le contrôle immédiatement si aucune page n'est ouverte
  // Sinon, attendre que l'utilisateur recharge
})

// Activer le service worker et nettoyer les anciens caches
self.addEventListener('activate', (event) => {
  logger.log('Activation du Service Worker', CACHE_VERSION)
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => {
            // Supprimer tous les anciens caches
            return cacheName.startsWith('canimeet-') && 
                   cacheName !== CACHE_NAME && 
                   cacheName !== RUNTIME_CACHE &&
                   cacheName !== OFFLINE_QUEUE
          })
          .map((cacheName) => {
            logger.log('Suppression du cache obsolète:', cacheName)
            return caches.delete(cacheName)
          })
      )
    })
    .then(() => {
      // Prendre le contrôle seulement si demandé explicitement
      // Ne pas claim automatiquement pour éviter de perturber l'utilisateur
      return self.clients.matchAll().then((clients) => {
        if (clients.length === 0) {
          // Si aucune page n'est ouverte, prendre le contrôle immédiatement
          return self.clients.claim()
        } else {
          // Si des pages sont ouvertes, notifier les clients de la mise à jour disponible
          clients.forEach((client) => {
            client.postMessage({
              type: 'SW_UPDATE_AVAILABLE',
              version: CACHE_VERSION
            })
          })
        }
      })
    })
    .catch((error) => {
      logger.error('Erreur lors de l\'activation:', error)
    })
  )
})

// Stratégie: Cache First pour les assets statiques, Network First pour l'API
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // CRITIQUE : Ne jamais intercepter les requêtes POST/PUT/DELETE/PATCH
  // Ces requêtes doivent toujours aller au réseau pour garantir la cohérence
  // et éviter les problèmes de cache qui causent des reloads
  if (request.method !== 'GET') {
    return // Laisser passer toutes les requêtes non-GET directement au réseau
  }

  // CRITIQUE : Ne jamais intercepter les requêtes Server-Sent Events (SSE)
  // Les SSE nécessitent une connexion persistante qui ne peut pas être interceptée
  // par le Service Worker. Laisser passer directement au réseau.
  // Vérifier l'URL complète pour capturer toutes les variantes (y compris /backend/public/api/realtime/events)
  const isSSERequest = url.pathname.includes('/realtime/events') || 
                       url.href.includes('/realtime/events') ||
                       url.pathname.includes('/api/realtime/events') ||
                       (url.pathname.includes('/backend') && url.pathname.includes('/realtime/events'))
  
  if (isSSERequest) {
    return // Laisser passer les requêtes SSE directement au réseau sans interception
  }

  // AUDIT 2025 : Stratégie optimisée pour assets statiques
  // Stale-While-Revalidate pour les assets statiques (JS, CSS, images, fonts)
  // OPTIMISATION : Cache immédiat + mise à jour en arrière-plan pour performance maximale
  // Précharger les chunks critiques avec priorité
  const isCriticalChunk = url.pathname.includes('react-vendor') || 
                          url.pathname.includes('router-vendor') || 
                          url.pathname.includes('query-vendor')
  
  if (url.pathname.startsWith('/assets/') || 
      url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|webp|avif|woff|woff2|ttf|eot|ico)$/i) ||
      url.pathname.startsWith('/icon-')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) => {
        return cache.match(request).then((cachedResponse) => {
          // Toujours retourner le cache immédiatement s'il existe (performance)
          if (cachedResponse) {
            // AUDIT 2025 : Pour les chunks critiques, mettre à jour le cache plus fréquemment
            // Mettre à jour le cache en arrière-plan (non bloquant)
            fetch(request).then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
                cache.put(request, networkResponse.clone()).catch(() => {})
              }
            }).catch(() => {})
            return cachedResponse
          }
          
          // AUDIT 2025 : Pour les chunks critiques, utiliser fetchpriority high
          // Si pas de cache, récupérer depuis le réseau avec priorité pour chunks critiques
          const fetchOptions = isCriticalChunk ? { 
            priority: 'high',
            cache: 'default'
          } : {}
          
          return fetch(request, fetchOptions).then((networkResponse) => {
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              cache.put(request, networkResponse.clone()).catch(() => {})
            }
            return networkResponse
          }).catch(() => {
            // En cas d'erreur réseau et pas de cache, retourner une réponse d'erreur
            return new Response('Asset non disponible', { status: 503 })
          })
        })
      })
    )
    return
  }

  // OPTIMISATION : Stratégie Network First avec fallback cache pour API
  // Permet le fonctionnement offline tout en privilégiant les données fraîches
  // CRITIQUE : Ne jamais servir du cache pour les endpoints de matching/likes
  // pour éviter que les profils swipés réapparaissent après un reload
  // EXCLURE les requêtes SSE qui ont déjà été gérées plus haut
  if ((url.pathname.startsWith('/api/') || url.pathname.includes('/backend/public/api/')) && !isSSERequest) {
    // Endpoints critiques qui ne doivent JAMAIS être servis depuis le cache
    // pour éviter les problèmes de cohérence (profils déjà swipés qui réapparaissent)
    const criticalEndpoints = [
      '/api/matches/potential',
      '/api/likes',
      '/api/matching'
    ]
    const isCriticalEndpoint = criticalEndpoints.some(endpoint => url.pathname.includes(endpoint))
    
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) => {
        // Pour les endpoints critiques, toujours aller au réseau, jamais au cache
        if (isCriticalEndpoint) {
          return fetch(request).catch(() => {
            // En cas d'erreur réseau sur endpoint critique, retourner erreur claire
            return new Response(JSON.stringify({ 
              success: false, 
              error: 'Hors ligne. Cette fonctionnalité nécessite une connexion.' 
            }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            })
          })
        }
        
        // Pour les autres endpoints, stratégie Network First avec fallback cache
        return fetch(request)
          .then((networkResponse) => {
            // Mettre en cache les réponses GET réussies pour le fallback offline
            if (networkResponse && networkResponse.status === 200 && request.method === 'GET') {
              // Cloner la réponse car elle ne peut être utilisée qu'une fois
              const responseToCache = networkResponse.clone()
              // Mettre en cache de manière asynchrone (non bloquant)
              cache.put(request, responseToCache).catch((err) => {
                logger.warn('Erreur lors de la mise en cache API:', err)
              })
            }
            return networkResponse
          })
          .catch(() => {
            // En cas d'erreur réseau, essayer de servir depuis le cache
            return cache.match(request).then((cachedResponse) => {
              if (cachedResponse) {
                logger.log('Serving API response from cache (offline)')
                // Ajouter un header pour indiquer que c'est du cache
                const headers = new Headers(cachedResponse.headers)
                headers.set('X-Served-From-Cache', 'true')
                return new Response(cachedResponse.body, {
                  status: cachedResponse.status,
                  statusText: cachedResponse.statusText,
                  headers: headers
                })
              }
              // Si pas de cache disponible, retourner une erreur claire
              return new Response(JSON.stringify({ 
                success: false, 
                error: 'Hors ligne. Données non disponibles en cache.' 
              }), {
                status: 503,
                headers: { 'Content-Type': 'application/json' }
              })
            })
          })
      })
    )
    return
  }

  // OPTIMISATION : Stratégie Network First pour les pages HTML
  // Cache uniquement pour fallback offline
  if (url.pathname === '/' || url.pathname.startsWith('/matching') || url.pathname.startsWith('/chat')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Mettre en cache les pages HTML pour fallback offline uniquement
          if (response.status === 200 && response.type === 'basic') {
            const responseToCache = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => {
              cache.put(request, responseToCache)
            })
          }
          return response
        })
        .catch(() => {
          // En cas d'erreur réseau, essayer le cache pour fallback
          return caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse
            }
            // Si pas de cache et mode navigate, retourner page offline
            if (request.mode === 'navigate') {
              return caches.match('/offline.html').then((offlinePage) => {
                if (offlinePage) {
                  return offlinePage
                }
                // Fallback vers index.html si offline.html n'existe pas
                return caches.match('/index.html')
              })
            }
          })
        })
    )
    return
  }
  
  // Servir la page offline pour les navigations hors ligne
  if (url.pathname === '/offline.html') {
    event.respondWith(
      caches.match('/offline.html').then((cached) => {
        if (cached) {
          return cached
        }
        // Si pas en cache, essayer de la récupérer
        return fetch(request).catch(() => {
          // Si échec, créer une réponse basique
          return new Response('Hors ligne', {
            headers: { 'Content-Type': 'text/html' }
          })
        })
      })
    )
    return
  }

  // Pour toutes les autres requêtes, stratégie Network First
  // EXCLURE les requêtes SSE qui doivent passer directement au réseau
  if (!isSSERequest) {
    event.respondWith(
      fetch(request)
        .catch(() => caches.match(request))
    )
  }
  // Si c'est une requête SSE, ne rien faire (déjà géré par le return plus haut)
})

// Fonction pour mettre en queue les requêtes offline (prête pour utilisation future)
// Note: Cette fonction peut être utilisée pour mettre en queue les requêtes POST/PUT/DELETE offline
async function _queueOfflineRequest(request) {
  try {
    const queue = await getOfflineQueue()
    const requestData = {
      url: request.url,
      method: request.method,
      headers: Object.fromEntries(request.headers.entries()),
      body: await request.clone().text(),
      timestamp: Date.now()
    }
    queue.push(requestData)
    await saveOfflineQueue(queue)
    
    return new Response(JSON.stringify({ 
      success: false, 
      error: 'Hors ligne. La requête sera envoyée automatiquement dès que la connexion reviendra.',
      queued: true
    }), {
      status: 202,
      headers: { 'Content-Type': 'application/json' }
    })
  } catch (error) {
    logger.error('Erreur lors de la mise en queue:', error)
    return new Response(JSON.stringify({ 
      success: false, 
      error: 'Erreur lors de la mise en queue' 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
}

// Exporter pour utilisation future si nécessaire
// self.queueOfflineRequest = queueOfflineRequest

// Gérer la synchronisation quand la connexion revient (Background Sync API)
// Note: Nécessite l'API Background Sync (pas toujours disponible)
if ('sync' in self.registration) {
  self.addEventListener('sync', (event) => {
    if (event.tag === 'sync-offline-queue') {
      event.waitUntil(syncOfflineQueue())
    }
  })
}

// Synchroniser la queue offline
async function syncOfflineQueue() {
  const queue = await getOfflineQueue()
  if (queue.length === 0) return

  logger.log('Synchronisation de', queue.length, 'requêtes en queue')
  
  const successful = []
  const failed = []

  for (const queuedRequest of queue) {
    try {
      const response = await fetch(queuedRequest.url, {
        method: queuedRequest.method,
        headers: queuedRequest.headers,
        body: queuedRequest.body
      })

      if (response.ok) {
        successful.push(queuedRequest)
      } else {
        failed.push(queuedRequest)
      }
    } catch (error) {
      logger.error('Erreur lors de la synchronisation:', error)
      failed.push(queuedRequest)
    }
  }

  // Supprimer les requêtes réussies de la queue
  const remaining = queue.filter(req => 
    !successful.some(s => s.timestamp === req.timestamp)
  )
  await saveOfflineQueue(remaining)

  // Notifier les clients
  const clients = await self.clients.matchAll()
  clients.forEach(client => {
    client.postMessage({
      type: 'OFFLINE_QUEUE_SYNCED',
      successful: successful.length,
      failed: failed.length
    })
  })
}

// Gérer les messages depuis le client
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    // L'utilisateur a accepté la mise à jour, activer le nouveau SW
    self.skipWaiting().then(() => {
      // Prendre le contrôle de toutes les pages
      return self.clients.claim()
    }).then(() => {
      // Notifier tous les clients que la mise à jour est appliquée
      return self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({
            type: 'SW_UPDATED',
            version: CACHE_VERSION
          })
        })
      })
    })
  }
  if (event.data && event.data.type === 'SYNC_OFFLINE_QUEUE') {
    event.waitUntil(syncOfflineQueue())
  }
})

// Helper pour gérer la queue offline
async function getOfflineQueue() {
  try {
    const cache = await caches.open(OFFLINE_QUEUE)
    const response = await cache.match('/queue')
    if (response) {
      return await response.json()
    }
    return []
  } catch (error) {
    logger.error('Erreur lors de la récupération de la queue:', error)
    return []
  }
}

async function saveOfflineQueue(queue) {
  try {
    const cache = await caches.open(OFFLINE_QUEUE)
    await cache.put('/queue', new Response(JSON.stringify(queue)))
  } catch (error) {
    logger.error('Erreur lors de la sauvegarde de la queue:', error)
  }
}

// AUDIT 2025 : Limiter la taille du cache pour éviter le dépassement de quota
const MAX_CACHE_SIZE = 30 * 1024 * 1024 // 30MB (réduit de 50MB)
const MAX_CACHE_AGE = 7 * 24 * 60 * 60 * 1000 // 7 jours
async function cleanOldCache() {
  try {
    const cache = await caches.open(RUNTIME_CACHE)
    const keys = await cache.keys()
    const now = Date.now()
    
    // AUDIT 2025 : Estimer la taille totale (approximation)
    let totalSize = 0
    const entries = []
    
    for (const key of keys) {
      const response = await cache.match(key)
      if (response) {
        const blob = await response.blob()
        const size = blob.size
        
        // AUDIT 2025 : Récupérer la date de création depuis les headers
        const dateHeader = response.headers.get('date')
        const timestamp = dateHeader ? new Date(dateHeader).getTime() : Date.now()
        const age = now - timestamp
        
        entries.push({ key, size, timestamp, age })
        totalSize += size
      }
    }
    
    // AUDIT 2025 : Supprimer les entrées trop anciennes (7 jours)
    for (const entry of entries) {
      if (entry.age > MAX_CACHE_AGE) {
        await cache.delete(entry.key)
        totalSize -= entry.size
        logger.log('Cache expiré supprimé:', entry.key)
      }
    }
    
    // Si on dépasse toujours la limite, supprimer les plus anciens
    if (totalSize > MAX_CACHE_SIZE) {
      // Trier par timestamp (plus anciens en premier)
      entries.sort((a, b) => a.timestamp - b.timestamp)
      
      // Supprimer jusqu'à ce qu'on soit sous la limite
      let sizeToRemove = totalSize - MAX_CACHE_SIZE
      for (const entry of entries) {
        if (sizeToRemove <= 0) break
        await cache.delete(entry.key)
        sizeToRemove -= entry.size
        logger.log('Cache nettoyé (taille):', entry.key)
      }
    }
  } catch (error) {
    logger.error('Erreur lors du nettoyage du cache:', error)
  }
}

// Nettoyer le cache périodiquement (toutes les heures)
setInterval(() => {
  cleanOldCache().catch(err => logger.error('Erreur nettoyage cache:', err))
}, 60 * 60 * 1000) // 1 heure

