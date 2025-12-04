import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'

/**
 * Hook pour synchroniser les stores Zustand avec React Query cache
 * 
 * Ce hook écoute les changements dans React Query et met à jour les stores
 * pour garantir une synchronisation bidirectionnelle parfaite
 */
export function useSyncStoreWithQuery() {
  const queryClient = useQueryClient()
  const { setActivePet, clearActivePet, activePetId, updateActivePet } = useActivePetStore()
  const { setParticipation, removeParticipation } = useActivityParticipationStore()

  useEffect(() => {
    // Écouter les changements dans le cache React Query
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey

        // Synchroniser le chien actif depuis les queries ['pets']
        if (queryKey[0] === 'pets') {
          const petsData = queryClient.getQueryData(queryKey)
          if (petsData?.data && Array.isArray(petsData.data)) {
            const activePet = petsData.data.find(pet => pet.is_matching_active === true)
            const currentActivePetId = useActivePetStore.getState().activePetId
            
            if (activePet) {
              // Si le chien actif a changé, mettre à jour le store
              if (currentActivePetId !== activePet.id) {
                setActivePet(activePet.id, activePet)
              } else {
                // Sinon, juste mettre à jour les données
                updateActivePet(activePet)
              }
            } else if (currentActivePetId) {
              // Si aucun chien n'est actif mais qu'on en avait un dans le store, le réinitialiser
              const petStillExists = petsData.data.find(p => p.id === currentActivePetId)
              if (!petStillExists || !petStillExists.is_matching_active) {
                clearActivePet()
              }
            }
          }
        }

        // Synchroniser les participations depuis les queries ['activities'] et ['activity']
        if (queryKey[0] === 'activities' || queryKey[0] === 'activity') {
          const activityData = queryClient.getQueryData(queryKey)
          const storeState = useActivityParticipationStore.getState()
          
          if (queryKey[0] === 'activities' && activityData?.data && Array.isArray(activityData.data)) {
            // Parcourir toutes les activités pour synchroniser les participations
            activityData.data.forEach(activity => {
              if (activity.participants && Array.isArray(activity.participants)) {
                const userParticipation = activity.participants.find(
                  p => p.status === 'accepted'
                )
                
                if (userParticipation) {
                  setParticipation(activity.id, userParticipation.pet_id, 'accepted')
                } else {
                  // Vérifier si on avait une participation dans le store mais plus dans les données
                  const storeParticipation = storeState.getParticipation(activity.id)
                  if (storeParticipation) {
                    removeParticipation(activity.id)
                  }
                }
              }
            })
          } else if (queryKey[0] === 'activity' && activityData?.data) {
            const activity = activityData.data
            if (activity.participants && Array.isArray(activity.participants)) {
              const userParticipation = activity.participants.find(
                p => p.status === 'accepted'
              )
              
              if (userParticipation) {
                setParticipation(activity.id, userParticipation.pet_id, 'accepted')
              } else {
                // Vérifier si on avait une participation dans le store mais plus dans les données
                const storeParticipation = storeState.getParticipation(activity.id)
                if (storeParticipation) {
                  removeParticipation(activity.id)
                }
              }
            }
          }
        }
      }
    })

    return () => unsubscribe()
  }, [queryClient, setActivePet, clearActivePet, updateActivePet, setParticipation, removeParticipation])
}

