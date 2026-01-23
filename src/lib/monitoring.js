/**
 * Système de monitoring des erreurs et performances
 * Intégration avec Sentry pour production
 */

import logger from './logger.js'

let Sentry = null
let isInitialized = false

/**
 * Initialise le monitoring (Sentry, etc.)
 */
export async function initMonitoring() { 
  if (typeof window === 'undefined') return

}

/**
 * Capture une exception pour le monitoring
 * @param {Error} error - L'erreur à capturer
 * @param {object} context - Contexte additionnel
 */
export function captureException(error, context = {}) {
  logger.error('[Monitoring] Exception capturée:', error, context)
  
  // Envoyer à Sentry si initialisé
  if (isInitialized && Sentry) {
    try {
      Sentry.captureException(error, {
        contexts: { custom: context },
        tags: {
          component: context.component || 'unknown',
        },
      })
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de l\'envoi à Sentry:', e)
    }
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
  
  // Envoyer à Sentry si initialisé (seulement pour warnings et errors)
  if (isInitialized && Sentry && (level === 'warning' || level === 'error')) {
    try {
      Sentry.captureMessage(message, {
        level: level === 'warning' ? 'warning' : 'error',
        contexts: { custom: context },
      })
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de l\'envoi à Sentry:', e)
    }
  }
}

/**
 * Ajoute du contexte utilisateur au monitoring
 * @param {object} user - Données utilisateur (sans informations sensibles)
 */
export function setUserContext(user) {
  if (isInitialized && Sentry) {
    try {
      Sentry.setUser({
        id: user.id?.toString(),
        username: user.username || undefined,
        // Ne PAS inclure email, password, token, etc. (RGPD)
      })
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de la définition du contexte utilisateur:', e)
    }
  }
}

/**
 * Efface le contexte utilisateur (déconnexion)
 */
export function clearUserContext() {
  if (isInitialized && Sentry) {
    try {
      Sentry.setUser(null)
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de l\'effacement du contexte utilisateur:', e)
    }
  }
}

/**
 * Ajoute du contexte additionnel au monitoring
 * @param {string} key - Clé du contexte
 * @param {object} context - Valeur du contexte
 */
export function setContext(key, context) {
  if (isInitialized && Sentry) {
    try {
      Sentry.setContext(key, context)
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de la définition du contexte:', e)
    }
  }
}

/**
 * Crée un breadcrumb pour le monitoring
 * @param {string} message - Message du breadcrumb
 * @param {string} category - Catégorie
 * @param {string} level - Niveau (info, warning, error)
 */
export function addBreadcrumb(message, category = 'default', level = 'info') {
  if (isInitialized && Sentry) {
    try {
      Sentry.addBreadcrumb({
        message,
        category,
        level,
        timestamp: Date.now() / 1000,
      })
    } catch (e) {
      logger.warn('[Monitoring] Erreur lors de l\'ajout du breadcrumb:', e)
    }
  }
}

