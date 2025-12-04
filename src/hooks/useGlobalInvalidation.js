import { useQueryClient } from '@tanstack/react-query'
import { useRef, useCallback } from 'react'

/**
 * Hook global d'invalidation avec throttle de 500ms
 * 
 * Règles :
 * - Throttle : max 1 invalidation toutes les 500ms
 * - Batch les invalidations multiples dans cette fenêtre
 * - Ne bloque jamais l'UI
 * - Refetch en arrière-plan uniquement
 */
let globalInvalidationQueue = new Set()
let globalThrottleTimeout = null
let lastInvalidationTime = 0
const THROTTLE_DELAY = 500 // 500ms comme demandé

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

    // Si on peut invalider immédiatement (plus de 500ms depuis la dernière)
    if (timeSinceLastInvalidation >= THROTTLE_DELAY && !globalThrottleTimeout) {
      processInvalidationQueue(queryClient)
    } else {
      // Sinon, programmer l'invalidation
      if (!globalThrottleTimeout) {
        const delay = Math.max(0, THROTTLE_DELAY - timeSinceLastInvalidation)
        globalThrottleTimeout = setTimeout(() => {
          processInvalidationQueue(queryClient)
        }, delay)
      }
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

