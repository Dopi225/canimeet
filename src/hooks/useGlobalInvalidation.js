import { useQueryClient } from '@tanstack/react-query'
import { useRef, useCallback } from 'react'

/**
 * Hook global d'invalidation OPTIMISÉE - AUDIT 2025
 * 
 * Règles :
 * - Invalidation immédiate avec déduplication (évite invalidations redondantes)
 * - Batch les invalidations multiples dans une même frame
 * - Force le refetch immédiat avec refetchType: 'active'
 * - Ne bloque jamais l'UI
 * - Déduplication intelligente pour éviter les invalidations multiples de la même query
 */ 
let globalInvalidationQueue = new Set()
let globalThrottleTimeout = null
let lastInvalidationTime = 0
const THROTTLE_DELAY = 0 // 0ms = invalidation immédiate pour instantanéité
const DEDUP_WINDOW = 100 // 100ms de fenêtre pour déduplication
let recentInvalidations = new Map() // Map<queryKey, timestamp> pour déduplication

/**
 * Fonction globale pour gérer l'invalidation throttlée avec refetch immédiat
 * AUDIT 2025 : Optimisée avec déduplication pour éviter invalidations redondantes
 * Utilisée par tous les composants de l'application
 */
function processInvalidationQueue(queryClient) {
  if (globalInvalidationQueue.size === 0) {
    globalThrottleTimeout = null
    return
  }

  const now = Date.now()
  
  // Nettoyer les invalidations anciennes (plus de DEDUP_WINDOW)
  for (const [key, timestamp] of recentInvalidations.entries()) {
    if (now - timestamp > DEDUP_WINDOW) {
      recentInvalidations.delete(key)
    }
  }

  // Créer un objet d'options combiné pour toutes les invalidations
  const allQueryKeys = Array.from(globalInvalidationQueue)
  globalInvalidationQueue.clear()

  // Dédupliquer les invalidations (éviter d'invalider la même query plusieurs fois)
  const uniqueQueryKeys = new Set()
  allQueryKeys.forEach(queryKeyStr => {
    // Vérifier si cette query a été invalidée récemment
    const lastInvalidation = recentInvalidations.get(queryKeyStr)
    if (lastInvalidation && (now - lastInvalidation) < DEDUP_WINDOW) {
      // Déjà invalidée récemment, skip
      return
    }
    
    uniqueQueryKeys.add(queryKeyStr)
    recentInvalidations.set(queryKeyStr, now)
  })

  // Invalider ET refetch immédiatement toutes les queries uniques en une seule fois
  uniqueQueryKeys.forEach(queryKeyStr => {
    let queryKey
    try {
      queryKey = JSON.parse(queryKeyStr)
    } catch {
      queryKey = queryKeyStr
    }
    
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

  lastInvalidationTime = now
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

