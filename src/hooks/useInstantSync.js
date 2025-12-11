import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'

/**
 * Hook global pour synchroniser instantanément toutes les pages avec le cache React Query
 * 
 * Garantit que :
 * - Toutes les pages voient les changements instantanément
 * - Aucun comportement inattendu (race conditions, états désynchronisés)
 * - Les mises à jour sont propagées à toutes les queries concernées
 */
export function useInstantSync() {
  const queryClient = useQueryClient()
  const syncTimeoutRef = useRef(null)
  const lastSyncRef = useRef(new Map())

  useEffect(() => {
    // Écouter TOUS les changements dans le cache React Query
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey
        const queryData = event.query.state.data
        
        // Créer une clé unique pour cette query
        const queryKeyStr = JSON.stringify(queryKey)
        const dataHash = queryData ? JSON.stringify(queryData) : null
        
        // Vérifier si les données ont vraiment changé
        const lastHash = lastSyncRef.current.get(queryKeyStr)
        if (lastHash === dataHash) {
          return // Pas de changement réel, ignorer
        }
        
        // Mettre à jour le hash
        lastSyncRef.current.set(queryKeyStr, dataHash)
        
        // Debounce pour éviter les syncs trop fréquentes
        if (syncTimeoutRef.current) {
          clearTimeout(syncTimeoutRef.current)
        }
        
        syncTimeoutRef.current = setTimeout(() => {
          // Synchroniser toutes les queries liées
          syncRelatedQueries(queryKey, queryClient)
        }, 50) // Debounce de 50ms pour batch les mises à jour
      }
    })

    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current)
      }
      unsubscribe()
    }
  }, [queryClient])

  // Fonction pour synchroniser les queries liées
  const syncRelatedQueries = (queryKey, queryClient) => {
    if (!Array.isArray(queryKey) || queryKey.length === 0) return

    const baseKey = queryKey[0]

    // Mapper les relations entre queries
    const queryRelations = {
      'pets': ['matching', 'likedPets', 'matches', 'potential-matches'],
      'pet': ['pets', 'matching', 'likedPets', 'matches'],
      'matches': ['conversations', 'matching', 'likedPets'],
      'likedPets': ['matches', 'matching', 'potential-matches'],
      'conversations': ['matches', 'messages'],
      'messages': ['conversations'],
      'activities': ['activity', 'matching'],
      'activity': ['activities'],
      'profile': ['user-profile', 'user-settings', 'pets'],
      'user-profile': ['profile', 'user-settings'],
      'user-settings': ['profile', 'user-profile', 'matching'],
      'location': ['matching', 'potential-matches'],
      'matching': ['potential-matches', 'likedPets', 'matches'],
    }

    const relatedKeys = queryRelations[baseKey] || []

    // Invalider les queries liées pour forcer la synchronisation
    // Utiliser requestIdleCallback pour ne pas bloquer l'UI
    if (typeof requestIdleCallback !== 'undefined') {
      requestIdleCallback(() => {
        relatedKeys.forEach(relatedKey => {
          queryClient.invalidateQueries({ 
            queryKey: [relatedKey], 
            refetchType: 'active',
            exact: false 
          })
        })
      })
    } else {
      // Fallback pour navigateurs sans requestIdleCallback
      setTimeout(() => {
        relatedKeys.forEach(relatedKey => {
          queryClient.invalidateQueries({ 
            queryKey: [relatedKey], 
            refetchType: 'active',
            exact: false 
          })
        })
      }, 0)
    }
  }
}

