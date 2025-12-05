import { useQueryClient } from '@tanstack/react-query'
import { useRef, useCallback } from 'react'

/**
 * Hook global d'invalidation INSTANTANÉE
 * 
 * Règles :
 * - Invalidation immédiate (pas de throttle pour l'instantanéité)
 * - Batch les invalidations multiples dans une même frame
 * - Force le refetch immédiat avec refetchType: 'active'
 * - Ne bloque jamais l'UI
 */
let globalInvalidationQueue = new Set()
let globalThrottleTimeout = null
let lastInvalidationTime = 0
const THROTTLE_DELAY = 0 // 0ms = invalidation immédiate pour instantanéité

/**
 * Fonction globale pour gérer l'invalidation throttlée avec refetch immédiat
 * Utilisée par tous les composants de l'application
 */
function processInvalidationQueue(queryClient) {
  if (globalInvalidationQueue.size === 0) {
    globalThrottleTimeout = null
    return
  }

  // Créer un objet d'options combiné pour toutes les invalidations
  const allQueryKeys = Array.from(globalInvalidationQueue)
  globalInvalidationQueue.clear()

  // Invalider ET refetch immédiatement toutes les queries en une seule fois
  allQueryKeys.forEach(queryKey => {
    if (Array.isArray(queryKey)) {
      // Invalider
      queryClient.invalidateQueries({ 
        queryKey, 
        refetchType: 'active' 
      })
      // Refetch immédiat pour toutes les variantes de cette query
      queryClient.refetchQueries({ 
        queryKey, 
        exact: false,
        type: 'active'
      })
    } else if (typeof queryKey === 'object' && queryKey.queryKey) {
      queryClient.invalidateQueries(queryKey)
      queryClient.refetchQueries({ 
        ...queryKey,
        exact: false,
        type: 'active'
      })
    } else {
      // Invalider
      queryClient.invalidateQueries({ 
        queryKey, 
        refetchType: 'active' 
      })
      // Refetch immédiat pour toutes les variantes de cette query
      queryClient.refetchQueries({ 
        queryKey, 
        exact: false,
        type: 'active'
      })
    }
  })

  lastInvalidationTime = Date.now()
  globalThrottleTimeout = null
}

/**
 * Hook pour utiliser l'invalidation globale throttlée
 */
export function useGlobalInvalidation() {
  const queryClient = useQueryClient()

  const invalidate = useCallback((queryKey, options = {}) => {
    const now = Date.now()
    const timeSinceLastInvalidation = now - lastInvalidationTime

    // Ajouter à la queue
    if (Array.isArray(queryKey)) {
      globalInvalidationQueue.add(JSON.stringify(queryKey))
    } else if (typeof queryKey === 'object' && queryKey.queryKey) {
      globalInvalidationQueue.add(JSON.stringify(queryKey))
    } else {
      globalInvalidationQueue.add(queryKey)
    }

    // Invalidation immédiate (THROTTLE_DELAY = 0)
    // Utiliser requestAnimationFrame pour batch les invalidations dans la même frame
    if (!globalThrottleTimeout) {
      globalThrottleTimeout = requestAnimationFrame(() => {
        processInvalidationQueue(queryClient)
      })
    }
  }, [queryClient])

  // Invalider plusieurs queries à la fois
  const invalidateMultiple = useCallback((queryKeys, options = {}) => {
    queryKeys.forEach(queryKey => {
      invalidate(queryKey, options)
    })
  }, [invalidate])

  // Invalider avec refetchType: "active" (par défaut)
  const invalidateActive = useCallback((queryKey) => {
    invalidate(queryKey, { refetchType: 'active' })
  }, [invalidate])

  return {
    invalidate,
    invalidateMultiple,
    invalidateActive,
  }
}

