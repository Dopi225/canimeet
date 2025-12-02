// Service Worker pour CaniMeet PWA
const CACHE_NAME = 'canimeet-v1'
const RUNTIME_CACHE = 'canimeet-runtime-v1'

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
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => {
        console.log('[SW] Pré-cache des assets')
        return cache.addAll(PRECACHE_ASSETS)
      })
      .then(() => self.skipWaiting())
  )
})

// Activer le service worker et nettoyer les anciens caches
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames
          .filter((cacheName) => {
            return cacheName !== CACHE_NAME && cacheName !== RUNTIME_CACHE
          })
          .map((cacheName) => {
            console.log('[SW] Suppression du cache:', cacheName)
            return caches.delete(cacheName)
          })
      )
    })
    .then(() => self.clients.claim())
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

  // Stratégie Cache First pour les assets statiques et icônes
  if (url.pathname.startsWith('/assets/') || 
      url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|woff|woff2|ttf|eot|ico)$/) ||
      url.pathname.startsWith('/icon-')) {
    event.respondWith(
      caches.match(request)
        .then((cachedResponse) => {
          if (cachedResponse) {
            return cachedResponse
          }
          return fetch(request).then((response) => {
            // Ne pas mettre en cache les réponses invalides
            if (!response || response.status !== 200 || response.type !== 'basic') {
              return response
            }
            const responseToCache = response.clone()
            caches.open(RUNTIME_CACHE).then((cache) => {
              cache.put(request, responseToCache)
            })
            return response
          })
        })
    )
    return
  }

  // Stratégie Network First pour l'API et les pages
  if (url.pathname.startsWith('/api/') || url.pathname === '/' || url.pathname.startsWith('/matching') || url.pathname.startsWith('/chat')) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Mettre en cache les réponses API réussies (sauf auth)
          if (response.status === 200 && !url.pathname.includes('/auth/')) {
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
            // Si pas de cache, retourner une page offline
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

