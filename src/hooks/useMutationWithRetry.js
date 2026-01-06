import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRetryWithRollback } from './useRetryWithRollback'
import { observeMutation, observeFailedAction } from '@/lib/observability'
import { isRetryableError } from '@/lib/errorUtils'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'

/**
 * 🛡️ HOOK MUTATION AVEC RETRY INTELLIGENT AUTOMATIQUE
 * 
 * Wrapper autour de useMutation qui ajoute automatiquement :
 * - Retry intelligent avec backoff exponentiel
 * - Rollback visuel contrôlé
 * - Observation des mutations et échecs
 * - Feedback utilisateur clair
 */
export function useMutationWithRetry(options = {}) {
  const {
    mutationFn,
    onMutate,
    onSuccess,
    onError,
    queryKeys = [],
    optimisticUpdate,
    maxRetries = 3,
    showToast = true,
    ...restOptions
  } = options

  const queryClient = useQueryClient()
  const { retry, isRetrying } = useRetryWithRollback({
    maxRetries,
    showToast,
    onRollback: (previousData) => {
      // Rollback automatique du cache
      if (previousData && typeof previousData === 'object') {
        Object.entries(previousData).forEach(([key, data]) => {
          try {
            const parsedKey = JSON.parse(key)
            queryClient.setQueryData(parsedKey, data)
          } catch { 
            queryClient.setQueryData(key, data)
          }
        })
      }
    },
  })

  const mutation = useMutation({
    mutationFn: async (variables) => {
      // 🎯 OBSERVABILITÉ : Observer la mutation
      const startTime = Date.now()
      
      const result = await mutationFn(variables)
      
      // Observer le succès
      observeMutation(
        typeof queryKeys === 'function' ? 'dynamic' : queryKeys[0]?.[0] || 'mutation',
        'success',
        {
          duration: Date.now() - startTime,
        }
      )
      
      return result
    },
    onMutate: async (variables) => {
      // Snapshot des données précédentes pour rollback
      const previousData = {}
      
      const keysToSnapshot = Array.isArray(queryKeys)
        ? queryKeys
        : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
      
      keysToSnapshot.forEach(key => {
        const data = queryClient.getQueryData(key)
        if (data !== undefined) {
          previousData[JSON.stringify(key)] = data
        }
      })
      
      // Mise à jour optimiste si fournie
      if (optimisticUpdate) {
        const updates = optimisticUpdate(variables, queryClient)
        
        if (Array.isArray(updates)) {
          updates.forEach(({ queryKey, updater }) => {
            if (queryKey && updater) {
              queryClient.setQueryData(queryKey, updater)
            }
          })
        } else if (updates && typeof updates === 'object') {
          Object.entries(updates).forEach(([key, updater]) => {
            try {
              const parsedKey = JSON.parse(key)
              queryClient.setQueryData(parsedKey, updater)
            } catch (error) {
              // 🔥 FIX : Logger l'erreur de parsing en mode debug (fallback sur key directe)
              logger.debug('[useMutationWithRetry] Erreur parsing key, utilisation directe:', error)
              queryClient.setQueryData(key, updater)
            }
          })
        }
      }
      
      // Callback personnalisé
      const customContext = onMutate ? await onMutate(variables) : {}
      
      return { previousData, ...customContext }
    },
    onSuccess: async (data, variables, context) => {
      // Invalider les queries concernées
      const keysToInvalidate = Array.isArray(queryKeys)
        ? queryKeys
        : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
      
      await Promise.all(
        keysToInvalidate.map(key =>
          queryClient.invalidateQueries({ queryKey: key, exact: false })
        )
      )
      
      // Callback personnalisé
      if (onSuccess) {
        await onSuccess(data, variables, context)
      }
    },
    onError: async (error, variables, context) => {
      // 🎯 OBSERVABILITÉ : Observer l'échec
      observeFailedAction('mutation', error, {
        retryable: isRetryableError(error),
      })
      
      // Si erreur retryable, utiliser le retry intelligent
      if (isRetryableError(error) && maxRetries > 0) {
        const retryResult = await retry(
          () => mutationFn(variables),
          variables,
          context?.previousData
        )
        
        if (retryResult.success) {
          // Succès après retry : invalider et appeler onSuccess
          const keysToInvalidate = Array.isArray(queryKeys)
            ? queryKeys
            : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
          
          await Promise.all(
            keysToInvalidate.map(key =>
              queryClient.invalidateQueries({ queryKey: key, exact: false })
            )
          )
          
          if (onSuccess) {
            await onSuccess(retryResult.data, variables, context)
          }
          
          return
        }
      }
      
      // Rollback automatique si retry échoué ou erreur non-retryable
      if (context?.previousData) {
        Object.entries(context.previousData).forEach(([key, data]) => {
          try {
            const parsedKey = JSON.parse(key)
            queryClient.setQueryData(parsedKey, data)
          } catch {
            queryClient.setQueryData(key, data)
          }
        })
      }
      
      // Callback personnalisé
      if (onError) {
        onError(error, variables, context)
      } else if (showToast) {
        // Toast par défaut si pas de callback personnalisé
        toast.error(error.response?.data?.error || error.message || 'Une erreur s\'est produite', {
          duration: 3000,
        })
      }
    },
    ...restOptions,
  })

  return {
    ...mutation,
    isRetrying,
  }
}

