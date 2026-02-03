import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

export function useSyncAuthStore() {
  const queryClient = useQueryClient()
  const { user, updateUser } = useAuthStore()
  const isSyncingRef = useRef(false)

  useEffect(() => {
    const profileData = queryClient.getQueryData(['profile'])

    if (
      profileData?.data &&
      profileData.data.id !== user?.id &&
      !isSyncingRef.current
    ) {
      isSyncingRef.current = true
      updateUser(profileData.data)
      isSyncingRef.current = false
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (
        event?.type !== 'updated' ||
        event?.query?.queryKey?.[0] !== 'profile' ||
        !event.query.state.dataUpdatedAt ||
        isSyncingRef.current
      ) {
        return
      }

      const data = event.query.state.data
      if (data?.data && data.data.id !== user?.id) {
        isSyncingRef.current = true
        updateUser(data.data)
        isSyncingRef.current = false
      }
    })

    return unsubscribe
  }, [queryClient, user?.id, updateUser])
}

export function useSyncActivePetStore() {
  const queryClient = useQueryClient()
  const { activePetId, updateActivePet } = useActivePetStore()
  const isSyncingRef = useRef(false)

  useEffect(() => {
    if (!activePetId) return

    const petData = queryClient.getQueryData(['pet', activePetId])

    if (petData?.data && !isSyncingRef.current) {
      isSyncingRef.current = true
      updateActivePet(petData.data)
      isSyncingRef.current = false
    }

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (
        event?.type !== 'updated' ||
        event?.query?.queryKey?.[0] !== 'pet' ||
        event?.query?.queryKey?.[1] !== activePetId ||
        !event.query.state.dataUpdatedAt ||
        isSyncingRef.current
      ) {
        return
      }

      const data = event.query.state.data
      if (data?.data) {
        isSyncingRef.current = true
        updateActivePet(data.data)
        isSyncingRef.current = false
      }
    })

    return unsubscribe
  }, [queryClient, activePetId, updateActivePet])
}

export function useSyncStores() {
  useSyncAuthStore()
  useSyncActivePetStore()
}
