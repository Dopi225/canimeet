/**
 * 🎯 HOOK D'OBSERVABILITÉ - Track automatiquement les actions utilisateur
 * 
 * Usage :
 * const { execute, isPending } = useObservableAction({
 *   actionType: 'like_pet',
 *   actionFn: async () => await likeApi.create({ pet_id: 123 }),
 *   onSuccess: () => toast.success('Liked!'),
 * })
 * 
 * execute() // Track automatiquement le début, la fin, la latence, les erreurs
 */

import { useCallback, useRef } from 'react'
import { 
  startActionTracking, 
  endActionTracking,
  observeMutation,
} from '@/lib/observability'  

export function useObservableAction(options = {}) {
  const {
    actionType,
    actionFn,
    onSuccess,
    onError,
    metadata = {},
    trackMutation = false,
    resource = null,
  } = options
  
  const actionIdRef = useRef(null)
  const isPendingRef = useRef(false)
  
  const execute = useCallback(async (...args) => {
    if (isPendingRef.current) {
      return // Éviter les doubles exécutions
    }
    
    // Générer un ID unique pour cette action
    const actionId = `${actionType}_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    actionIdRef.current = actionId
    isPendingRef.current = true
    
    // Track le début
    startActionTracking(actionId, actionType, {
      ...metadata,
      args: args.length > 0 ? '[args]' : null, // Ne pas logger les args sensibles
    })
    
    try {
      // Exécuter l'action
      const result = await actionFn(...args)
      
      // Track le succès
      endActionTracking(actionId, true)
      
      // Track la mutation si demandé
      if (trackMutation && resource) {
        observeMutation(resource, actionType, {
          success: true,
          ...metadata,
        })
      }
      
      // Callback succès
      if (onSuccess) {
        await onSuccess(result, ...args)
      }
      
      return result
    } catch (error) {
      // Track l'erreur
      endActionTracking(actionId, false, error)
      
      // Track la mutation échouée
      if (trackMutation && resource) {
        observeMutation(resource, actionType, {
          success: false,
          error: error?.message || String(error),
          ...metadata,
        })
      }
      
      // Callback erreur
      if (onError) {
        onError(error, ...args)
      } else {
        throw error
      }
    } finally {
      isPendingRef.current = false
      actionIdRef.current = null
    }
  }, [actionType, actionFn, onSuccess, onError, metadata, trackMutation, resource])
  
  return {
    execute,
    isPending: isPendingRef.current,
  }
}

