/**
 * Système de monitoring des erreurs et performances
 * Intégration avec Sentry pour production
 */

import logger from './logger.js'
import { sentryDsn } from '@/config/env.js'

let Sentry = null
let isInitialized = false

const SENSITIVE_KEYS = ['password', 'token', 'access_token', 'refresh_token', 'email', 'authorization']

function sanitizeContext(context = {}) {
  if (!context || typeof context !== 'object') return {}
  const sanitized = { ...context }
  SENSITIVE_KEYS.forEach((key) => {
    if (key in sanitized) sanitized[key] = '[REDACTED]'
  })
  return sanitized
}

/**
 * Initialise le monitoring (Sentry) si VITE_SENTRY_DSN est défini.
 * À appeler au démarrage de l'app (main.jsx).
 */
export async function initMonitoring() {
  if (typeof window === 'undefined') return
  if (!sentryDsn) return

  try {
    const SentrySDK = await import('@sentry/react')
    Sentry = SentrySDK

    Sentry.init({
      dsn: sentryDsn,
      environment: import.meta.env.MODE || 'production',
      tracesSampleRate: 0.1,
      // Replay optionnel (décommenter si @sentry/react >= 7.27)
      // replaysSessionSampleRate: 0.1,
      // replaysOnErrorSampleRate: 1.0,
      // integrations: [Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true })],
    })

    isInitialized = true
    logger.log('[Monitoring] Sentry initialisé')
  } catch (e) {
    logger.warn('[Monitoring] Erreur init Sentry:', e)
  }
}

/**
 * Capture une exception pour le monitoring
 * @param {Error} error - L'erreur à capturer
 * @param {object} context - Contexte additionnel
 */
export function captureException(error, context = {}) {
  const safeContext = sanitizeContext(context)
  logger.error('[Monitoring] Exception capturée:', error, safeContext)
  
  // Envoyer à Sentry si initialisé
  if (isInitialized && Sentry) {
    try {
      Sentry.captureException(error, {
        contexts: { custom: safeContext },
        tags: {
          component: safeContext.component || 'unknown',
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
  const safeContext = sanitizeContext(context)
  logger[level]('[Monitoring]', message, safeContext)
  
  // Envoyer à Sentry si initialisé (seulement pour warnings et errors)
  if (isInitialized && Sentry && (level === 'warning' || level === 'error')) {
    try {
      Sentry.captureMessage(message, {
        level: level === 'warning' ? 'warning' : 'error',
        contexts: { custom: safeContext },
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

