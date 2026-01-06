import { useState, useCallback } from 'react'
import { observeFailedAction } from '@/lib/observability.js'
import toast from 'react-hot-toast'

/**
 * 🛡️ HOOK RETRY INTELLIGENT AVEC ROLLBACK VISUEL
 * 
 * Gère les retries avec :
 * - Backoff exponentiel
 * - Rollback visuel contrôlé
 * - Feedback utilisateur clair
 * - Observation des échecs
 */
export function useRetryWithRollback(options = {}) {
  const {
    maxRetries = 3,
    initialDelay = 1000,
    maxDelay = 30000,
    onRetry = null,
    onRollback = null,
    showToast = true,
  } = options

  const [isRetrying, setIsRetrying] = useState(false)
  const [retryCount, setRetryCount] = useState(0)

  const retry = useCallback(async (mutationFn, variables, previousData = null) => {
    setIsRetrying(true)
    let currentRetry = 0
    let delay = initialDelay

    while (currentRetry < maxRetries) {
      try {
        // Appel de la mutation
        const result = await mutationFn(variables)
        
        // Succès : réinitialiser
        setIsRetrying(false)
        setRetryCount(0)
        
        if (showToast && currentRetry > 0) {
          toast.success('Action réussie après réessai', {
            duration: 2000,
          })
        }
        
        return { success: true, data: result }
      } catch (error) {
        currentRetry++
        setRetryCount(currentRetry)
        
        // 🎯 OBSERVABILITÉ : Observer l'échec
        observeFailedAction('mutation_retry', error, {
          retryCount: currentRetry,
          maxRetries,
        })
        
        // Si dernier essai, rollback
        if (currentRetry >= maxRetries) {
          setIsRetrying(false)
          
          // Rollback visuel
          if (previousData && onRollback) {
            onRollback(previousData)
          }
          
          if (showToast) {
            toast.error(`Échec après ${maxRetries} tentatives. Annulation...`, {
              duration: 3000,
            })
          }
          
          return { success: false, error, retries: currentRetry }
        }
        
        // Attendre avant le prochain essai (backoff exponentiel)
        delay = Math.min(delay * 2, maxDelay)
        
        if (showToast && currentRetry === 1) {
          toast.loading(`Réessai en cours... (${currentRetry}/${maxRetries})`, {
            id: 'retry-toast',
            duration: delay,
          })
        }
        
        await new Promise(resolve => setTimeout(resolve, delay))
        
        // Callback personnalisé
        if (onRetry) {
          await onRetry(currentRetry, error)
        }
      }
    }
    
    setIsRetrying(false)
    return { success: false, retries: currentRetry }
  }, [maxRetries, initialDelay, maxDelay, onRetry, onRollback, showToast])

  return {
    retry,
    isRetrying,
    retryCount,
  }
}

