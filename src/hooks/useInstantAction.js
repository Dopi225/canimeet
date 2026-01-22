import { useState, useCallback, useRef } from 'react'
import { useInstantFeedback } from './useInstantFeedback'

/**
 * ⚡ HOOK ACTION INSTANTANÉE GÉNÉRIQUE
 * 
 * Garantit que TOUTE action utilisateur :
 * 1. Réagit visuellement en < 50ms
 * 2. Affiche un état pending immédiatement
 * 3. Utilise optimistic UI par défaut
 * 4. Gère les erreurs de façon non-bloquante
 * 5. Fournit un feedback clair à chaque étape
 */
export function useInstantAction(options = {}) {
  const {
    actionFn,
    optimisticUpdate,
    onSuccess,
    onError,
    successMessage,
    errorMessage,
    showToast = true, 
    hapticFeedback = true,
  } = options

  const [isPending, setIsPending] = useState(false)
  const [status, setStatus] = useState(null) // 'idle' | 'pending' | 'success' | 'error'
  const timeoutRef = useRef(null)

  const { executeWithFeedback, isPending: isFeedbackPending, feedbackState } = useInstantFeedback({
    onAction: actionFn,
    hapticFeedback,
  })

  const execute = useCallback(async (...args) => {
    // 1. Réaction immédiate (< 50ms)
    setIsPending(true)
    setStatus('pending')

    // 2. Optimistic update si fourni
    let rollbackFn = null
    if (optimisticUpdate) {
      rollbackFn = optimisticUpdate(...args)
    }

    try {
      // 3. Exécuter l'action avec feedback
      const result = await executeWithFeedback(...args)

      // 4. Succès
      setStatus('success')
      setIsPending(false)

      // Callback succès
      if (onSuccess) {
        await onSuccess(result, ...args)
      }

      // Toast succès
      if (showToast && successMessage) {
        const toast = (await import('react-hot-toast')).default
        toast.success(successMessage, {
          duration: 2000,
          icon: '✅',
        })
      }

      // Réinitialiser après animation
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      timeoutRef.current = setTimeout(() => {
        setStatus(null)
      }, 300)

      return result
    } catch (error) {
      // 5. Erreur : rollback si nécessaire
      if (rollbackFn && typeof rollbackFn === 'function') {
        rollbackFn()
      }

      setStatus('error')
      setIsPending(false)

      // Callback erreur
      if (onError) {
        onError(error, ...args)
      } else if (showToast) {
        // Toast erreur par défaut
        const toast = (await import('react-hot-toast')).default
        toast.error(errorMessage || error.response?.data?.error || 'Une erreur s\'est produite', {
          duration: 3000,
          icon: '❌',
        })
      }

      // Réinitialiser après animation
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      timeoutRef.current = setTimeout(() => {
        setStatus(null)
      }, 500)

      throw error
    }
  }, [optimisticUpdate, onSuccess, onError, successMessage, errorMessage, showToast, executeWithFeedback])

  return {
    execute,
    isPending: isPending || isFeedbackPending,
    status,
    feedbackState,
  }
}

