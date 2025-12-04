import { useQueryClient } from '@tanstack/react-query'
import { useRef, useCallback } from 'react'

/**
 * Hook pour gérer l'invalidation intelligente avec throttle
 * 
 * Règles :
 * - Throttle : max 1 invalidation globale toutes les 2 secondes
 * - Jamais pendant un upload
 * - Jamais pendant une mutation en cours
 * - Jamais si un loader global est actif
 */
export function useSmartInvalidation() {
  const queryClient = useQueryClient()
  const lastInvalidationRef = useRef(0)
  const isUploadingRef = useRef(false)
  const activeMutationsRef = useRef(new Set())
  const globalLoaderRef = useRef(false)
  
  const THROTTLE_DELAY = 2000 // 2 secondes
  
  // Marquer qu'un upload est en cours
  const setUploading = useCallback((uploading) => {
    isUploadingRef.current = uploading
  }, [])
  
  // Marquer qu'une mutation est en cours
  const addMutation = useCallback((mutationId) => {
    activeMutationsRef.current.add(mutationId)
  }, [])
  
  const removeMutation = useCallback((mutationId) => {
    activeMutationsRef.current.delete(mutationId)
  }, [])
  
  // Marquer qu'un loader global est actif
  const setGlobalLoader = useCallback((active) => {
    globalLoaderRef.current = active
  }, [])
  
  // Vérifier si on peut invalider
  const canInvalidate = useCallback(() => {
    const now = Date.now()
    const timeSinceLastInvalidation = now - lastInvalidationRef.current
    
    // Vérifier les conditions
    if (isUploadingRef.current) return false
    if (activeMutationsRef.current.size > 0) return false
    if (globalLoaderRef.current) return false
    if (timeSinceLastInvalidation < THROTTLE_DELAY) return false
    
    return true
  }, [])
  
  // Invalider intelligemment
  const invalidateQueries = useCallback((options) => {
    if (!canInvalidate()) {
      // Si on ne peut pas invalider maintenant, programmer pour plus tard
      const delay = THROTTLE_DELAY - (Date.now() - lastInvalidationRef.current)
      if (delay > 0) {
        setTimeout(() => {
          if (canInvalidate()) {
            queryClient.invalidateQueries(options)
            lastInvalidationRef.current = Date.now()
          }
        }, delay)
      }
      return
    }
    
    // Invalider immédiatement
    queryClient.invalidateQueries(options)
    lastInvalidationRef.current = Date.now()
  }, [queryClient, canInvalidate])
  
  // Invalider avec refetchType: "active" (selon les règles)
  const invalidateActive = useCallback((queryKey) => {
    invalidateQueries({ queryKey, refetchType: 'active' })
  }, [invalidateQueries])
  
  return {
    invalidateQueries,
    invalidateActive,
    setUploading,
    addMutation,
    removeMutation,
    setGlobalLoader,
    canInvalidate,
  }
}

