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

  return useMutation({
    mutationFn: ({ petId, isActive }) => petApi.patch(petId, { is_matching_active: isActive }),
    onMutate: async ({ petId, isActive }) => {
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      await queryClient.cancelQueries({ queryKey: ['matching'] })
      
      // Snapshot des valeurs précédentes pour rollback en cas d'erreur
      const previousPets = queryClient.getQueryData(['pets', { user_id: user?.id }])
      const previousActivePetId = useActivePetStore.getState().activePetId
      
      // 🔥 CRITIQUE : MISE À JOUR INSTANTANÉE DU STORE AVANT TOUT
      // Le store est mis à jour immédiatement, l'UI se met à jour instantanément
      // Cette mise à jour se fait AVANT l'appel API, donc l'UI est instantanée
      if (isActive) {
        // Récupérer les données du pet depuis le cache
        const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
        const activePet = petsData?.data?.find(p => p.id === petId)
        if (activePet) {
          // Mise à jour INSTANTANÉE du store (persisté dans localStorage)
          // L'UI se met à jour immédiatement grâce à Zustand
          setActivePet(petId, { ...activePet, is_matching_active: true })
        } else {
          // Si le pet n'est pas dans le cache, créer un objet minimal
          // Le store sera mis à jour avec les vraies données après le refetch
          setActivePet(petId, { id: petId, is_matching_active: true })
        }
      } else {
        // Désactivation instantanée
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
      
      // NE PAS invalider 'matching' immédiatement car cela déclencherait un refetch
      // qui pourrait remettre l'ancien chien actif dans la liste
      // Invalider seulement avec délai pour éviter que l'ancien chien réapparaisse
      setTimeout(() => {
        invalidateActive(['matching'])
      }, 2000) // Délai de 2 secondes pour laisser le temps au nouveau chien actif de s'afficher
      
      // Invalider likedPets avec activePetId si disponible, sinon toutes les variantes
      if (activePetId) {
        queryClient.invalidateQueries({ queryKey: ['likedPets', activePetId] })
      } else {
        invalidateActive(['likedPets']) // Invalider toutes les variantes si activePetId n'est pas défini
      }
      
      return { previousPets, previousActivePetId }
    },
    onSuccess: async (response, variables) => {
      const { petId, isActive } = variables
      
      // Synchroniser le store avec les données du backend (au cas où)
      if (isActive) {
        const petsData = queryClient.getQueryData(['pets', { user_id: user?.id }])
        const activePet = petsData?.data?.find(p => p.id === petId)
        if (activePet) {
          setActivePet(petId, activePet)
        }
      } else {
        clearActivePet()
      }
      
      toast.success('Animal actif pour le matching mis à jour')
      
      // Invalidations ciblées (throttlées) - en arrière-plan pour ne pas bloquer l'UI
      // NE PAS refetch immédiatement car cela pourrait écraser les mises à jour optimistes
      // L'UI utilise déjà les données optimistes, donc pas besoin de refetch immédiat
      invalidateActive(['pets'])
      invalidateActive(['matching'])
      // Invalider likedPets avec activePetId si disponible
      if (activePetId) {
        queryClient.invalidateQueries({ queryKey: ['likedPets', activePetId] })
      } else {
        invalidateActive(['likedPets'])
      }
      invalidateActive(['user'])
      
      // Refetch en arrière-plan avec délai pour ne pas écraser les mises à jour optimistes
      // L'UI utilise déjà les données optimistes, donc le refetch peut attendre
      setTimeout(() => {
        queryClient.refetchQueries({ queryKey: ['pets'], exact: false }).catch(() => {})
        queryClient.refetchQueries({ queryKey: ['matching'], exact: false }).catch(() => {})
        // Refetch likedPets avec activePetId si disponible
        if (activePetId) {
          queryClient.refetchQueries({ queryKey: ['likedPets', activePetId] }).catch(() => {})
        } else {
          queryClient.refetchQueries({ queryKey: ['likedPets'], exact: false }).catch(() => {})
        }
      }, 500) // Délai de 500ms pour laisser l'UI se mettre à jour avec les données optimistes
    },
    onError: (error, variables, context) => {
      // Rollback du store en cas d'erreur
      if (context?.previousActivePetId) {
        const previousPets = context.previousPets
        if (previousPets?.data) {
          const previousActivePet = previousPets.data.find(p => p.is_matching_active === true)
          if (previousActivePet) {
            setActivePet(previousActivePet.id, previousActivePet)
          } else {
            clearActivePet()
          }
        }
      } else {
        clearActivePet()
      }
      
      // Restaurer le cache React Query
      if (context?.previousPets) {
        queryClient.setQueryData(['pets', { user_id: user?.id }], context.previousPets)
      }
      
      const errorMessage = error.response?.data?.error || 'Erreur lors de la mise à jour'
      toast.error(errorMessage)
      
      // Invalidations pour récupérer les bonnes données
      invalidateActive(['pets'])
      invalidateActive(['matching'])
      // Invalider likedPets avec activePetId si disponible
      if (activePetId) {
        queryClient.invalidateQueries({ queryKey: ['likedPets', activePetId] })
      } else {
        invalidateActive(['likedPets'])
      }
    },
  })
}

