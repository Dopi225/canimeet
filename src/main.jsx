import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter } from 'react-router-dom'
import { Toaster, toast } from 'react-hot-toast'
import { initCsrf } from './lib/csrf.js'
import { setupOfflineSync } from './lib/offlineQueue.js'
import { initPerformanceMonitoring } from './lib/performance.js'
import { initMonitoring } from './lib/monitoring.js'
import { prefetchCriticalRoutes } from './lib/prefetchCriticalRoutes.js'
import { useAuthStore } from './store/authStore.js'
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

// Initialiser le monitoring des erreurs (Sentry)
initMonitoring().catch((error) => {
  logger.error('Erreur lors de l\'initialisation du monitoring:', error)
})

// Intercepter et supprimer TOUTES les erreurs 404 d'images de la console
// CRITIQUE : Empêcher les erreurs 404 d'images d'apparaître dans la console
if (typeof window !== 'undefined') {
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
      return // Ne pas afficher ces erreurs
    }
    originalError.apply(console, args)
  }

  // 2. Intercepter console.warn pour filtrer les avertissements d'images
  const originalWarn = console.warn
  console.warn = function(...args) {
    const message = args.join(' ')
    if (isImageError(message, null, null)) {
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

// Enregistrer le Service Worker pour la PWA
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then((registration) => {
        logger.log('[SW] Service Worker enregistré:', registration.scope)
        
        // Écouter les mises à jour du Service Worker
        registration.addEventListener('updatefound', () => {
          const newWorker = registration.installing
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                // Nouvelle version disponible - le SW enverra un message
                logger.log('[SW] Nouvelle version disponible, en attente d\'activation')
              }
            })
          }
        })
        
        // Vérifier périodiquement les mises à jour (toutes les heures)
        setInterval(() => {
          registration.update().catch((err) => {
            logger.warn('[SW] Erreur lors de la vérification de mise à jour:', err)
          })
        }, 60 * 60 * 1000) // 1 heure
      })
      .catch((error) => {
        logger.error('[SW] Erreur lors de l\'enregistrement:', error)
      })
  })
  
  // Écouter les messages du Service Worker (mises à jour)
  navigator.serviceWorker.addEventListener('message', (event) => {
    if (event.data && event.data.type === 'SW_UPDATE_AVAILABLE') {
      // Nouvelle version disponible - demander confirmation à l'utilisateur
      toast('Nouvelle version disponible !', {
        icon: 'ℹ️',
        duration: 10000, // Plus long pour laisser le temps à l'utilisateur
        action: {
          label: 'Mettre à jour',
          onClick: () => {
            // Envoyer un message au SW pour activer la mise à jour
            if (navigator.serviceWorker.controller) {
              navigator.serviceWorker.controller.postMessage({ type: 'SKIP_WAITING' })
            }
          }
        }
      })
    }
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

// 🔥 CONFIGURATION REACT QUERY - PRODUIT RÉFLEXE INSTANTANÉ
// OBJECTIF : Perception de temps réel absolu, zéro décalage
// 
// STRATÉGIE :
// - staleTime: 0 = TOUJOURS considérer les données comme périmées
// - Refetch immédiat sur TOUTE interaction (focus, mount, reconnect)
// - Invalidations ciblées pour propagation instantanée
// - Cache court (2min) pour performance sans sacrifier fraîcheur
// 
// RÉSULTAT : L'app semble VIVANTE, INSTANTANÉE, RÉACTIVE
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0, // 🔥 CRITIQUE : 0 = toujours stale, refetch immédiat
      refetchOnWindowFocus: true, // 🔥 Refetch immédiat au retour sur l'app
      refetchOnReconnect: true, // 🔥 Refetch immédiat à la reconnexion
      refetchOnMount: 'always', // 🔥 TOUJOURS refetch au mount (données fraîches garanties)
      retry: (failureCount, error) => {
        // Retry intelligent : seulement pour erreurs réseau, pas pour 4xx
        if (error?.response?.status >= 400 && error?.response?.status < 500) {
          return false // Pas de retry pour erreurs client (4xx)
        }
        return failureCount < 2 // Retry max 2 fois pour erreurs réseau
      },
      refetchInterval: false, // Pas de polling global (géré par query individuelle)
      gcTime: 2 * 60 * 1000, // 🔥 Cache court (2min) pour fraîcheur maximale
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

  // Précharger en idle les pages les plus consultées (navigation instantanée)
  let isAuthenticated
  try {
    isAuthenticated = useAuthStore?.getState?.()?.isAuthenticated
  } catch {
    isAuthenticated = undefined
  }
  prefetchCriticalRoutes({ pathname: window.location.pathname, isAuthenticated })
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
