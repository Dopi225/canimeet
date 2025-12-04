/**
 * Utilitaires pour la gestion standardisée des erreurs
 * 
 * Fournit des fonctions pour extraire et formater les messages d'erreur
 * de manière cohérente dans toute l'application
 */

/**
 * Extrait le message d'erreur depuis une erreur API
 * 
 * @param {Error} error - L'erreur à traiter
 * @param {string} defaultMessage - Message par défaut si aucun message n'est trouvé
 * @returns {string} Le message d'erreur formaté
 */
export function getErrorMessage(error, defaultMessage = 'Une erreur s\'est produite') {
  if (!error) return defaultMessage

  // Erreur réseau (pas de réponse du serveur)
  if (!error.response && error.request) {
    if (!navigator.onLine) {
      return 'Vous êtes hors ligne. Vérifiez votre connexion internet.'
    }
    return 'Impossible de contacter le serveur. Veuillez réessayer plus tard.'
  }

  // Erreur avec réponse du serveur
  if (error.response?.data) {
    const errorData = error.response.data

    // Message d'erreur direct
    if (errorData.error) {
      return errorData.error
    }

    // Message dans un champ message
    if (errorData.message) {
      return errorData.message
    }

    // Erreurs de validation (tableau d'erreurs)
    if (errorData.errors && Array.isArray(errorData.errors)) {
      return errorData.errors.join(', ')
    }

    // Erreurs de validation (objet)
    if (errorData.errors && typeof errorData.errors === 'object') {
      const errorMessages = Object.values(errorData.errors).flat()
      return errorMessages.join(', ')
    }
  }

  // Message d'erreur générique
  if (error.message) {
    return error.message
  }

  return defaultMessage
}

/**
 * Vérifie si une erreur est récupérable (peut être réessayée)
 * 
 * @param {Error} error - L'erreur à vérifier
 * @returns {boolean} True si l'erreur peut être réessayée
 */
export function isRetryableError(error) {
  if (!error) return false

  // Erreurs réseau sont récupérables
  if (!error.response && error.request) {
    return true
  }

  // Erreurs 5xx sont généralement récupérables
  if (error.response?.status >= 500 && error.response?.status < 600) {
    return true
  }

  // Timeout est récupérable
  if (error.code === 'ECONNABORTED' || error.message?.includes('timeout')) {
    return true
  }

  // Erreurs 429 (rate limit) sont récupérables après un délai
  if (error.response?.status === 429) {
    return true
  }

  return false
}

/**
 * Extrait le code d'erreur depuis une erreur API
 * 
 * @param {Error} error - L'erreur à traiter
 * @returns {string|null} Le code d'erreur ou null
 */
export function getErrorCode(error) {
  if (!error?.response?.data) return null
  return error.response.data.error_code || error.response.data.code || null
}

/**
 * Vérifie si une erreur indique que l'utilisateur doit se reconnecter
 * 
 * @param {Error} error - L'erreur à vérifier
 * @returns {boolean} True si l'utilisateur doit se reconnecter
 */
export function requiresReauth(error) {
  const errorCode = getErrorCode(error)
  return errorCode === 'EXPIRED_TOKEN' || 
         errorCode === 'DEVICE_SESSION_INVALIDATED' ||
         error?.response?.status === 401
}

/**
 * Formate un message d'erreur avec possibilité de retry
 * 
 * @param {Error} error - L'erreur à formater
 * @param {string} defaultMessage - Message par défaut
 * @param {Function} onRetry - Fonction de retry (optionnelle)
 * @returns {Object} Objet avec message et options de toast
 */
export function formatErrorForToast(error, defaultMessage = 'Une erreur s\'est produite', onRetry = null) {
  const message = getErrorMessage(error, defaultMessage)
  const isRetryable = onRetry && isRetryableError(error)

  const toastOptions = {
    duration: isRetryable ? 8000 : 5000, // Plus long pour les erreurs récupérables
    id: `error-${Date.now()}`, // ID unique pour éviter les doublons
  }

  if (isRetryable) {
    toastOptions.action = {
      label: 'Réessayer',
      onClick: () => {
        if (onRetry) {
          onRetry()
        }
      }
    }
  }

  return {
    message,
    options: toastOptions
  }
}

/**
 * Affiche une erreur avec retry automatique (exponential backoff)
 * 
 * @param {Error} error - L'erreur à afficher
 * @param {Function} toastError - Fonction toast.error
 * @param {Function} retryFn - Fonction à réessayer
 * @param {number} maxRetries - Nombre maximum de tentatives (défaut: 3)
 */
export function showErrorWithRetry(error, toastError, retryFn, maxRetries = 3) {
  const message = getErrorMessage(error, 'Une erreur s\'est produite')
  const isRetryable = isRetryableError(error)
  
  if (isRetryable && retryFn && maxRetries > 0) {
    let retryCount = 0
    
    const attemptRetry = () => {
      retryCount++
      if (retryCount <= maxRetries) {
        const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 10000) // Exponential backoff, max 10s
        setTimeout(() => {
          retryFn()
        }, delay)
      }
    }
    
    toastError(message, {
      duration: 8000,
      action: {
        label: 'Réessayer',
        onClick: attemptRetry
      }
    })
  } else {
    toastError(message, {
      duration: 5000,
    })
  }
}

