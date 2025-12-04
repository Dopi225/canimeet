/**
 * Hook pour synchroniser les stores Zustand avec React Query
 * Garantit que les états sont toujours cohérents
 */

import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

/**
 * Synchronise authStore avec React Query cache
 */
export function useSyncAuthStore() {
  const queryClient = useQueryClient()
  const { user, updateUser } = useAuthStore()

  useEffect(() => {
    // Synchroniser le user depuis React Query si disponible
    const profileData = queryClient.getQueryData(['profile'])
    if (profileData?.data && profileData.data.id !== user?.id) {
      updateUser(profileData.data)
    }

    // Écouter les mises à jour du profil dans React Query
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.query?.queryKey?.[0] === 'profile' && event.type === 'updated') {
        const profileData = event.query.state.data
        if (profileData?.data) {
          updateUser(profileData.data)
        }
      }
    })

    return unsubscribe
  }, [queryClient, user, updateUser])
}

/**
 * Synchronise activePetStore avec React Query cache
 */
export function useSyncActivePetStore() {
  const queryClient = useQueryClient()
  const { activePetId, setActivePet, updateActivePet } = useActivePetStore()

  useEffect(() => {
    if (!activePetId) return

    // Synchroniser le pet actif depuis React Query
    const petData = queryClient.getQueryData(['pet', activePetId])
    if (petData?.data) {
      updateActivePet(petData.data)
    }

    // Écouter les mises à jour du pet actif dans React Query
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.query?.queryKey?.[0] === 'pet' && 
          event?.query?.queryKey?.[1] === activePetId && 
          event.type === 'updated') {
        const petData = event.query.state.data
        if (petData?.data) {
          updateActivePet(petData.data)
        }
      }
    })

    return unsubscribe
  }, [queryClient, activePetId, setActivePet, updateActivePet])
}

/**
 * Hook combiné pour synchroniser tous les stores
 */
export function useSyncStores() {
  useSyncAuthStore()
  useSyncActivePetStore()
}

