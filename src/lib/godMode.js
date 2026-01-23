/**
 * 🎯 GOD MODE - Système d'activation globale
 * 
 * Active l'observabilité complète et le tracking automatique
 * pour que l'admin puisse voir TOUT en production
 */

import { observeUserAction, observeNavigation, observeClick, observeFormSubmit } from './observability.js'
import logger from './logger.js'

let isGodModeActive = false
// 🔥 FIX CRITIQUE : Stocker les références pour le cleanup
let navigationObserver = null
let clickHandler = null
let submitHandler = null
let visibilityHandler = null
let originalFetch = null

/**
 * Active GOD MODE partout dans l'application
 */
export function activateGodMode() {
  if (isGodModeActive) {
    logger.warn('[GOD MODE] Déjà activé')
    return
  }

  if (typeof window === 'undefined') return

  logger.info('🎯 [GOD MODE] Activation en cours...')

  // 🔥 FIX CRITIQUE : Nettoyer d'abord si déjà activé (sécurité)
  deactivateGodMode()

  // 🎯 TRACKING AUTOMATIQUE : Intercepter toutes les navigations React Router
  let lastPath = window.location.pathname
  navigationObserver = setInterval(() => {
    const currentPath = window.location.pathname
    if (currentPath !== lastPath) {
      observeNavigation(lastPath, currentPath, {
        timestamp: new Date().toISOString(),
      })
      lastPath = currentPath
    }
  }, 100)

  // 🎯 TRACKING AUTOMATIQUE : Intercepter tous les clics importants
  clickHandler = (e) => {
    const target = e.target.closest('button, a, [role="button"], [data-action], [data-track]')
    if (target) {
      const action = target.getAttribute('data-action') || 
                     target.getAttribute('data-track') ||
                     target.textContent?.trim()?.substring(0, 50) ||
                     'click'
      
      observeClick(target, {
        action,
        path: window.location.pathname,
        timestamp: new Date().toISOString(),
      })
    }
  }
  document.addEventListener('click', clickHandler, { passive: true })

  // 🎯 TRACKING AUTOMATIQUE : Intercepter les soumissions de formulaires
  submitHandler = (e) => {
    const form = e.target
    if (form && form.tagName === 'FORM') {
      const formId = form.id || form.name || 'unknown'
      observeUserAction('form_submit', {
        formId,
        path: window.location.pathname,
        timestamp: new Date().toISOString(),
      })
    }
  }
  document.addEventListener('submit', submitHandler, { passive: true })

  // 🎯 TRACKING AUTOMATIQUE : Observer les changements de visibilité (abandon)
  let visibilityStartTime = Date.now()
  visibilityHandler = () => {
    if (document.hidden) {
      const timeSpent = Date.now() - visibilityStartTime
      observeUserAction('page_abandon', {
        path: window.location.pathname,
        timeSpent,
        timestamp: new Date().toISOString(),
      })
    } else {
      visibilityStartTime = Date.now()
    }
  }
  document.addEventListener('visibilitychange', visibilityHandler)

  // 🎯 TRACKING AUTOMATIQUE : Observer les erreurs réseau
  originalFetch = window.fetch
  window.fetch = async function(...args) {
    const startTime = Date.now()
    try {
      const response = await originalFetch.apply(this, args)
      const duration = Date.now() - startTime
      
      // Observer les requêtes lentes
      if (duration > 1000) {
        observeUserAction('slow_network_request', {
          url: args[0]?.toString() || 'unknown',
          duration,
          timestamp: new Date().toISOString(),
        })
      }
      
      return response
    } catch (error) {
      observeUserAction('network_error', {
        url: args[0]?.toString() || 'unknown',
        error: error?.message || String(error),
        timestamp: new Date().toISOString(),
      })
      throw error
    }
  }

  isGodModeActive = true
  logger.info('✅ [GOD MODE] Activé avec succès - Tous les événements sont trackés')
  
  // Observer l'activation elle-même
  observeUserAction('god_mode_activated', {
    timestamp: new Date().toISOString(),
  })
}

/**
 * Désactive GOD MODE
 */
export function deactivateGodMode() {
  if (!isGodModeActive && !navigationObserver && !clickHandler) {
    return
  }

  logger.info('🎯 [GOD MODE] Désactivation...')
  
  // 🔥 FIX CRITIQUE : Nettoyer l'interval de navigation
  if (navigationObserver) {
    clearInterval(navigationObserver)
    navigationObserver = null
  }
  
  // 🔥 FIX CRITIQUE : Retirer les event listeners
  if (clickHandler) {
    document.removeEventListener('click', clickHandler)
    clickHandler = null
  }
  
  if (submitHandler) {
    document.removeEventListener('submit', submitHandler)
    submitHandler = null
  }
  
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler)
    visibilityHandler = null
  }
  
  // 🔥 FIX CRITIQUE : Restaurer window.fetch original
  if (originalFetch && typeof window !== 'undefined') {
    window.fetch = originalFetch
    originalFetch = null
  }
  
  isGodModeActive = false
  logger.info('✅ [GOD MODE] Désactivé avec succès')
}

/**
 * Vérifie si GOD MODE est actif
 */
export function getGodModeStatus() {
  return isGodModeActive
}

// Auto-activation en production
if (typeof window !== 'undefined' && import.meta.env.PROD) {
  // Activer automatiquement en production
  activateGodMode()
}

