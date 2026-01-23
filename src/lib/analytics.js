/**
 * Système d'analytics frontend pour identifier les points de friction
 * Collecte silencieuse des événements utilisateur sans impact sur l'UX
 */

import logger from './logger'
import { trackingApi } from '@/services/api'

// Événements trackés
export const AnalyticsEvents = {
  // Navigation
  PAGE_VIEW: 'page_view',
  PAGE_LOAD_TIME: 'page_load_time',
  NAVIGATION_CLICK: 'navigation_click',
  
  // Engagement
  BUTTON_CLICK: 'button_click',
  FORM_START: 'form_start',
  FORM_SUBMIT: 'form_submit',
  FORM_ABANDON: 'form_abandon',
  FORM_ERROR: 'form_error',
  
  // Matching
  MATCHING_START: 'matching_start',
  MATCHING_SWIPE: 'matching_swipe',
  MATCHING_LIKE: 'matching_like',
  MATCHING_PASS: 'matching_pass',
  MATCHING_FILTER_CHANGE: 'matching_filter_change',
  
  // Chat
  CHAT_OPEN: 'chat_open',
  CHAT_MESSAGE_SENT: 'chat_message_sent',
  CHAT_SUGGESTION_CLICK: 'chat_suggestion_click',
  
  // Activities
  ACTIVITY_VIEW: 'activity_view',
  ACTIVITY_CREATE_START: 'activity_create_start',
  ACTIVITY_CREATE_COMPLETE: 'activity_create_complete',
  ACTIVITY_JOIN: 'activity_join',
  
  // Profile
  PROFILE_VIEW: 'profile_view',
  PROFILE_EDIT_START: 'profile_edit_start',
  PROFILE_COMPLETE: 'profile_complete',
  PROFILE_PHOTO_UPLOAD: 'profile_photo_upload',
  
  // Errors
  ERROR_OCCURRED: 'error_occurred',
  ERROR_RETRY: 'error_retry',
  
  // Performance
  SLOW_LOAD: 'slow_load',
  OFFLINE_DETECTED: 'offline_detected',
  CACHE_HIT: 'cache_hit',
  CACHE_MISS: 'cache_miss',
  
  // Onboarding
  ONBOARDING_START: 'onboarding_start',
  ONBOARDING_STEP: 'onboarding_step',
  ONBOARDING_COMPLETE: 'onboarding_complete',
  ONBOARDING_SKIP: 'onboarding_skip',
  
  // Premium
  PREMIUM_VIEW: 'premium_view',
  PREMIUM_CLICK: 'premium_click',
  PREMIUM_UPGRADE: 'premium_upgrade',
  
  // Empty states
  EMPTY_STATE_VIEW: 'empty_state_view',
  EMPTY_STATE_ACTION: 'empty_state_action',
}

// Queue locale pour les événements (envoi batch)
let eventQueue = []
const QUEUE_SIZE = 50
const FLUSH_INTERVAL = 30000 // 30 secondes
const BATCH_SIZE = 10

// Initialisation
let isInitialized = false
let flushInterval = null

/**
 * Initialise le système d'analytics
 */
export function initAnalytics() {
  if (isInitialized) return
  
  // 🔥 FIX : Nettoyer l'interval précédent si on réinitialise
  if (flushInterval) {
    clearInterval(flushInterval)
    flushInterval = null
  }
  
  // Flush périodique
  flushInterval = setInterval(() => {
    flushEvents()
  }, FLUSH_INTERVAL)
  
  // Flush avant déchargement de la page
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
      flushEvents(true) // Flush synchrone
    })
    
    // Flush quand la page devient visible (retour de l'utilisateur)
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) {
        flushEvents()
      }
    })
  }
  
  isInitialized = true
  logger.debug('[Analytics] Système initialisé')
}

/**
 * Track un événement
 * @param {string} event - Type d'événement
 * @param {object} metadata - Métadonnées additionnelles
 */
export function trackEvent(event, metadata = {}) {
  if (!isInitialized) {
    initAnalytics()
  }
  
  const eventData = {
    event,
    timestamp: Date.now(),
    url: typeof window !== 'undefined' ? window.location.pathname : null,
    ...metadata,
  }
  
  // Ajouter à la queue
  eventQueue.push(eventData)
  
  // Flush si la queue est pleine
  if (eventQueue.length >= QUEUE_SIZE) {
    flushEvents()
  }
  
  logger.debug('[Analytics] Event tracked:', event, metadata)
}

/**
 * Track un événement de performance
 * @param {string} metric - Nom de la métrique
 * @param {number} value - Valeur
 * @param {object} metadata - Métadonnées additionnelles
 */
export function trackPerformance(metric, value, metadata = {}) {
  trackEvent(AnalyticsEvents.PAGE_LOAD_TIME, {
    metric,
    value,
    ...metadata,
  })
}

/**
 * Track un événement d'erreur
 * @param {Error|string} error - Erreur
 * @param {object} context - Contexte additionnel
 */
export function trackError(error, context = {}) {
  const errorData = {
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : null,
    ...context,
  }
  
  trackEvent(AnalyticsEvents.ERROR_OCCURRED, errorData)
}

/**
 * Track un événement de friction (point de blocage)
 * @param {string} frictionType - Type de friction
 * @param {object} metadata - Métadonnées
 */
export function trackFriction(frictionType, metadata = {}) {
  trackEvent('friction', {
    friction_type: frictionType,
    ...metadata,
  })
}

/**
 * Track un événement de succès (conversion)
 * @param {string} conversionType - Type de conversion
 * @param {object} metadata - Métadonnées
 */
export function trackConversion(conversionType, metadata = {}) {
  trackEvent('conversion', {
    conversion_type: conversionType,
    ...metadata,
  })
}

/**
 * Flush les événements de la queue vers le backend
 * @param {boolean} sync - Si true, flush synchrone (pour beforeunload)
 */
async function flushEvents(sync = false) {
  if (eventQueue.length === 0) return
  
  const eventsToSend = eventQueue.splice(0, BATCH_SIZE)
  
  // Envoyer les événements (best-effort, ne pas bloquer)
  if (sync) {
    // Envoi synchrone pour beforeunload (navigator.sendBeacon)
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([JSON.stringify({ events: eventsToSend })], {
        type: 'application/json',
      })
      navigator.sendBeacon('/api/analytics/batch', blob)
    }
  } else {
    // Envoi asynchrone normal
    try {
      // Utiliser l'API de tracking existante si disponible
      // Sinon, envoyer en batch
      for (const eventData of eventsToSend) {
        // Envoyer chaque événement individuellement (best-effort)
        // 🔥 FIX : Ne pas tracker si l'utilisateur n'est pas authentifié (évite erreur 401)
        if (eventData.event && typeof window !== 'undefined' && window.localStorage.getItem('token')) {
          trackingApi.track(eventData.event).catch((error) => {
            // 🔥 FIX : Logger l'erreur en mode debug (best-effort mais on veut savoir si ça échoue souvent)
            logger.debug('[Analytics] Erreur lors du tracking (ignorée):', error);
          })
        }
      }
    } catch {
      // En cas d'erreur, remettre les événements dans la queue
      eventQueue.unshift(...eventsToSend)
      logger.warn('[Analytics] Erreur lors de l\'envoi, événements remis en queue')
    }
  }
}

/**
 * Track le temps de chargement d'une page
 */
export function trackPageLoad() {
  if (typeof window === 'undefined' || typeof performance === 'undefined') return
  
  window.addEventListener('load', () => {
    const perfData = performance.getEntriesByType('navigation')[0]
    if (perfData) {
      const loadTime = perfData.loadEventEnd - perfData.fetchStart
      trackPerformance('page_load', loadTime, {
        page: window.location.pathname,
      })
      
      // Détecter les chargements lents (> 3s)
      if (loadTime > 3000) {
        trackEvent(AnalyticsEvents.SLOW_LOAD, {
          load_time: loadTime,
          page: window.location.pathname,
        })
      }
    }
  })
}

/**
 * Track les interactions utilisateur (clics, etc.)
 */
export function trackUserInteractions() {
  if (typeof document === 'undefined') return
  
  // Track les clics sur les boutons principaux
  document.addEventListener('click', (e) => {
    const target = e.target.closest('button, a, [role="button"]')
    if (target) {
      const buttonText = target.textContent?.trim() || target.getAttribute('aria-label') || 'unknown'
      const buttonId = target.id || target.className || 'unknown'
      
      trackEvent(AnalyticsEvents.BUTTON_CLICK, {
        button_text: buttonText.substring(0, 50), // Limiter la longueur
        button_id: buttonId,
        page: window.location.pathname,
      })
    }
  }, { passive: true })
}

/**
 * Track les erreurs JavaScript
 */
export function trackJavaScriptErrors() {
  if (typeof window === 'undefined') return
  
  window.addEventListener('error', (event) => {
    trackError(event.error || event.message, {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    })
  })
  
  window.addEventListener('unhandledrejection', (event) => {
    trackError(event.reason, {
      type: 'unhandled_promise_rejection',
    })
  })
}

/**
 * Track les changements de visibilité (détection d'abandon)
 */
export function trackVisibilityChanges() {
  if (typeof document === 'undefined') return
  
  let visibilityStartTime = Date.now()
  
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // Page cachée - track le temps passé
      const timeSpent = Date.now() - visibilityStartTime
      trackEvent('page_hidden', {
        time_spent: timeSpent,
        page: window.location.pathname,
      })
    } else {
      // Page visible - réinitialiser le timer
      visibilityStartTime = Date.now()
    }
  })
}

/**
 * Initialise tous les trackers automatiques
 */
export function initAutoTracking() {
  trackPageLoad()
  trackUserInteractions()
  trackJavaScriptErrors()
  trackVisibilityChanges()
  initAnalytics()
}

// Export par défaut
export default {
  init: initAnalytics,
  track: trackEvent,
  trackPerformance,
  trackError,
  trackFriction,
  trackConversion,
  initAutoTracking,
  AnalyticsEvents,
}

