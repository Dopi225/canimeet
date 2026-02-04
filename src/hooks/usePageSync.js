import { useEffect, useState, useMemo } from 'react'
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

  const normalizedKeys = useMemo(
    () => (Array.isArray(queryKeys) ? queryKeys : (typeof queryKeys === 'string' ? [queryKeys] : [])),
    [queryKeys]
  )
  const keysSignature = normalizedKeys.join(',')

  useEffect(() => {
    if (normalizedKeys.length === 0) return

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey
        const baseKey = Array.isArray(queryKey) ? queryKey[0] : queryKey

        const shouldUpdate = normalizedKeys.some(key => {
          if (typeof key === 'string') return baseKey === key
          if (Array.isArray(key)) return key[0] === baseKey
          return false
        })

        if (shouldUpdate) {
          setForceUpdate(prev => prev + 1)
        }
      }
    })

    return () => unsubscribe()
  }, [queryClient, keysSignature, normalizedKeys])
  
  return forceUpdate
}

