/**
 * 🔥 AUDIT 2025 : Système centralisé de messages d'erreur contextuels
 * Messages avec solutions proposées pour améliorer l'expérience utilisateur
 * Utilise les stores centralisés (networkStore, gpsStore) pour des messages plus précis
 */

export const ERROR_MESSAGES = {
  NETWORK_ERROR: {
    title: 'Problème de connexion',
    message: 'Vérifie ta connexion internet et réessaye.',
    action: 'Réessayer',
    retryable: true,
    icon: '📡',
  },
  NETWORK_SLOW: {
    title: 'Connexion lente',
    message: 'Ta connexion est lente. L\'action peut prendre plus de temps.',
    action: 'Réessayer',
    retryable: true,
    icon: '🐌',
  },
  GPS_ERROR: {
    title: 'GPS indisponible',
    message: 'Active le GPS dans les paramètres de ton appareil pour utiliser la carte.',
    action: 'Ouvrir les paramètres',
    retryable: false,
    icon: '📍',
  },
  RATE_LIMIT: {
    title: 'Trop de requêtes',
    message: 'Patient quelques instants avant de réessayer.',
    action: 'Réessayer dans 30s',
    retryable: true,
    retryAfter: 30000,
    icon: '⏱️',
  },
  UNAUTHORIZED: {
    title: 'Session expirée',
    message: 'Ta session a expiré. Reconnecte-toi.',
    action: 'Se reconnecter',
    retryable: false,
    icon: '🔐',
  },
  NOT_FOUND: {
    title: 'Contenu introuvable',
    message: 'Le contenu demandé n\'existe pas ou a été supprimé.',
    action: 'Retour',
    retryable: false,
    icon: '🔍',
  },
  SERVER_ERROR: {
    title: 'Erreur serveur',
    message: 'Une erreur est survenue. Notre équipe a été notifiée.',
    action: 'Réessayer',
    retryable: true,
    icon: '⚠️',
  },
  TIMEOUT: {
    title: 'Délai dépassé',
    message: 'La requête a pris trop de temps. Vérifie ta connexion.',
    action: 'Réessayer',
    retryable: true,
    icon: '⏳',
  },
}

/**
 * Récupère le message d'erreur approprié selon le type d'erreur
 * 🔥 AUDIT 2025 : Utilise le store réseau centralisé pour détecter réseau lent
 */
export function getErrorMessage(error) {
  if (!error) return ERROR_MESSAGES.NETWORK_ERROR

  // 🔥 AUDIT 2025 : Utiliser le store réseau centralisé
  try {
    const { useNetworkStore } = require('@/store/networkStore')
    const networkStatus = useNetworkStore.getState().status
    const isSlow = useNetworkStore.getState().isSlow
    
    if (networkStatus === 'offline') {
      return ERROR_MESSAGES.NETWORK_ERROR
    }
    if (networkStatus === 'slow' || isSlow) {
      return ERROR_MESSAGES.NETWORK_SLOW
    }
  } catch {
    // Fallback si store non disponible
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return ERROR_MESSAGES.NETWORK_ERROR
    }
  }

  // Erreur HTTP
  const status = error?.response?.status
  if (status === 429) {
    return ERROR_MESSAGES.RATE_LIMIT
  }
  if (status === 401 || status === 403) {
    return ERROR_MESSAGES.UNAUTHORIZED
  }
  if (status === 404) {
    return ERROR_MESSAGES.NOT_FOUND
  }
  if (status >= 500) {
    return ERROR_MESSAGES.SERVER_ERROR
  }

  // Erreur GPS
  if (error?.code === 'GPS_ERROR' || error?.message?.includes('GPS')) {
    return ERROR_MESSAGES.GPS_ERROR
  }

  // Timeout
  if (error?.code === 'ECONNABORTED' || error?.message?.includes('timeout')) {
    return ERROR_MESSAGES.TIMEOUT
  }

  // Par défaut
  return ERROR_MESSAGES.NETWORK_ERROR
}

