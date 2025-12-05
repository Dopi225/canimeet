import { useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { getErrorMessage, isRetryableError, requiresReauth } from '@/lib/errorUtils'
import { useAuthStore } from '@/store/authStore'
import logger from '@/lib/logger'

/**
 * Hook pour gestion d'erreurs améliorée avec fallbacks et retry intelligent
 * AUDIT 2025 : Gestion d'erreurs complète avec fallbacks
 */
export function useErrorHandler() {
  const queryClient = useQueryClient()
  const { logout } = useAuthStore()

  /**
   * Gère une erreur avec fallback et retry intelligent
   */
  const handleError = useCallback((error, options = {}) => {
    const {
      defaultMessage = 'Une erreur s\'est produite',
      onRetry = null,
      showToast = true,
      maxRetries = 3,
      fallbackAction = null
    } = options

    // Logger l'erreur
    logger.error('Error handled:', error)

    // Vérifier si l'utilisateur doit se reconnecter
    if (requiresReauth(error)) {
      if (showToast) {
        toast.error('Votre session a expiré. Veuillez vous reconnecter.', {
          duration: 5000,
        })
      }
      logout()
      return
    }

    // Extraire le message d'erreur
    const message = getErrorMessage(error, defaultMessage)
    const isRetryable = isRetryableError(error)

    // Afficher le toast avec option de retry
    if (showToast) {
      if (isRetryable && onRetry && maxRetries > 0) {
        let retryCount = 0
        
        const attemptRetry = () => {
          retryCount++
          if (retryCount <= maxRetries) {
            const delay = Math.min(1000 * Math.pow(2, retryCount - 1), 10000) // Exponential backoff
            setTimeout(() => {
              onRetry()
            }, delay)
          } else if (fallbackAction) {
            // Si max retries atteint, exécuter l'action de fallback
            fallbackAction()
          }
        }
        
        toast.error(message, {
          duration: 8000,
          action: {
            label: 'Réessayer',
            onClick: attemptRetry
          }
        })
      } else {
        toast.error(message, {
          duration: 5000,
        })
      }
    }

    // Retourner les informations pour traitement personnalisé
    return {
      message,
      isRetryable,
      requiresReauth: requiresReauth(error),
      error
    }
  }, [logout])

  /**
   * Gère une erreur de query React Query avec fallback
   */
  const handleQueryError = useCallback((error, queryKey, fallbackData = null) => {
    const errorInfo = handleError(error, {
      defaultMessage: 'Erreur lors du chargement des données',
      showToast: true
    })

    // Si on a des données de fallback, les utiliser
    if (fallbackData && queryKey) {
      queryClient.setQueryData(queryKey, fallbackData)
      logger.info('Using fallback data for query:', queryKey)
    }

    return errorInfo
  }, [handleError, queryClient])

  /**
   * Gère une erreur de mutation avec rollback
   */
  const handleMutationError = useCallback((error, context, queryKey, onRetry = null) => {
    // Rollback si contexte disponible
    if (context?.previousData && queryKey) {
      queryClient.setQueryData(queryKey, context.previousData)
      logger.info('Rolled back mutation data for query:', queryKey)
    }

    return handleError(error, {
      defaultMessage: 'Erreur lors de l\'opération',
      onRetry,
      showToast: true
    })
  }, [handleError, queryClient])

  /**
   * Gère une erreur réseau avec retry automatique
   */
  const handleNetworkError = useCallback((error, retryFn, maxRetries = 3) => {
    if (!navigator.onLine) {
      toast.error('Vous êtes hors ligne. Vérifiez votre connexion internet.', {
        duration: 5000,
        icon: '📡'
      })
      return
    }

    return handleError(error, {
      defaultMessage: 'Problème de connexion. Vérifiez votre réseau.',
      onRetry: retryFn,
      maxRetries,
      showToast: true
    })
  }, [handleError])

  return {
    handleError,
    handleQueryError,
    handleMutationError,
    handleNetworkError
  }
}

