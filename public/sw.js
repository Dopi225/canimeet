// Service Worker pour CaniMeet PWA
const CACHE_VERSION = 'v3' // Incrémenter pour forcer la mise à jour
const CACHE_NAME = `canimeet-${CACHE_VERSION}`
const RUNTIME_CACHE = `canimeet-runtime-${CACHE_VERSION}`
const OFFLINE_QUEUE = 'canimeet-offline-queue'

// Assets à mettre en cache au moment de l'installation
const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon-192.png',
  '/icon-512.png',
]

// Installer le service worker et mettre en cache les assets statiques
self.addEventListener('install', (event) => {
  console.log('[SW] Installation du Service Worker', CACHE_VERSION)
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Pré-cache des assets')
        return cache.addAll(PRECACHE_ASSETS)
      })
      .then(() => {
        // Forcer l'activation immédiate pour mettre à jour sans attendre
        return self.skipWaiting()
      })
      .catch((error) => {
        console.error('[SW] Erreur lors de l\'installation:', error)
      })
  )
})

// Activer le service worker et nettoyer les anciens caches
self.addEventListener('activate', (event) => {
  console.log('[SW] Activation du Service Worker', CACHE_VERSION)
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => {
            // Supprimer tous les anciens caches
            return cacheName.startsWith('canimeet-') && 
                   cacheName !== CACHE_NAME && 
                   cacheName !== RUNTIME_CACHE
          })
          .map((cacheName) => {
            console.log('[SW] Suppression du cache obsolète:', cacheName)
            return caches.delete(cacheName)
          })
      )
    })
    .then(() => {
      // Prendre le contrôle immédiatement pour mettre à jour toutes les pages
      return self.clients.claim()
    })
    .then(() => {
      // Notifier tous les clients de la mise à jour
      return self.clients.matchAll().then((clients) => {
        clients.forEach((client) => {
          client.postMessage({
            type: 'SW_UPDATED',
            version: CACHE_VERSION
          })
        })
      })
    })
  )
})

// Stratégie: Cache First pour les assets statiques, Network First pour l'API
self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)

  // Ignorer les requêtes non-GET
  if (request.method !== 'GET') {
    return
  }

  // Stratégie Stale-While-Revalidate pour les assets statiques
  if (url.pathname.startsWith('/assets/') || 
      url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|woff|woff2|ttf|eot|ico)$/) ||
      url.pathname.startsWith('/icon-')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) => {
        return cache.match(request).then((cachedResponse) => {
          // Toujours retourner le cache immédiatement s'il existe
          const fetchPromise = fetch(request).then((networkResponse) => {
            // Mettre à jour le cache en arrière-plan
            if (networkResponse && networkResponse.status === 200 && networkResponse.type === 'basic') {
              cache.put(request, networkResponse.clone())
            }
            return networkResponse
          }).catch(() => {
            // En cas d'erreur réseau, retourner le cache si disponible
            return cachedResponse
          })
          
          // Retourner le cache immédiatement, mettre à jour en arrière-plan
          return cachedResponse || fetchPromise
        })
      })
    )
    return
  }

  // Stratégie Network First avec Stale-While-Revalidate pour l'API
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      caches.open(RUNTIME_CACHE).then((cache) => {
        // Pour les requêtes POST/PUT/DELETE/PATCH, toujours essayer le réseau d'abord
        if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(request.method)) {
          return fetch(request.clone())
            .then((networkResponse) => {
              // Ne PAS mettre en cache les réponses POST/PUT/DELETE pour éviter les données obsolètes
              // Invalider le cache pour les endpoints concernés
              if (networkResponse.status === 200) {
                // Invalider les caches liés pour forcer un refresh
                const cacheKey = request.url
                cache.delete(cacheKey)
                
                // Invalider aussi les caches de listes liées
                if (url.pathname.includes('/likes')) {
                  cache.delete(new Request(url.origin + '/api/matches/potential'))
                }
                if (url.pathname.includes('/notifications')) {
                  cache.delete(new Request(url.origin + '/api/notifications'))
                  cache.delete(new Request(url.origin + '/api/notifications/unread-count'))
                }
                if (url.pathname.includes('/conversations')) {
                  cache.delete(new Request(url.origin + '/api/conversations'))
                }
                if (url.pathname.includes('/blocks')) {
                  cache.delete(new Request(url.origin + '/api/blocks'))
                  cache.delete(new Request(url.origin + '/api/matches'))
                  cache.delete(new Request(url.origin + '/api/conversations'))
                }
              }
              return networkResponse
            })
            .catch(() => {
              // En cas d'erreur réseau pour POST/PUT/DELETE, mettre en queue
              return queueOfflineRequest(request)
            })
        }
        
        // Pour les requêtes GET, stratégie Network First avec fallback cache
        // MAIS avec TTL court pour éviter les données obsolètes
        return fetch(request)
          .then((networkResponse) => {
            // Mettre en cache les réponses API réussies (sauf auth et temps réel)
            // Mais avec une durée de vie courte
            if (networkResponse.status === 200 && 
                !url.pathname.includes('/auth/') && 
                !url.pathname.includes('/realtime/')) {
              // Ne mettre en cache que les données qui changent peu
              const shouldCache = url.pathname.includes('/pets') || 
                                  url.pathname.includes('/users/profile') ||
                                  url.pathname.includes('/location')
              
              if (shouldCache) {
                cache.put(request, networkResponse.clone())
              }
            }
            return networkResponse
          })
          .catch(() => {
            // En cas d'erreur réseau, essayer le cache SEULEMENT pour certaines routes
            const canUseCache = url.pathname.includes('/pets') || 
                               url.pathname.includes('/users/profile')
            
            if (canUseCache) {
              return cache.match(request).then((cachedResponse) => {
                if (cachedResponse) {
                  // Retourner le cache avec header indiquant que c'est du cache
                  const response = cachedResponse.clone()
                  response.headers.set('X-Served-From-Cache', 'true')
                  return response
                }
              })
            }
            
            return new Response(JSON.stringify({ 
              success: false, 
              error: 'Hors ligne. Veuillez vérifier votre connexion.' 
            }), {
              status: 503,
              headers: { 'Content-Type': 'application/json' }
            })
          })
      })
    )
    return
  }

  // Stratégie Network First pour les pages
  if (url.pathname === '/' || url.pathname.startsWith('/matching') || url.pathname.startsWith('/chat')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Mettre en cache les pages
          if (response.status === 200) {
            const responseToCache = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => {
              cache.put(request, responseToCache)
            })
          }
          return response
        })
        .catch(() => {
          // En cas d'erreur réseau, essayer le cache
          return caches.match(request).then((cachedResponse) => {
            if (cachedResponse) {
              return cachedResponse
            }
            // Si pas de cache, retourner index.html
            if (request.mode === 'navigate') {
              return caches.match('/index.html')
            }
          })
        })
    )
    return
  }

  // Pour toutes les autres requêtes, stratégie Network First
  event.respondWith(
    fetch(request)
      .catch(() => caches.match(request))
  )
})

// Fonction pour mettre en queue les requêtes offline
async function queueOfflineRequest(request) {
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
    console.error('[SW] Erreur lors de la mise en queue:', error)
    return new Response(JSON.stringify({ 
      success: false, 
      error: 'Erreur lors de la mise en queue' 
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    })
  }
}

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

  console.log('[SW] Synchronisation de', queue.length, 'requêtes en queue')
  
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
      console.error('[SW] Erreur lors de la synchronisation:', error)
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
    self.skipWaiting()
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
    console.error('[SW] Erreur lors de la récupération de la queue:', error)
    return []
  }
}

async function saveOfflineQueue(queue) {
  try {
    const cache = await caches.open(OFFLINE_QUEUE)
    await cache.put('/queue', new Response(JSON.stringify(queue)))
  } catch (error) {
    console.error('[SW] Erreur lors de la sauvegarde de la queue:', error)
  }
}

