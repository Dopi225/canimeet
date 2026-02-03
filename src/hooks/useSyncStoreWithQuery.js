import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'
import logger from '@/lib/logger'

export function useSyncStoreWithQuery() {
  const queryClient = useQueryClient()
  const isSyncingRef = useRef(false)

  const {
    setActivePet,
    clearActivePet,
    updateActivePet,
  } = useActivePetStore()

  const {
    setParticipation,
    removeParticipation,
  } = useActivityParticipationStore()

  useEffect(() => {
    let updateTimeout = null
    let lastPetsDataHash = null

    const normalize = (v) =>
      v === null || v === undefined ? '' : String(v).trim()

    const createPetsHash = (pets) =>
      [...pets]
        .sort((a, b) => a.id - b.id)
        .map(
          (p) =>
            `${normalize(p.id)}:${normalize(
              p.is_matching_active
            )}:${normalize(p.name)}:${normalize(p.profile_picture_url)}`
        )
        .join('|')

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (
        event?.type !== 'updated' ||
        !event?.query?.state?.dataUpdatedAt ||
        isSyncingRef.current
      ) {
        return
      }

      const queryKey = event.query.queryKey

      // ---- PETS SYNC ----
      if (queryKey[0] === 'pets') {
        const petsData = event.query.state.data
        if (!Array.isArray(petsData?.data)) return

        const hash = createPetsHash(petsData.data)
        if (hash === lastPetsDataHash) return
        lastPetsDataHash = hash

        if (updateTimeout) clearTimeout(updateTimeout)

        updateTimeout = setTimeout(() => {
          isSyncingRef.current = true

          try {
            const currentState = useActivePetStore.getState()
            const activePet = petsData.data.find(
              (p) => p.is_matching_active === true
            )

            if (activePet) {
              if (currentState.activePetId !== activePet.id) {
                setActivePet(activePet.id, activePet)
              } else {
                updateActivePet(activePet)
              }
            } else if (currentState.activePetId) {
              clearActivePet()
            }
          } catch (e) {
            logger.error('[useSyncStoreWithQuery]', e)
          } finally {
            isSyncingRef.current = false
          }
        }, 150)
      }

      // ---- ACTIVITIES SYNC ----
      if (queryKey[0] === 'activities' || queryKey[0] === 'activity') {
        const data = event.query.state.data?.data
        if (!data) return

        isSyncingRef.current = true

        try {
          const activities = Array.isArray(data) ? data : [data]

          activities.forEach((activity) => {
            const accepted = activity.participants?.find(
              (p) => p.status === 'accepted'
            )

            if (accepted) {
              setParticipation(activity.id, accepted.pet_id, 'accepted')
            } else {
              removeParticipation(activity.id)
            }
          })
        } finally {
          isSyncingRef.current = false
        }
      }
    })

    return () => {
      if (updateTimeout) clearTimeout(updateTimeout)
      unsubscribe()
    }
  }, [
    queryClient,
    setActivePet,
    clearActivePet,
    updateActivePet,
    setParticipation,
    removeParticipation,
  ])
}
