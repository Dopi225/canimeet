import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useGlobalInvalidation } from '@/hooks/useGlobalInvalidation'
import toast from 'react-hot-toast'

/**
 * Hook pour gérer le chien actif avec optimistic update instantané
 * 
 * Fonctionnalités :
 * - Mise à jour instantanée du store AVANT l'appel backend
 * - Mise à jour optimiste du cache React Query
 * - Persistance automatique dans localStorage
 * - Invalidations ciblées
 */
export function useSetActiveDog() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { setActivePet, clearActivePet, activePetId } = useActivePetStore()
  const { invalidateActive } = useGlobalInvalidation()

  // HOTFIX 2025-12-11: Single source of truth avec désactivation du bouton et rollback
  const mutation = useMutation({
    mutationFn: ({ petId, isActive }) => petApi.patch(petId, { is_matching_active: isActive }),
    onMutate: async ({ petId, isActive }) => {
      // HOTFIX: Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      await queryClient.cancelQueries({ queryKey: ['matching'], exact: false }) 
      
      // HOTFIX: Snapshot des valeurs précédentes pour rollback en cas d'erreur
      const previousPets = queryClient.getQueryData(['pets', { user_id: user?.id }])
      const previousActivePetId = useActivePetStore.getState().activePetId
      const previousActivePetData = useActivePetStore.getState().activePet
      
      // 🔥 BUG 2 FIX : MISE À JOUR INSTANTANÉE DU STORE AVANT TOUT
      // Le store est mis à jour immédiatement, l'UI se met à jour instantanément
      // Cette mise à jour se fait AVANT l'appel API, donc l'UI est instantanée
      if (isActive) {
        // Récupérer les données du pet depuis le cache (priorité au cache pets)
        let activePet = null
        const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
        if (petsData?.data) {
          activePet = petsData.data.find(p => p.id === petId)
        }
        
        // Si pas trouvé, essayer une query individuelle
        if (!activePet) {
          const petData = queryClient.getQueryData(['pet', petId])
          if (petData?.data) {
            activePet = petData.data
          }
        }
        
        // 🔥 BUG 2 FIX : Mettre à jour le store IMMÉDIATEMENT avec les données disponibles
        // Si on a des données, les utiliser (setActivePet normalisera les données)
        if (activePet) {
          setActivePet(petId, activePet)
        } else {
          // Si le pet n'est pas dans le cache, créer un objet minimal
          // Le store sera mis à jour avec les vraies données après le refetch
          // setActivePet normalisera automatiquement les données
          setActivePet(petId, { 
            id: petId, 
            is_matching_active: true,
          })
        }
      } else {
        // 🔥 BUG 2 FIX : Désactivation instantanée du store
        clearActivePet()
      }
      
      // 🔥 MISE À JOUR OPTIMISTE INSTANTANÉE du cache React Query
      // Si on active un chien, désactiver TOUS les autres immédiatement
      // Cette mise à jour se fait AVANT l'appel API, donc l'UI est instantanée
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          const updatedPets = oldData.data.map(pet => {
            if (pet.id === petId) {
              // Activer/désactiver le pet sélectionné INSTANTANÉMENT
              return { ...pet, is_matching_active: isActive }
            } else if (isActive && pet.user_id === user?.id) {
              // Si on active un pet, désactiver tous les autres de l'utilisateur INSTANTANÉMENT
              return { ...pet, is_matching_active: false }
            }
            return pet
          })
          
          return {
            ...oldData,
            data: updatedPets,
            _updatedAt: Date.now() // Timestamp pour forcer le re-render
          }
        }
      )
      
      // 🔥 INSTANTANÉ : Invalider immédiatement toutes les queries pour mise à jour instantanée
        invalidateActive(['matching'])
      invalidateActive(['activities'])
      invalidateActive(['conversations'])
      invalidateActive(['likedPets'])
      
      // Invalider likedPets avec activePetId si disponible, sinon toutes les variantes
      if (activePetId) {
        queryClient.invalidateQueries({ queryKey: ['likedPets', activePetId] })
      } else {
        invalidateActive(['likedPets']) // Invalider toutes les variantes si activePetId n'est pas défini
      }
      
      return { 
        previousPets, 
        previousActivePetId,
        previousActivePetData,
      }
    },
    onSuccess: async (response, variables) => {
      const { petId, isActive } = variables
      
      // Récupérer les données du pet depuis le cache pour le toast
      const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
      const activePet = petsData?.data?.find(p => p.id === petId)
      
      // Synchroniser le store avec les données du backend (au cas où)
      // Cela garantit que le store a toujours les données les plus récentes
      if (isActive && activePet) {
        // Mettre à jour le store avec les données du backend (setActivePet normalisera)
        setActivePet(petId, activePet)
        
        toast.success(`✅ ${activePet.name || 'Animal'} est maintenant actif pour le matching`, {
          icon: '⭐',
          duration: 3000,
        })
      } else if (!isActive) {
        clearActivePet()
        const petName = activePet?.name || 'Animal'
        toast.success(`✅ ${petName} n'est plus actif pour le matching`, {
          icon: '⭐',
          duration: 3000,
        })
      }
      
      // 🔥 INSTANTANÉ : Invalider toutes les queries immédiatement pour mise à jour instantanée
      invalidateActive(['pets'])
      invalidateActive(['matching'])
      invalidateActive(['activities'])
      invalidateActive(['conversations'])
      invalidateActive(['likedPets'])
      invalidateActive(['user'])
      
      // Refetch en arrière-plan immédiatement (non bloquant)
      // L'UI utilise déjà les données optimistes, donc le refetch ne bloque pas
      queryClient.refetchQueries({ queryKey: ['pets'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['matching'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false }).catch(() => {})
      // Refetch likedPets avec le nouveau activePetId (petId)
      if (isActive && petId) {
        queryClient.refetchQueries({ queryKey: ['likedPets', petId] }).catch(() => {})
      } else {
        // Si désactivation, invalider toutes les variantes
        queryClient.refetchQueries({ queryKey: ['likedPets'], exact: false }).catch(() => {})
      }
    },
    onError: (error, variables, context) => {
      // HOTFIX 2025-12-11: Rollback du store en cas d'erreur
      const { previousActivePetId, previousActivePetData } = context || {}
      
      if (previousActivePetId && previousActivePetData) {
        // Restaurer le pet précédent
        setActivePet(previousActivePetId, previousActivePetData)
      } else if (previousActivePetId) {
        // Si on avait un ID mais pas les données, essayer de les récupérer
        const previousPets = context?.previousPets
        if (previousPets?.data) {
          const previousPetFromData = previousPets.data.find(p => p.id === previousActivePetId)
          if (previousPetFromData) {
            setActivePet(previousActivePetId, previousPetFromData)
          } else {
            clearActivePet()
          }
        } else {
          clearActivePet()
        }
      } else {
        clearActivePet()
      }
      
      // Restaurer le cache React Query
      if (context?.previousPets) {
        queryClient.setQueryData(['pets', { user_id: user?.id }], context.previousPets)
      }
      
      const errorMessage = error.response?.data?.error || 'Erreur lors de la mise à jour de l\'animal actif'
      toast.error(`❌ ${errorMessage}`, {
        duration: 4000,
      })
      
      // HOTFIX 2025-12-11: Invalidations pour récupérer les bonnes données avec activePetId
      invalidateActive(['pets'])
      // Invalider le matching avec previousActivePetId
      if (previousActivePetId) {
        queryClient.invalidateQueries({ queryKey: ['matching', previousActivePetId], exact: false })
      } else {
        invalidateActive(['matching'])
      }
      // Invalider likedPets avec previousActivePetId si disponible
      if (previousActivePetId) {
        queryClient.invalidateQueries({ queryKey: ['likedPets', previousActivePetId] })
      } else {
        invalidateActive(['likedPets'])
      }
    },
  })

  // 🔥 FIX CRITIQUE : Protection contre race condition - ignorer si mutation déjà en cours
  return {
    ...mutation,
    mutate: (variables) => {
      if (mutation.isPending) {
        import('@/lib/logger').then(({ default: logger }) => {
          logger.warn('[useSetActiveDog] Mutation déjà en cours, ignorée')
        })
        return
      }
      mutation.mutate(variables)
    }
  }
}

