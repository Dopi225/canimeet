/**
 * Utilitaires pour la gestion des dates avec timezone de l'utilisateur
 * 
 * Toutes les dates affichées dans l'interface utilisent le timezone
 * géographique de l'utilisateur pour une meilleure expérience utilisateur
 */

/**
 * Obtient le timezone de l'utilisateur basé sur sa zone géographique
 * @returns {string} Timezone IANA (ex: "Europe/Paris", "America/New_York")
 */
export function getUserTimezone() {
  try {
    // Utiliser l'API du navigateur pour obtenir le timezone
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    // Fallback vers Europe/Paris si l'API n'est pas disponible
    return 'Europe/Paris'
  }
}

/**
 * Formate une date avec le timezone de l'utilisateur
 * @param {string|Date} dateString - Date à formater (ISO string ou Date)
 * @param {Object} options - Options de formatage (comme Intl.DateTimeFormat)
 * @returns {string} Date formatée dans le timezone de l'utilisateur
 */
export function formatDateWithTimezone(dateString, options = {}) {
  try {
    if (!dateString) return 'N/A'
    
    const date = typeof dateString === 'string' ? new Date(dateString) : dateString
    
    // Vérifier que la date est valide
    if (isNaN(date.getTime())) {
      return 'N/A' 
    }
    
    const userTimezone = getUserTimezone()
    
    const defaultOptions = {
      timeZone: userTimezone,
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...options
    }
    
    return date.toLocaleDateString('fr-FR', defaultOptions)
  } catch (error) {
    // Import dynamique pour éviter les dépendances circulaires
    import('./logger.js').then(({ default: logger }) => {
      logger.warn('[dateUtils] Erreur format date:', error)
    }).catch(() => {})
    return 'N/A'
  }
}

/**
 * Formate une heure avec le timezone de l'utilisateur
 * @param {string|Date} dateString - Date à formater
 * @param {Object} options - Options de formatage
 * @returns {string} Heure formatée dans le timezone de l'utilisateur
 */
export function formatTimeWithTimezone(dateString, options = {}) {
  try {
    if (!dateString) return 'N/A'
    
    const date = typeof dateString === 'string' ? new Date(dateString) : dateString
    
    if (isNaN(date.getTime())) {
      return 'N/A'
    }
    
    const userTimezone = getUserTimezone()
    
    const defaultOptions = {
      timeZone: userTimezone,
      hour: '2-digit',
      minute: '2-digit',
      ...options
    }
    
    return date.toLocaleTimeString('fr-FR', defaultOptions)
  } catch (error) {
    import('./logger.js').then(({ default: logger }) => {
      logger.warn('[dateUtils] Erreur format heure:', error)
    }).catch(() => {})
    return 'N/A'
  }
}

/**
 * Formate une date et heure complète avec le timezone de l'utilisateur
 * @param {string|Date} dateString - Date à formater
 * @param {Object} options - Options de formatage
 * @returns {string} Date et heure formatées dans le timezone de l'utilisateur
 */
export function formatDateTimeWithTimezone(dateString, options = {}) {
  try {
    if (!dateString) return 'N/A'
    
    const date = typeof dateString === 'string' ? new Date(dateString) : dateString
    
    if (isNaN(date.getTime())) {
      return 'N/A'
    }
    
    const userTimezone = getUserTimezone()
    
    const defaultOptions = {
      timeZone: userTimezone,
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      ...options
    }
    
    return date.toLocaleString('fr-FR', defaultOptions)
  } catch (error) {
    import('./logger.js').then(({ default: logger }) => {
      logger.warn('[dateUtils] Erreur format date/heure:', error)
    }).catch(() => {})
    return 'N/A'
  }
}

/**
 * Formate une durée entre deux dates
 * @param {string|Date} startTime - Date de début
 * @param {string|Date} endTime - Date de fin (optionnel, utilise Date.now() si non fourni)
 * @returns {string} Durée formatée (ex: "2h30", "45 min")
 */
export function formatDuration(startTime, endTime = null) {
  try {
    if (!startTime) return 'N/A'
    
    const start = typeof startTime === 'string' ? new Date(startTime) : startTime
    const end = endTime 
      ? (typeof endTime === 'string' ? new Date(endTime) : endTime)
      : new Date()
    
    // Vérifier que les dates sont valides
    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      return 'N/A'
    }
    
    const diffMinutes = Math.round((end - start) / 60000)
    if (diffMinutes < 0) return 'N/A' // Durée négative = erreur
    if (diffMinutes < 60) return `${diffMinutes} min`
    
    const hours = Math.floor(diffMinutes / 60)
    const minutes = diffMinutes % 60
    return `${hours}h${minutes > 0 ? minutes : ''}`
  } catch (error) {
    import('./logger.js').then(({ default: logger }) => {
      logger.warn('[dateUtils] Erreur format durée:', error)
    }).catch(() => {})
    return 'N/A'
  }
}

/**
 * Convertit une date locale en ISO string avec timezone
 * Note: Le serveur devrait stocker en UTC, cette fonction est pour l'affichage uniquement
 * @param {Date} date - Date locale
 * @returns {string} ISO string (UTC)
 */
export function toISOStringWithTimezone(date) {
  // Le serveur attend une date ISO en UTC
  // JavaScript gère automatiquement la conversion
  return date.toISOString()
}

