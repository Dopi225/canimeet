import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import logger from '@/lib/logger'

/**
 * Hook pour initialiser activePetId au chargement de l'application
 * 
 * Ce hook :
 * - Charge les pets depuis le cache React Query
 * - Définit activePetId si aucun n'est défini
 * - Synchronise le store avec les données React Query
 * 
 * À utiliser dans Layout pour que toutes les pages en bénéficient
 */
export function useInitializeActivePet() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { activePetId, setActivePet, clearActivePet } = useActivePetStore()

  useEffect(() => {
    // Ne rien faire si pas d'utilisateur
    if (!user?.id) return

    // Récupérer les pets depuis le cache React Query
    const petsData = queryClient.getQueryData(['pets', { user_id: user.id }])
    
    // Si on a des données et qu'aucun activePetId n'est défini
    if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
      // Si activePetId n'est pas défini, le définir
      if (!activePetId) {
        // Chercher un pet avec is_matching_active = true
        const activePet = petsData.data.find(pet => pet.is_matching_active === true)
        
        if (activePet) {
          logger.debug('[useInitializeActivePet] Définition du chien actif depuis le cache:', activePet.id)
          setActivePet(activePet.id, activePet)
        } else {
          // Sinon, prendre le premier pet
          const firstPet = petsData.data[0]
          logger.debug('[useInitializeActivePet] Définition du premier chien comme actif:', firstPet.id)
          setActivePet(firstPet.id, firstPet)
        }
      } else {
        // Vérifier que le activePetId existe toujours dans les données
        const petExists = petsData.data.find(p => p.id === activePetId)
        if (!petExists) {
          // Si le pet n'existe plus, le réinitialiser
          logger.debug('[useInitializeActivePet] Le chien actif n\'existe plus, réinitialisation')
          clearActivePet()
          
          // Définir un nouveau chien actif
          const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
          if (activePet) {
            setActivePet(activePet.id, activePet)
          }
        }
      }
    }
  }, [user?.id, activePetId, setActivePet, clearActivePet, queryClient])

  // Écouter les mises à jour du cache React Query pour synchroniser
  useEffect(() => {
    if (!user?.id) return

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      // Si la query pets est mise à jour
      if (event?.query?.queryKey?.[0] === 'pets' && 
          event?.query?.queryKey?.[1]?.user_id === user.id &&
          event.type === 'updated') {
        const petsData = event.query.state.data
        
        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          // Si activePetId n'est pas défini, le définir
          if (!activePetId) {
            const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
            if (activePet) {
              logger.debug('[useInitializeActivePet] Synchronisation du chien actif depuis React Query:', activePet.id)
              setActivePet(activePet.id, activePet)
            }
          } else {
            // Vérifier que le activePetId existe toujours
            const petExists = petsData.data.find(p => p.id === activePetId)
            if (!petExists) {
              const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
              if (activePet) {
                logger.debug('[useInitializeActivePet] Réinitialisation du chien actif:', activePet.id)
                setActivePet(activePet.id, activePet)
              }
            }
          }
        }
      }
    })

    return unsubscribe
  }, [user?.id, activePetId, setActivePet, queryClient])
}

