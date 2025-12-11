import { useEffect, useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'

/**
 * Hook pour synchroniser une page spécifique avec le cache React Query
 * 
 * Garantit que la page se met à jour instantanément quand les données changent
 * dans le cache, même si la query n'est pas active
 * 
 * @param {Array|string} queryKeys - Les queryKeys à écouter
 */
export function usePageSync(queryKeys = []) {
  const queryClient = useQueryClient()
  const [forceUpdate, setForceUpdate] = useState(0)
  
  // Normaliser queryKeys en tableau
  const normalizedKeys = Array.isArray(queryKeys) 
    ? queryKeys 
    : (typeof queryKeys === 'string' ? [queryKeys] : [])
  
  useEffect(() => {
    if (normalizedKeys.length === 0) return
    
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey
        const baseKey = Array.isArray(queryKey) ? queryKey[0] : queryKey
        
        // Vérifier si cette query nous concerne
        const shouldUpdate = normalizedKeys.some(key => {
          if (typeof key === 'string') {
            return baseKey === key
          }
          if (Array.isArray(key)) {
            return key[0] === baseKey
          }
          return false
        })
        
        if (shouldUpdate) {
          // Forcer le re-render pour que la page se mette à jour
          setForceUpdate(prev => prev + 1)
        }
      }
    })
    
    return () => unsubscribe()
  }, [queryClient, normalizedKeys.join(',')])
  
  return forceUpdate
}

