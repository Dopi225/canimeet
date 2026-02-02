import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toaster, toast } from 'react-hot-toast'
import { initCsrf } from './lib/csrf.js'
import { setupOfflineSync } from './lib/offlineQueue.js'
import { initPerformanceMonitoring } from './lib/performance.js'
import { initMonitoring } from './lib/monitoring.js'
import logger from './lib/logger.js'
import 'leaflet/dist/leaflet.css'
import './styles/leaflet-overrides.scss'
import './index.css'
import App from './App.jsx'

// Initialiser le CSRF au démarrage
initCsrf()

// Initialiser la synchronisation offline
setupOfflineSync()

// Initialiser le monitoring des performances
initPerformanceMonitoring()

// Initialiser le monitoring des erreurs
initMonitoring()

const IMAGE_ERROR_ENDPOINT = import.meta.env.VITE_IMAGE_ERROR_ENDPOINT || ''

// Intercepter et supprimer TOUTES les erreurs 404 d'images de la console 
// CRITIQUE : Empêcher les erreurs 404 d'images d'apparaître dans la console
if (typeof window !== 'undefined') {
  const setupImageErrorFilters = () => {
  let lastImageErrorSentAt = 0
  const IMAGE_ERROR_THROTTLE_MS = 30000

  const reportImageError = (details) => {
    if (!IMAGE_ERROR_ENDPOINT) return
    const now = Date.now()
    if (now - lastImageErrorSentAt < IMAGE_ERROR_THROTTLE_MS) return
    lastImageErrorSentAt = now

    const payload = JSON.stringify({
      type: 'image404',
      ts: now,
      path: window.location.pathname,
      ...details
    })

    try {
      if (navigator.sendBeacon) {
        navigator.sendBeacon(IMAGE_ERROR_ENDPOINT, payload)
      } else {
        fetch(IMAGE_ERROR_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: payload,
          keepalive: true
        }).catch(() => {})
      }
    } catch {
      // Ne pas perturber l'app si la télémétrie échoue
    }
  }

  // Fonction pour détecter si une erreur concerne une image
  const isImageError = (message, src, target) => {
    if (!message && !src && !target) return false
    
    const checkStr = (str) => {
      if (!str) return false
      const lower = String(str).toLowerCase()
      return (
        (lower.includes('404') || 
         lower.includes('not found') || 
         lower.includes('failed to load') ||
         lower.includes('load failed') ||
         lower.includes('net::err')) &&
        (lower.includes('image') || 
         lower.includes('img') || 
         lower.includes('.jpg') || 
         lower.includes('.jpeg') || 
         lower.includes('.png') || 
         lower.includes('.webp') ||
         lower.includes('/uploads/') ||
         lower.includes('/api/uploads/') ||
         lower.includes('uploads/profiles/') ||
         lower.includes('uploads/pets/') ||
         lower.includes('uploads/messages/'))
      )
    }
    
    return checkStr(message) || checkStr(src) || (target && target.tagName === 'IMG')
  }

  // 1. Intercepter console.error pour filtrer les erreurs 404 d'images
  const originalError = console.error
  console.error = function(...args) {
    const message = args.join(' ')
    if (isImageError(message, null, null)) {
      reportImageError({ message })
      return // Ne pas afficher ces erreurs
    }
    originalError.apply(console, args)
  }

  // 2. Intercepter console.warn pour filtrer les avertissements d'images
  const originalWarn = console.warn
  console.warn = function(...args) {
    const message = args.join(' ')
    if (isImageError(message, null, null)) {
      reportImageError({ message })
      return
    }
    originalWarn.apply(console, args)
  }

  // 3. Intercepter TOUTES les erreurs d'événements globaux (erreurs d'images)
  // Utiliser capture phase pour intercepter AVANT que l'erreur ne soit loggée
  window.addEventListener('error', (event) => {
    const target = event.target
    const src = target?.src || event.filename || ''
    const message = event.message || ''
    
    if (isImageError(message, src, target)) {
      reportImageError({ message, src })
      event.preventDefault()
      event.stopPropagation()
      event.stopImmediatePropagation()
      return false
    }
  }, true) // Capture phase - intercepte avant propagation
  
  // 4. Intercepter les erreurs de ressources (unhandledrejection pour les promesses)
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason
    if (reason && typeof reason === 'object') {
      const message = reason.message || reason.toString() || ''
      if (isImageError(message, null, null)) {
        reportImageError({ message })
        event.preventDefault()
        return false
      }
    }
  })
  
  // 5. Intercepter les erreurs au niveau du DOM avant qu'elles ne soient loggées
  // Utiliser MutationObserver pour intercepter les nouvelles images ajoutées au DOM
  if (window.MutationObserver) {
    const observer = new MutationObserver((mutations) => {
      mutations.forEach((mutation) => {
        mutation.addedNodes.forEach((node) => {
          if (node.nodeType === 1) { // Element node
            // Vérifier si c'est une image
            if (node.tagName === 'IMG') {
              node.addEventListener('error', (e) => {
                e.preventDefault()
                e.stopPropagation()
                e.stopImmediatePropagation()
                return false
              }, true)
            }
            // Vérifier les images dans les enfants
            const images = node.querySelectorAll && node.querySelectorAll('img')
            if (images) {
              images.forEach((img) => {
                img.addEventListener('error', (e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  e.stopImmediatePropagation()
                  return false
                }, true)
              })
            }
          }
        })
      })
    })
    
    // Observer tous les changements dans le document
    observer.observe(document.body || document.documentElement, {
      childList: true,
      subtree: true
    })
  }

  }

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(setupImageErrorFilters, { timeout: 2000 })
  } else {
    setTimeout(setupImageErrorFilters, 1000)
  }
}

// Enregistrer le Service Worker pour la PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    let updateToastShown = false

    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        logger.log('[SW] Service Worker enregistré:', registration.scope)
        
        // Écouter les mises à jour du Service Worker
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing
          if (!newWorker) return

          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              if (updateToastShown) return
              updateToastShown = true
              logger.log('[SW] Nouvelle version disponible, en attente d\'activation')

              toast('Nouvelle version disponible !', {
                icon: 'ℹ️',
                duration: 10000,
                action: {
                  label: 'Mettre à jour',
                  onClick: () => {
                    newWorker.postMessage({ type: 'SKIP_WAITING' })
                  }
                }
              })
            }
          })
        })
        
        // Vérifier périodiquement les mises à jour (toutes les heures)
        const updateInterval = setInterval(() => {
          registration.update().catch((err) => {
            logger.warn('[SW] Erreur lors de la vérification de mise à jour:', err)
          })
        }, 60 * 60 * 1000) // 1 heure

        const clearUpdateInterval = () => clearInterval(updateInterval)
        window.addEventListener('pagehide', clearUpdateInterval, { once: true })
      })
      .catch((error) => {
        logger.error('[SW] Erreur lors de l\'enregistrement:', error)
      })
  })
  
  // Écouter les messages du Service Worker (mises à jour)
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SW_UPDATED') {
      // La mise à jour a été appliquée - recharger la page
      toast.success('Application mise à jour ! Rechargement...', {
        duration: 2000
      })
      setTimeout(() => {
        window.location.reload()
      }, 2000)
    }
  })
}

// Configuration optimisée de React Query pour PWA - AUDIT 2025
// - staleTime: 30s pour réduire les refetch inutiles tout en gardant l'instantanéité
// - Le cache backend (3-5s) gère la performance, React Query utilise staleTime pour éviter refetch excessifs
// - refetchOnWindowFocus: true pour données toujours fraîches
// - refetchOnMount: true (par défaut) pour garantir données à jour au mount
// - refetchOnReconnect: true pour refetch à la reconnexion (important)
// Note: staleTime: 30s permet d'éviter les refetch inutiles tout en gardant l'instantanéité via invalidations
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * 1000, // 30 secondes = données considérées fraîches, évite refetch inutiles
      refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre (données fraîches)
      refetchOnReconnect: true, // Refetch à la reconnexion (important)
      refetchOnMount: true, // Refetch au mount si stale (équilibre performance/fraîcheur)
      retry: (failureCount, error) => {
        // Retry intelligent : seulement pour erreurs réseau, pas pour 4xx
        if (error?.response?.status >= 400 && error?.response?.status < 500) {
          return false // Pas de retry pour erreurs client (4xx)
        }
        return failureCount < 2 // Retry max 2 fois pour erreurs réseau
      },
      refetchInterval: false, // Pas de polling automatique (géré par realtime SSE)
      gcTime: 5 * 60 * 1000, // Cache conservé 5 minutes (pour performance)
      // HOTFIX 2025-12-11: Gestion d'erreurs globale pour queries (429 non-fatale)
      // NOTE: onError est appelé pour chaque erreur, même pendant les retries
      onError: (error) => {
        // HOTFIX: Gérer les erreurs 429 de façon non-fatale (ne pas crasher l'UI)
        if (error?.response?.status === 429 || error?.isRateLimit) {
          // Erreur 429 = non-fatale, ne pas logger comme erreur critique
          const retryAfter = error?.retryAfter || error?.response?.data?.retry_after || 60
          logger.warn('Query rate limit (non-fatale):', {
            path: error?.config?.url,
            retryAfter,
            actionType: error?.actionType || error?.response?.headers?.['x-ratelimit-action-type']
          })
          // Ne pas afficher de toast pour les queries (pour éviter le spam)
          // Les composants gèrent leurs propres erreurs
        } else {
          // Logger les autres erreurs normalement
          logger.error('Query error:', error)
        }
      },
    },
    mutations: {
      // Retry intelligent pour mutations : seulement erreurs réseau avec backoff
      retry: (failureCount, error) => {
        // Pas de retry pour erreurs client (4xx) ou erreurs serveur (5xx) sauf timeout
        if (error?.response?.status >= 400 && error?.response?.status < 500) {
          return false
        }
        // Retry seulement pour erreurs réseau/timeout
        if (error?.code === 'ECONNABORTED' || error?.code === 'ERR_NETWORK' || !error?.response) {
          return failureCount < 1 // 1 retry max pour mutations
        }
        return false
      },
      // HOTFIX 2025-12-11: Gestion d'erreurs globale pour mutations (429 non-fatale)
      onError: (error) => {
        // HOTFIX: Ne pas logger les erreurs 429 comme des erreurs critiques (exclure des métriques)
        if (error?.response?.status === 429 || error?.isRateLimit) {
          // Erreur 429 = non-fatale, juste informer l'utilisateur
          const retryAfter = error?.retryAfter || error?.response?.data?.retry_after || 60
          const actionType = error?.actionType || error?.response?.headers?.['x-ratelimit-action-type'] || 'action'
          const message = error?.response?.data?.message || error?.message || 'Trop de requêtes. Veuillez patienter.'
          
          // Toast non-blockant (ne bloque pas l'UI)
          toast.warning(message, {
            duration: Math.min(retryAfter * 1000, 10000), // Afficher jusqu'à 10 secondes max
            id: `rate-limit-${actionType}`, // ID unique pour éviter les doublons
          })
          
          // Logger en warning (pas error) pour exclure des métriques critiques
          logger.warn('Rate limit (non-fatale):', {
            actionType,
            retryAfter,
            path: error?.config?.url
          })
        } else {
          logger.error('Mutation error:', error)
          
          // Gérer les autres erreurs
          if (error?.response?.status >= 500) {
            toast.error('Erreur serveur. Veuillez réessayer plus tard.', {
              duration: 5000,
            })
          }
        }
      },
      // Les invalidations spécifiques sont gérées dans chaque mutation via useGlobalInvalidation
    },
  },
})

// Vérifier que l'élément root existe
const rootElement = document.getElementById('root')
if (!rootElement) {
  throw new Error('Root element not found')
}

try {
  const root = createRoot(rootElement)
  root.render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
          <Toaster 
            position="top-right" 
            toastOptions={{
              duration: 3000, // 🔥 3 secondes maximum pour toutes les notifications
              style: {
                borderRadius: '8px',
                background: '#fff',
                color: '#333',
                boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
              },
              success: {
                duration: 3000,
                iconTheme: {
                  primary: '#10b981',
                  secondary: '#fff',
                },
              },
              error: {
                duration: 3000,
                iconTheme: {
                  primary: '#ef4444',
                  secondary: '#fff',
                },
              },
            }}
          />
        </BrowserRouter>
      </QueryClientProvider>
    </StrictMode>,
  )
} catch (error) {
  logger.error('Erreur lors du rendu de l\'application:', error)
  rootElement.innerHTML = `
    <div style="padding: 20px; font-family: sans-serif;">
      <h1>Erreur de chargement</h1>
      <p>Une erreur s'est produite lors du chargement de l'application.</p>
      <pre>${error.message}</pre>
      ${import.meta.env.DEV ? `<pre>${error.stack}</pre>` : ''}
    </div>
  `
}
