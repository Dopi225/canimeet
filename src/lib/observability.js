/**
 * 🎯 SYSTÈME D'OBSERVABILITÉ GLOBALE - GOD MODE
 * 
 * Capture ABSOLUMENT TOUT :
 * - Chaque action utilisateur
 * - Chaque erreur (front + back)
 * - Chaque latence
 * - Chaque mutation de donnée
 * - Chaque anomalie
 * - Chaque tentative suspecte
 * 
 * Envoie tout à l'admin en temps réel
 */

import logger from './logger.js'
import { adminApi } from '@/services/api'

// Queue locale pour batch les événements
let eventQueue = []
let flushTimeout = null
let rateLimitBackoff = 0 // Backoff en cas de rate limit
let consecutiveErrors = 0
// 🔥 FIX CRITIQUE : Stocker les références des intervals et event listeners pour cleanup
let navigationInterval = null
let flushInterval = null
let errorResetTimeout = null
let errorHandler = null
let rejectionHandler = null
let visibilityHandler = null
let clickHandler = null
let submitHandler = null
let mutationObserver = null
let popstateHandler = null
let historyCleanup = null
const FLUSH_INTERVAL = 30000 // 🔥 FIX : 30 secondes au lieu de 5 pour éviter le rate limit
const MAX_QUEUE_SIZE = 100
const MAX_CONSECUTIVE_ERRORS = 3 // Après 3 erreurs consécutives, désactiver temporairement
const RATE_LIMIT_BACKOFF_MULTIPLIER = 2 // Multiplicateur pour le backoff
const MAX_BACKOFF = 300000 // 5 minutes maximum

// Types d'événements observables
export const ObservableEventTypes = {
  // Actions utilisateur
  USER_ACTION: 'user_action',
  USER_CLICK: 'user_click',
  USER_NAVIGATION: 'user_navigation',
  USER_FORM_SUBMIT: 'user_form_submit',
  USER_FORM_ABANDON: 'user_form_abandon',
  
  // Erreurs
  ERROR_FRONTEND: 'error_frontend',
  ERROR_BACKEND: 'error_backend',
  ERROR_BOUNDARY: 'error_boundary',
  ERROR_NETWORK: 'error_network',
  ERROR_VALIDATION: 'error_validation',
  
  // Performance
  LATENCY_API: 'latency_api',
  LATENCY_RENDER: 'latency_render',
  LATENCY_ACTION: 'latency_action',
  SLOW_QUERY: 'slow_query',
  SLOW_RENDER: 'slow_render',
  
  // Mutations
  DATA_MUTATION: 'data_mutation',
  CACHE_UPDATE: 'cache_update',
  STATE_CHANGE: 'state_change',
  
  // Anomalies
  ANOMALY_PATTERN: 'anomaly_pattern',
  ANOMALY_BEHAVIOR: 'anomaly_behavior',
  ANOMALY_PERFORMANCE: 'anomaly_performance',
  
  // Sécurité
  SUSPICIOUS_ATTEMPT: 'suspicious_attempt',
  BRUTE_FORCE: 'brute_force',
  RATE_LIMIT_HIT: 'rate_limit_hit',
  UNAUTHORIZED_ACCESS: 'unauthorized_access',
  
  // UX
  FLICKER_DETECTED: 'flicker_detected',
  RE_RENDER_EXCESSIVE: 're_render_excessive',
  ACTION_ABANDONED: 'action_abandoned',
  ACTION_FAILED: 'action_failed',
  
  // Système
  OFFLINE_DETECTED: 'offline_detected',
  CACHE_MISS: 'cache_miss',
  RETRY_ATTEMPT: 'retry_attempt',
  TIMEOUT: 'timeout',
}

/**
 * Enregistre un événement observable
 */
export function observe(eventType, data = {}) {
  // 🎯 GOD MODE : Toujours actif en production pour l'admin
  const event = {
    id: `obs_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    type: eventType,
    timestamp: new Date().toISOString(),
    data: {
      ...data,
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : null,
      url: typeof window !== 'undefined' ? window.location.href : null,
      path: typeof window !== 'undefined' ? window.location.pathname : null,
    },
  }
  
  // Ajouter à la queue
  eventQueue.push(event)
  
  // Logger en dev
  if (import.meta.env.DEV) {
    logger.debug('[Observability]', eventType, data)
  }
  
  // Flush si queue trop grande
  if (eventQueue.length >= MAX_QUEUE_SIZE) {
    flushEvents()
  } else if (!flushTimeout) {
    // Programmer flush automatique avec backoff si nécessaire
    const delay = FLUSH_INTERVAL + rateLimitBackoff
    flushTimeout = setTimeout(flushEvents, delay)
  }
}

/**
 * Envoie les événements en batch au backend
 */
async function flushEvents() {
  if (flushTimeout) {
    clearTimeout(flushTimeout)
    flushTimeout = null
  }
  
  // 🔥 FIX : Si trop d'erreurs consécutives, désactiver temporairement
  if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
    logger.warn('[Observability] Trop d\'erreurs consécutives, désactivation temporaire de l\'observabilité')
    // 🔥 FIX : Nettoyer le timeout précédent si existe
    if (errorResetTimeout) {
      clearTimeout(errorResetTimeout)
    }
    // Réinitialiser après 10 minutes
    errorResetTimeout = setTimeout(() => {
      consecutiveErrors = 0
      rateLimitBackoff = 0
      errorResetTimeout = null
    }, 600000)
    return
  }
  
  if (eventQueue.length === 0) return
  
  const eventsToSend = [...eventQueue]
  eventQueue = []
  
  try {
    // Envoyer au backend
    await adminApi.recordObservabilityEvents(eventsToSend)
    
    // 🔥 FIX : Succès, réinitialiser les compteurs
    consecutiveErrors = 0
    rateLimitBackoff = 0
  } catch (error) {
    consecutiveErrors++
    
    // 🔥 FIX : Gestion spéciale pour les erreurs de rate limit
    const isRateLimit = error?.response?.status === 429 || error?.isRateLimit
    
    if (isRateLimit) {
      // Augmenter le backoff exponentiellement
      rateLimitBackoff = Math.min(
        (rateLimitBackoff || FLUSH_INTERVAL) * RATE_LIMIT_BACKOFF_MULTIPLIER,
        MAX_BACKOFF
      )
      logger.warn(`[Observability] Rate limit atteint, backoff augmenté à ${rateLimitBackoff}ms`)
      
      // Ne pas remettre les événements dans la queue en cas de rate limit
      // pour éviter de spammer le serveur
      return
    }
    
    // Pour les autres erreurs, remettre les événements dans la queue (sauf si queue pleine)
    if (eventQueue.length < MAX_QUEUE_SIZE) {
      eventQueue.unshift(...eventsToSend)
    }
    
    logger.error('[Observability] Failed to flush events:', error)
  }
}

/**
 * Observe un événement générique (alias pour observe avec format category/type)
 */
export function observeEvent(category, type, data = {}) {
  observe(`${category}_${type}`, {
    category,
    type,
    ...data,
  })
}

/**
 * Observe une action utilisateur
 */
export function observeUserAction(action, metadata = {}) {
  observe(ObservableEventTypes.USER_ACTION, {
    action,
    ...metadata,
  })
}

/**
 * Observe une erreur frontend
 */
export function observeError(error, context = {}) {
  observe(ObservableEventTypes.ERROR_FRONTEND, {
    error: {
      message: error?.message || String(error),
      stack: error?.stack,
      name: error?.name,
    },
    context,
  })
}

/**
 * Observe une latence
 */
export function observeLatency(type, duration, metadata = {}) {
  observe(ObservableEventTypes.LATENCY_API, {
    type,
    duration,
    ...metadata,
  })
  
  // Alerter si latence anormale
  if (duration > 1000) {
    observe(ObservableEventTypes.ANOMALY_PERFORMANCE, {
      type: 'slow_latency',
      duration,
      threshold: 1000,
    })
  }
}

/**
 * Observe une mutation de donnée
 */
export function observeMutation(resource, action, metadata = {}) {
  observe(ObservableEventTypes.DATA_MUTATION, {
    resource,
    action,
    ...metadata,
  })
}

/**
 * Observe une anomalie
 */
export function observeAnomaly(type, data = {}) {
  observe(ObservableEventTypes.ANOMALY_PATTERN, {
    anomalyType: type,
    ...data,
  })
}

/**
 * Observe une tentative suspecte
 */
export function observeSuspiciousAttempt(type, data = {}) {
  observe(ObservableEventTypes.SUSPICIOUS_ATTEMPT, {
    attemptType: type,
    ...data,
  })
}

/**
 * Observe un flicker/re-render excessif
 */
export function observeFlicker(component, renderCount, metadata = {}) {
  if (renderCount > 10) {
    observe(ObservableEventTypes.RE_RENDER_EXCESSIVE, {
      component,
      renderCount,
      ...metadata,
    })
  }
}

/**
 * Observe une action abandonnée
 */
export function observeAbandonedAction(action, timeSpent, metadata = {}) {
  observe(ObservableEventTypes.ACTION_ABANDONED, {
    action,
    timeSpent,
    ...metadata,
  })
}

/**
 * Observe une action en échec
 */
export function observeFailedAction(action, error, metadata = {}) {
  observe(ObservableEventTypes.ACTION_FAILED, {
    action,
    error: error?.message || String(error),
    ...metadata,
  })
}

/**
 * 🎯 OBSERVABILITÉ RENFORCÉE : Track toutes les actions utilisateur
 */
let actionStartTimes = new Map() // Pour mesurer la latence perçue

/**
 * Track le début d'une action (pour mesurer la latence perçue)
 */
export function startActionTracking(actionId, actionType, metadata = {}) {
  actionStartTimes.set(actionId, {
    startTime: Date.now(),
    actionType,
    metadata,
  })
  observeUserAction(actionType, {
    ...metadata,
    phase: 'start',
  })
}

/**
 * Track la fin d'une action (avec latence perçue)
 */
export function endActionTracking(actionId, success = true, error = null) {
  const actionData = actionStartTimes.get(actionId)
  if (!actionData) return
  
  const duration = Date.now() - actionData.startTime
  actionStartTimes.delete(actionId)
  
  observeUserAction(actionData.actionType, {
    ...actionData.metadata,
    phase: success ? 'success' : 'error',
    duration,
    error: error?.message || null,
  })
  
  // Observer la latence perçue
  observeLatency('action', duration, {
    actionType: actionData.actionType,
    success,
  })
  
  // Alerter si action abandonnée (trop longue)
  if (duration > 5000) {
    observeAbandonedAction(actionData.actionType, duration, actionData.metadata)
  }
  
  // Alerter si action échouée
  if (!success && error) {
    observeFailedAction(actionData.actionType, error, actionData.metadata)
  }
}

/**
 * Track une navigation
 */
export function observeNavigation(from, to, metadata = {}) {
  observe(ObservableEventTypes.USER_NAVIGATION, {
    from,
    to,
    ...metadata,
  })
}

/**
 * Track un clic utilisateur (avec contexte)
 */
export function observeClick(element, metadata = {}) {
  observe(ObservableEventTypes.USER_CLICK, {
    element: element?.tagName || 'unknown',
    elementId: element?.id || null,
    elementClass: element?.className || null,
    text: element?.textContent?.substring(0, 50) || null,
    ...metadata,
  })
}

/**
 * Track un submit de formulaire
 */
export function observeFormSubmit(formId, formData = {}, metadata = {}) {
  observe(ObservableEventTypes.USER_FORM_SUBMIT, {
    formId,
    fieldsCount: Object.keys(formData).length,
    ...metadata,
  })
}

/**
 * Track un abandon de formulaire
 */
export function observeFormAbandon(formId, timeSpent, fieldsFilled = 0, metadata = {}) {
  observe(ObservableEventTypes.USER_FORM_ABANDON, {
    formId,
    timeSpent,
    fieldsFilled,
    ...metadata,
  })
}

/**
 * Initialise l'observabilité globale
 */
/** 
 * 🔥 PHASE 3.2 : Métriques de performance Web Vitals
 */
export function trackWebVitals() {
  if (typeof window === 'undefined') return
  
  // First Contentful Paint (FCP)
  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (entry.name === 'first-contentful-paint') {
            observePerformanceMetric('fcp', entry.startTime)
          }
        }
      })
      observer.observe({ entryTypes: ['paint'] })
    } catch {
      // Ignorer si non supporté
    }
  }
  
  // Largest Contentful Paint (LCP)
  if ('PerformanceObserver' in window) {
    try {
      const observer = new PerformanceObserver((list) => {
        const entries = list.getEntries()
        const lastEntry = entries[entries.length - 1]
        observePerformanceMetric('lcp', lastEntry.renderTime || lastEntry.loadTime)
      })
      observer.observe({ entryTypes: ['largest-contentful-paint'] })
    } catch {
      // Ignorer si non supporté
    }
  }
  
  // Cumulative Layout Shift (CLS)
  if ('PerformanceObserver' in window) {
    try {
      let clsValue = 0
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) {
            clsValue += entry.value
          }
        }
        observePerformanceMetric('cls', clsValue)
      })
      observer.observe({ entryTypes: ['layout-shift'] })
    } catch {
      // Ignorer si non supporté
    }
  }
}

function observePerformanceMetric(metric, value) {
  if (typeof window !== 'undefined' && window.__sentry) {
    window.__sentry.addBreadcrumb({
      category: 'performance',
      message: `${metric}: ${value.toFixed(2)}ms`,
      level: 'info',
      data: { metric, value }
    })
  }
}

export function initObservability() {
  // 🔥 PHASE 3.2 : Initialiser le tracking des Web Vitals
  trackWebVitals()
  if (typeof window === 'undefined') return
  
  // 🔥 FIX CRITIQUE : Nettoyer d'abord si déjà initialisé (éviter doubles listeners)
  deactivateObservability()
  
  // Intercepter les erreurs globales
  errorHandler = (event) => {
    observeError(event.error || new Error(event.message), {
      filename: event.filename,
      lineno: event.lineno,
      colno: event.colno,
    })
  }
  window.addEventListener('error', errorHandler)
  
  // Intercepter les promesses rejetées
  rejectionHandler = (event) => {
    observeError(event.reason, {
      type: 'unhandled_promise_rejection',
    })
  }
  window.addEventListener('unhandledrejection', rejectionHandler)
  
  // Observer les changements de visibilité (détection offline)
  visibilityHandler = () => {
    if (document.hidden) {
      observe(ObservableEventTypes.OFFLINE_DETECTED, {
        reason: 'tab_hidden',
      })
    }
  }
  document.addEventListener('visibilitychange', visibilityHandler)
  
  // 🎯 TRACKING AUTOMATIQUE : Intercepter les clics importants
  clickHandler = (e) => {
    const target = e.target.closest('button, a, [role="button"], [data-action]')
    if (target) {
      observeClick(target, {
        path: window.location.pathname,
      })
    }
  }
  document.addEventListener('click', clickHandler, { passive: true })
  
  // 🎯 TRACKING AUTOMATIQUE : Intercepter les soumissions de formulaires
  submitHandler = (e) => {
    const form = e.target
    if (form && form.tagName === 'FORM') {
      const formData = new FormData(form)
      const formObject = {}
      for (const [key] of formData.entries()) {
        formObject[key] = '[hidden]' // Ne pas envoyer les valeurs sensibles
      }
      observeFormSubmit(form.id || form.name || 'unknown', formObject, {
        path: window.location.pathname,
      })
    }
  }
  document.addEventListener('submit', submitHandler, { passive: true })
  
  // 🎯 TRACKING AUTOMATIQUE : Détecter les navigations (React Router)
  let lastPath = window.location.pathname
  const checkNavigation = () => {
    const currentPath = window.location.pathname
    if (currentPath !== lastPath) {
      observeNavigation(lastPath, currentPath)
      lastPath = currentPath
    }
  }

  const wrapHistory = (method) => {
    const original = history[method]
    if (!original) return () => {}
    history[method] = function (...args) {
      const result = original.apply(this, args)
      checkNavigation()
      return result
    }
    return () => {
      history[method] = original
    }
  }

  if (historyCleanup) historyCleanup()
  const restorePush = wrapHistory('pushState')
  const restoreReplace = wrapHistory('replaceState')
  historyCleanup = () => {
    restorePush()
    restoreReplace()
  }

  popstateHandler = () => checkNavigation()
  window.addEventListener('popstate', popstateHandler)
  
  // 🎯 TRACKING AUTOMATIQUE : Détecter les re-renders excessifs (via MutationObserver)
  if (window.MutationObserver && (document.body || document.documentElement)) {
    let renderCount = 0
    let lastRenderTime = Date.now()
    mutationObserver = new MutationObserver(() => {
      const now = Date.now()
      if (now - lastRenderTime < 100) {
        renderCount++
        if (renderCount > 20) {
          observeFlicker('global', renderCount, {
            path: window.location.pathname,
          })
        }
      } else {
        renderCount = 0
      }
      lastRenderTime = now
    })
    
    const root = document.getElementById('root') || document.body || document.documentElement
    mutationObserver.observe(root, {
      childList: true,
      subtree: false,
      attributes: false,
    })
  }
  
  // Flush périodique même si queue pas pleine
  // 🔥 FIX CRITIQUE : Nettoyer l'interval précédent si existe
  if (flushInterval) {
    clearInterval(flushInterval)
  }
  flushInterval = setInterval(flushEvents, FLUSH_INTERVAL * 2)
  
  // Flush avant déchargement de la page
  window.addEventListener('beforeunload', () => {
    flushEvents()
  })
  
  logger.info('[Observability] Initialisé avec tracking automatique')
}

/**
 * Désactive l'observabilité et nettoie toutes les ressources
 * 🔥 FIX CRITIQUE : Fonction de cleanup pour éviter les memory leaks
 */
export function deactivateObservability() {
  // Nettoyer les intervals
  if (navigationInterval) {
    clearInterval(navigationInterval)
    navigationInterval = null
  }

  if (popstateHandler) {
    window.removeEventListener('popstate', popstateHandler)
    popstateHandler = null
  }

  if (historyCleanup) {
    historyCleanup()
    historyCleanup = null
  }
  
  if (flushInterval) {
    clearInterval(flushInterval)
    flushInterval = null
  }
  
  // Nettoyer les timeouts
  if (flushTimeout) {
    clearTimeout(flushTimeout)
    flushTimeout = null
  }
  
  if (errorResetTimeout) {
    clearTimeout(errorResetTimeout)
    errorResetTimeout = null
  }
  
  // 🔥 FIX CRITIQUE : Retirer tous les event listeners
  if (typeof window !== 'undefined') {
    if (errorHandler) {
      window.removeEventListener('error', errorHandler)
      errorHandler = null
    }
    
    if (rejectionHandler) {
      window.removeEventListener('unhandledrejection', rejectionHandler)
      rejectionHandler = null
    }
  }
  
  if (typeof document !== 'undefined') {
    if (visibilityHandler) {
      document.removeEventListener('visibilitychange', visibilityHandler)
      visibilityHandler = null
    }
    
    if (clickHandler) {
      document.removeEventListener('click', clickHandler)
      clickHandler = null
    }
    
    if (submitHandler) {
      document.removeEventListener('submit', submitHandler)
      submitHandler = null
    }
  }
  
  // Nettoyer MutationObserver
  if (mutationObserver) {
    mutationObserver.disconnect()
    mutationObserver = null
  }
  
  // Flush final avant désactivation
  flushEvents()
  
  logger.info('[Observability] Désactivé et nettoyé')
}

// Initialiser automatiquement
if (typeof window !== 'undefined') {
  initObservability()
}

