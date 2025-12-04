/**
 * Système de logging conditionnel
 * En production, tous les logs sont désactivés pour améliorer les performances
 * et éviter l'exposition d'informations sensibles
 */

const isProduction = import.meta.env.PROD
const isDevelopment = import.meta.env.DEV

/**
 * Logger conditionnel
 * - En développement : affiche tous les logs
 * - En production : désactive tous les logs (sauf erreurs critiques)
 */
export const logger = {
  /**
   * Log d'information (désactivé en production)
   */
  log: (...args) => {
    if (!isProduction) {
      console.log(...args)
    }
  },

  /**
   * Log d'erreur (toujours actif, mais formaté en production)
   */
  error: (...args) => {
    if (isProduction) {
      // En production, logger seulement les erreurs critiques
      // Sans stack trace ni données sensibles
      const message = args[0]?.message || args[0] || 'Erreur inconnue'
      console.error('[ERROR]', message)
      
      // Optionnel : envoyer à un service de monitoring (Sentry, etc.)
      // if (window.Sentry) window.Sentry.captureException(args[0])
    } else {
      console.error(...args)
    }
  },

  /**
   * Log d'avertissement (désactivé en production)
   */
  warn: (...args) => {
    if (!isProduction) {
      console.warn(...args)
    }
  },

  /**
   * Log d'information (désactivé en production)
   */
  info: (...args) => {
    if (!isProduction) {
      console.info(...args)
    }
  },

  /**
   * Log de debug (seulement en développement)
   */
  debug: (...args) => {
    if (isDevelopment) {
      console.debug(...args)
    }
  },

  /**
   * Groupe de logs (désactivé en production)
   */
  group: (...args) => {
    if (!isProduction) {
      console.group(...args)
    }
  },

  /**
   * Fin de groupe (désactivé en production)
   */
  groupEnd: () => {
    if (!isProduction) {
      console.groupEnd()
    }
  },

  /**
   * Table (désactivé en production)
   */
  table: (...args) => {
    if (!isProduction) {
      console.table(...args)
    }
  },
}

// Exporter par défaut
export default logger

