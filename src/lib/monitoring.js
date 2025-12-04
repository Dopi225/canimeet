/**
 * Système de monitoring des erreurs et performances
 * Prêt pour intégration avec Sentry ou autres services
 */

import logger from './logger.js'

/**
 * Initialise le monitoring (Sentry, etc.)
 * Pour l'instant, log seulement. Prêt pour intégration Sentry.
 */
export function initMonitoring() {
  if (typeof window === 'undefined') return

  // En production, on pourrait initialiser Sentry ici
  if (import.meta.env.PROD) {
    // Exemple d'intégration Sentry (décommenter si Sentry installé)
    /*
    import * as Sentry from '@sentry/react'
    
    Sentry.init({
      dsn: import.meta.env.VITE_SENTRY_DSN,
      environment: 'production',
      tracesSampleRate: 0.1, // 10% des transactions
      beforeSend(event, hint) {
        // Filtrer les erreurs sensibles
        if (event.request?.url?.includes('/auth/')) {
          return null // Ne pas logger les erreurs d'auth
        }
        return event
      }
    })
    */
    
    logger.debug('[Monitoring] Monitoring initialisé (mode production)')
  } else {
    logger.debug('[Monitoring] Monitoring initialisé (mode développement)')
  }
}

/**
 * Capture une exception pour le monitoring
 * @param {Error} error - L'erreur à capturer
 * @param {object} context - Contexte additionnel
 */
export function captureException(error, context = {}) {
  logger.error('[Monitoring] Exception capturée:', error, context)
  
  // En production, envoyer à Sentry
  if (import.meta.env.PROD) {
    // if (window.Sentry) {
    //   window.Sentry.captureException(error, { contexts: { custom: context } })
    // }
  }
}

/**
 * Capture un message pour le monitoring
 * @param {string} message - Le message à capturer
 * @param {string} level - Niveau (info, warning, error)
 * @param {object} context - Contexte additionnel
 */
export function captureMessage(message, level = 'info', context = {}) {
  logger[level]('[Monitoring]', message, context)
  
  // En production, envoyer à Sentry
  if (import.meta.env.PROD) {
    // if (window.Sentry) {
    //   window.Sentry.captureMessage(message, { level, contexts: { custom: context } })
    // }
  }
}

/**
 * Ajoute du contexte utilisateur au monitoring
 * @param {object} user - Données utilisateur (sans informations sensibles)
 */
export function setUserContext(user) {
  if (import.meta.env.PROD) {
    // if (window.Sentry) {
    //   window.Sentry.setUser({
    //     id: user.id,
    //     // Ne PAS inclure email, password, token, etc.
    //   })
    // }
  }
}

/**
 * Ajoute du contexte additionnel au monitoring
 * @param {string} key - Clé du contexte
 * @param {object} context - Valeur du contexte
 */
export function setContext(key, context) {
  if (import.meta.env.PROD) {
    // if (window.Sentry) {
    //   window.Sentry.setContext(key, context)
    // }
  }
}

/**
 * Crée un breadcrumb pour le monitoring
 * @param {string} message - Message du breadcrumb
 * @param {string} category - Catégorie
 * @param {string} level - Niveau (info, warning, error)
 */
export function addBreadcrumb(message, category = 'default', level = 'info') {
  if (import.meta.env.PROD) {
    // if (window.Sentry) {
    //   window.Sentry.addBreadcrumb({
    //     message,
    //     category,
    //     level,
    //     timestamp: Date.now() / 1000
    //   })
    // }
  }
}

