/**
 * ⚡ HOOK FEEDBACK INSTANTANÉ - Réaction < 50ms garantie
 * 
 * Usage :
 * const { execute, status, feedback } = useInstantFeedback({
 *   actionFn: async () => await api.call(),
 *   onSuccess: () => {},
 *   hapticFeedback: true,
 * })
 * 
 * execute() // Feedback immédiat, optimistic update, haptic feedback
 */

import { useState, useCallback, useRef, useEffect } from 'react'
import { startActionTracking, endActionTracking } from '@/lib/observability'
import logger from '@/lib/logger'

const FEEDBACK_DELAY_MS = 50 // Maximum 50ms pour feedback perçu comme instantané

export function useInstantFeedback(options = {}) {
  const {
    actionFn,
    onSuccess,
    onError,
    optimisticUpdate,
    hapticFeedback = false,
    showToast = true,
    successMessage,
    errorMessage,
    metadata = {},
  } = options

  const [status, setStatus] = useState(null) // 'pending' | 'success' | 'error' | 'syncing'
  const [feedback, setFeedback] = useState(null)
  const actionIdRef = useRef(null)
  const timeoutRef = useRef(null)
  
  // 🔥 FIX : Cleanup des timeouts lors du démontage
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
        timeoutRef.current = null
      }
    }
  }, [])

  const execute = useCallback(async (...args) => {
    // 1. FEEDBACK IMMÉDIAT (< 50ms)
    const feedbackStart = Date.now()
    setStatus('pending')
    
    // Haptic feedback immédiat
    if (hapticFeedback && 'vibrate' in navigator) {
      navigator.vibrate(10) // Vibration légère
    }

    // Générer ID pour tracking
    const actionId = `action_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    actionIdRef.current = actionId
    startActionTracking(actionId, 'user_action', metadata)

    // 2. OPTIMISTIC UPDATE (si fourni)
    let rollbackFn = null
    if (optimisticUpdate) {
      try {
        rollbackFn = optimisticUpdate(...args)
        setStatus('syncing') // État de synchronisation
      } catch (error) {
        logger.warn('[useInstantFeedback] Erreur optimistic update:', error)
      }
    } 

    // 3. Vérifier que le feedback est bien < 50ms
    const feedbackDelay = Date.now() - feedbackStart
    if (feedbackDelay > FEEDBACK_DELAY_MS) {
      logger.warn(`[useInstantFeedback] Feedback trop lent: ${feedbackDelay}ms`)
    }

    try {
      // 4. Exécuter l'action
      const result = await actionFn(...args)

      // 5. SUCCÈS
      setStatus('success')
      endActionTracking(actionId, true)

      // Haptic feedback succès
      if (hapticFeedback && 'vibrate' in navigator) {
        navigator.vibrate([50, 30, 50]) // Vibration de succès
      }

      // Toast succès
      if (showToast && successMessage) {
        const toast = (await import('react-hot-toast')).default
        toast.success(successMessage, {
          duration: 2000,
          icon: '✅',
        })
      }

      // Callback succès
      if (onSuccess) {
        await onSuccess(result, ...args)
      }

      // Réinitialiser après animation
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      timeoutRef.current = setTimeout(() => {
        setStatus(null)
        setFeedback(null)
      }, 300)

      return result
    } catch (error) {
      // 6. ERREUR : Rollback si nécessaire
      if (rollbackFn && typeof rollbackFn === 'function') {
        try {
          rollbackFn()
        } catch (rollbackError) {
          logger.warn('[useInstantFeedback] Erreur rollback:', rollbackError)
        }
      }

      setStatus('error')
      endActionTracking(actionId, false, error)

      // Haptic feedback erreur
      if (hapticFeedback && 'vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]) // Vibration d'erreur
      }

      // Toast erreur
      if (showToast) {
        const toast = (await import('react-hot-toast')).default
        toast.error(errorMessage || error.response?.data?.error || 'Une erreur s\'est produite', {
          duration: 3000,
          icon: '❌',
        })
      }

      // Callback erreur
      if (onError) {
        onError(error, ...args)
      } else {
        throw error
      }

      // Réinitialiser après animation
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      timeoutRef.current = setTimeout(() => {
        setStatus(null)
        setFeedback(null)
      }, 500)
    }
  }, [actionFn, onSuccess, onError, optimisticUpdate, hapticFeedback, showToast, successMessage, errorMessage, metadata])

  return {
    execute,
    status,
    feedback,
    isPending: status === 'pending' || status === 'syncing',
    isSuccess: status === 'success',
    isError: status === 'error',
  }
}
