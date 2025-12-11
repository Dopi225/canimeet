import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
import { useGlobalInvalidation } from './useGlobalInvalidation'

/**
 * Hook réutilisable pour créer des mutations avec optimistic updates automatiques
 * 
 * Garantit que toutes les mutations mettent à jour l'UI instantanément
 * et synchronisent toutes les queries concernées
 * 
 * @param {Object} options
 * @param {Function} options.mutationFn Fonction de mutation API
 * @param {Array|Function} options.queryKeys Queries à invalider/mettre à jour
 * @param {Function} options.optimisticUpdate Fonction pour mettre à jour le cache de manière optimiste
 * @param {Function} options.onSuccess Callback de succès
 * @param {Function} options.onError Callback d'erreur
 * @param {boolean} options.invalidateOnSuccess Si true, invalide les queries après succès
 * @param {boolean} options.refetchOnSuccess Si true, refetch les queries après succès
 */
export function useOptimisticMutation(options = {}) {
  const {
    mutationFn,
    queryKeys = [],
    optimisticUpdate,
    onSuccess,
    onError,
    invalidateOnSuccess = true,
    refetchOnSuccess = false,
  } = options

  const queryClient = useQueryClient()
  const { invalidateActive } = useGlobalInvalidation()

  const mutation = useMutation({
    mutationFn,
    onMutate: async (variables) => {
      // Annuler toutes les queries concernées pour éviter les conflits
      const keysToCancel = Array.isArray(queryKeys) 
        ? queryKeys 
        : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
      
      await Promise.all(
        keysToCancel.map(key => 
          queryClient.cancelQueries({ queryKey: key, exact: false })
        )
      )

      // Snapshot des données précédentes pour rollback
      const previousData = {}
      keysToCancel.forEach(key => {
        previousData[JSON.stringify(key)] = queryClient.getQueryData(key)
      })

      // Mise à jour optimiste si fournie
      if (optimisticUpdate) {
        const updates = optimisticUpdate(variables, queryClient)
        
        // Appliquer toutes les mises à jour optimistes
        if (Array.isArray(updates)) {
          updates.forEach(({ queryKey, updater }) => {
            if (queryKey && updater) {
              queryClient.setQueryData(queryKey, updater)
            }
          })
        } else if (updates && typeof updates === 'object') {
          // Format { queryKey: updater }
          Object.entries(updates).forEach(([key, updater]) => {
            try {
              const parsedKey = JSON.parse(key)
              queryClient.setQueryData(parsedKey, updater)
            } catch {
              queryClient.setQueryData(key, updater)
            }
          })
        }
      }

      return { previousData, variables }
    },
    onSuccess: async (data, variables, context) => {
      // Invalider les queries concernées pour forcer la mise à jour
      if (invalidateOnSuccess) {
        const keysToInvalidate = Array.isArray(queryKeys)
          ? queryKeys
          : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
        
        keysToInvalidate.forEach(key => {
          invalidateActive(key)
        })
      }

      // Refetch si demandé
      if (refetchOnSuccess) {
        const keysToRefetch = Array.isArray(queryKeys)
          ? queryKeys
          : (typeof queryKeys === 'function' ? queryKeys(variables) : [])
        
        await Promise.all(
          keysToRefetch.map(key => 
            queryClient.refetchQueries({ queryKey: key, exact: false })
          )
        )
      }

      // Callback personnalisé
      if (onSuccess) {
        onSuccess(data, variables, context)
      }
    },
    onError: (error, variables, context) => {
      // Rollback en cas d'erreur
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
      }
    },
  })

  return mutation
}

