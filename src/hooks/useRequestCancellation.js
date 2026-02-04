import { useRef, useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { AbortController } from 'abort-controller'

/**
 * Hook pour gérer la cancellation des requêtes et éviter les race conditions
 * AUDIT 2025 : Prévention des race conditions avec cancellation
 */
export function useRequestCancellation() {
  const queryClient = useQueryClient()
  const abortControllersRef = useRef(new Map())

  /**
   * Crée un AbortController pour une requête spécifique
   */
  const createAbortController = (requestId) => {
    // Annuler la requête précédente si elle existe
    const existingController = abortControllersRef.current.get(requestId)
    if (existingController) {
      existingController.abort()
    }

    // Créer un nouveau controller
    const controller = new AbortController()
    abortControllersRef.current.set(requestId, controller)
    return controller
  }

  /**
   * Annule une requête spécifique
   */
  const cancelRequest = (requestId) => {
    const controller = abortControllersRef.current.get(requestId)
    if (controller) {
      controller.abort()
      abortControllersRef.current.delete(requestId)
    }
  }

  /**
   * Annule toutes les requêtes actives
   */
  const cancelAllRequests = () => {
    abortControllersRef.current.forEach((controller) => {
      controller.abort()
    })
    abortControllersRef.current.clear()
  }

  /**
   * Annule toutes les queries React Query pour une clé donnée
   */
  const cancelQueries = (queryKey) => {
    queryClient.cancelQueries({ queryKey })
  }

  // Nettoyage au démontage
  useEffect(() => {
    return () => {
      cancelAllRequests()
    }
  }, [])

  return {
    createAbortController,
    cancelRequest,
    cancelAllRequests,
    cancelQueries
  }
}

/**
 * Hook pour utiliser la cancellation dans les mutations optimistes
 * Prévent les race conditions en annulant les requêtes obsolètes
 */
export function useOptimisticMutation(options = {}) {
  const { createAbortController, cancelQueries: _cancelQueries } = useRequestCancellation()
  const { queryClient } = useQueryClient()
  const mutationIdRef = useRef(0)

  const createOptimisticMutation = (mutationFn, queryKey) => {
    return async (variables) => {
      // Annuler les requêtes précédentes pour cette query
      await queryClient.cancelQueries({ queryKey })

      // Créer un ID unique pour cette mutation
      const mutationId = ++mutationIdRef.current
      const controller = createAbortController(`mutation-${mutationId}`)

      // Snapshot des données précédentes
      const previousData = queryClient.getQueryData(queryKey)

      // Mise à jour optimiste
      queryClient.setQueryData(queryKey, (old) => {
        // La fonction de mise à jour optimiste doit être fournie
        if (options.optimisticUpdate) {
          return options.optimisticUpdate(old, variables)
        }
        return old
      })

      try {
        // Exécuter la mutation avec signal d'annulation
        const result = await mutationFn(variables, {
          signal: controller.signal
        })

        // Remplacer par les vraies données
        queryClient.setQueryData(queryKey, result)

        return { result, previousData }
      } catch (error) {
        // Si annulé, ne pas faire de rollback (requête suivante en cours)
        if (error.name === 'AbortError') {
          throw error
        }

        // Rollback en cas d'erreur
        if (previousData) {
          queryClient.setQueryData(queryKey, previousData)
        }

        throw error
      }
    }
  }

  return {
    createOptimisticMutation
  }
}

