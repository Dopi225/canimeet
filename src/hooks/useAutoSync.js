import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

/**
 * Hook pour synchroniser automatiquement les stores (Zustand) avec React Query
 * 
 * Garantit que les stores sont toujours synchronisés avec les données React Query
 * et que les changements dans les stores déclenchent des invalidations appropriées
 */
export function useAutoSync() {
  const queryClient = useQueryClient()
  const { user, updateUser } = useAuthStore()
  const { activePetId, activePet, setActivePet } = useActivePetStore()
  const lastSyncRef = useRef({ user: null, activePet: null })

  // Synchroniser le store auth avec React Query ['user']
  useEffect(() => {
    const userData = queryClient.getQueryData(['user'])
    if (userData?.data && userData.data !== lastSyncRef.current.user) {
      // Mettre à jour le store seulement si les données ont changé
      if (JSON.stringify(userData.data) !== JSON.stringify(user)) {
        updateUser(userData.data)
        lastSyncRef.current.user = userData.data
      }
    }
  }, [queryClient, user, updateUser])

  // Synchroniser le store activePet avec React Query ['pets']
  useEffect(() => {
    const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
    if (petsData?.data && Array.isArray(petsData.data)) {
      const currentActivePet = petsData.data.find(p => p.id === activePetId)
      
      if (currentActivePet && currentActivePet !== lastSyncRef.current.activePet) {
        // Mettre à jour le store seulement si les données ont changé
        if (JSON.stringify(currentActivePet) !== JSON.stringify(activePet)) {
          setActivePet(currentActivePet.id, currentActivePet)
          lastSyncRef.current.activePet = currentActivePet
        }
      }
    }
  }, [queryClient, user?.id, activePetId, activePet, setActivePet])

  // Écouter les changements dans le cache React Query
  useEffect(() => {
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey

        // Synchroniser ['user'] avec le store auth
        if (queryKey[0] === 'user' && event.query.state.data) {
          const userData = event.query.state.data
          if (userData?.data && userData.data !== lastSyncRef.current.user) {
            updateUser(userData.data)
            lastSyncRef.current.user = userData.data
          }
        }

        // Synchroniser ['pets'] avec le store activePet
        if (queryKey[0] === 'pets' && event.query.state.data) {
          const petsData = event.query.state.data
          if (petsData?.data && Array.isArray(petsData.data) && activePetId) {
            const currentActivePet = petsData.data.find(p => p.id === activePetId)
            if (currentActivePet && currentActivePet !== lastSyncRef.current.activePet) {
              setActivePet(currentActivePet.id, currentActivePet)
              lastSyncRef.current.activePet = currentActivePet
            }
          }
        }
      }
    })

    return () => unsubscribe()
  }, [queryClient, activePetId, updateUser, setActivePet])
}

