import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { likeApi } from '@/services/api'
import { useLikedPets } from './useLikedPets'
import { useGlobalInvalidation } from './useGlobalInvalidation'
import toast from 'react-hot-toast'
import logger from '@/lib/logger.js'

/**
 * Hook pour gérer les likes instantanés avec passage immédiat au suivant
 * 
 * Règles :
 * 1. Dès qu'on clique LIKE → on passe au prochain profil INSTANTANÉMENT
 * 2. Le like est envoyé en arrière-plan
 * 3. Si le backend échoue → on remet le profil non liké dans la liste (silencieux)
 * 4. Le flux ne doit jamais se bloquer
 * 5. Pas de loader visible, tout doit être fluide
 * 6. Temps total d'affichage du prochain profil : < 0.5 sec
 */
export function useInstantLike(options = {}) {
  const {
    activePetId, // HOTFIX 2025-12-11: activeDogId pour les queryKeys
    onMatch,
    onError,
    distanceFilter,
    onNextProfile,
  } = options

  const queryClient = useQueryClient()
  const { addLikedPet } = useLikedPets()
  const { invalidateActive } = useGlobalInvalidation()
  const rollbackQueueRef = useRef([])

  const likeMutation = useMutation({
    mutationFn: async (data) => {
      try {
        return await likeApi.like(data)
      } catch (error) {
        if (error.isOffline || !navigator.onLine) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          queueOfflineAction({
            type: 'LIKE',
            data
          })
          return {
            success: true,
            data: {
              action: data.is_liked ? 'like' : 'pass',
              is_queued: true
            }
          }
        }
        throw error
      }
    },
    onMutate: async (variables) => {
      const currentPetId = variables._currentPetId || variables.to_pet_id
      const isPass = variables.is_liked === false
      
      // HOTFIX 2025-12-11: Utiliser activePetId dans les queryKeys
      const matchingQueryKey = ['matching', activePetId, distanceFilter]
      
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['matching'], exact: false })
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      await queryClient.cancelQueries({ queryKey: ['matches'] })
      await queryClient.cancelQueries({ queryKey: ['likedPets'] })
      
      // Snapshot pour rollback en cas d'erreur
      const previousMatches = queryClient.getQueryData(matchingQueryKey)
      
      // Pour PASS : retirer immédiatement de la liste affichée
      // Note: addPassedPet doit être appelé dans le composant parent
      if (isPass && currentPetId) {
        // HOTFIX: Utiliser le queryKey avec activePetId
        // Retirer immédiatement de la liste affichée
        queryClient.setQueryData(matchingQueryKey, (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
          return oldData.data?.data ? {
            ...oldData,
            data: {
              data: filteredPets,
              metadata: oldData.data.metadata || { total_found: filteredPets.length }
            }
          } : {
            ...oldData,
            data: filteredPets,
            metadata: oldData.metadata || { total_found: filteredPets.length }
          }
        })
        
        // Appeler le callback pour passer au suivant immédiatement
        // Appel SYNCHRONE pour garantir l'instantanéité maximale
        if (onNextProfile) {
          onNextProfile(0, currentPetId) // Passer à l'index 0 (prochain profil) avec l'ID du profil à retirer
        }
      }
      
      // Pour LIKE : passage IMMÉDIAT au suivant (optimistic update total)
      if (!isPass && currentPetId) {
        // HOTFIX: Utiliser le queryKey avec activePetId
        // Récupérer les données du profil actuel pour l'optimistic update sur likedPets
        const currentMatches = queryClient.getQueryData(matchingQueryKey)
        const petsList = currentMatches?.data?.data || currentMatches?.data || []
        const likedPet = petsList.find(pet => pet.id === currentPetId)
        
        // Retirer immédiatement le profil de la liste
        queryClient.setQueryData(matchingQueryKey, (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          const filteredPets = petsList.filter(pet => pet.id !== currentPetId)
          return oldData.data?.data ? {
            ...oldData,
            data: {
              data: filteredPets,
              metadata: oldData.data.metadata || { total_found: filteredPets.length }
            }
          } : {
            ...oldData,
            data: filteredPets,
            metadata: oldData.metadata || { total_found: filteredPets.length }
          }
        })
        
        // Ajouter à la session pour éviter de liker deux fois
        addLikedPet(currentPetId)
        
        // Optimistic update : ajouter immédiatement le profil liké à la liste des likes
        if (likedPet) {
          queryClient.setQueryData(['likedPets'], (oldData) => {
            const existingLikes = oldData?.data || []
            // Vérifier si le profil n'est pas déjà dans la liste
            if (existingLikes.some(like => like.pet_id === currentPetId)) {
              return oldData
            }
            
            // Créer un objet like temporaire avec les données disponibles
            const newLike = {
              id: `temp-${Date.now()}`,
              pet_id: likedPet.id,
              pet_name: likedPet.name,
              pet_picture: likedPet.profile_picture_url,
              type: likedPet.type,
              breed: likedPet.breed,
              age: likedPet.age,
              owner_city: likedPet.owner_city || null,
              first_name: '', // Sera rempli par le refetch
              last_name: '', // Sera rempli par le refetch
              created_at: new Date().toISOString(),
              _isOptimistic: true // Marqueur pour identifier les likes optimistes
            }
            
            return {
              ...oldData,
              data: [newLike, ...existingLikes]
            }
          })
        }
        
        // Passer au suivant IMMÉDIATEMENT (sans attendre la réponse du backend)
        // Appel SYNCHRONE pour garantir l'instantanéité maximale
        if (onNextProfile) {
          onNextProfile(0, currentPetId) // Passer à l'index 0 (prochain profil) avec l'ID du profil à retirer
        }
        
        // Stocker pour rollback en cas d'erreur
        rollbackQueueRef.current.push({
          petId: currentPetId,
          previousData: previousMatches,
          previousLikedPets: queryClient.getQueryData(['likedPets']),
        })
      }
      
      return { 
        previousMatches, 
        currentPetId, 
        isPass,
        timestamp: Date.now()
      }
    },
    onSuccess: (response, variables, context) => {
      const responseData = response?.data || response
      const currentPetId = context?.currentPetId
      const isPass = context?.isPass

      if (!responseData) {
        logger.error('No response data received', response)
        return
      }

      // Gérer les matches
      if (responseData.match) {
        toast.success('🎉 Match ! Vous pouvez maintenant discuter', {
          duration: 5000,
          icon: '❤️',
        })
        
        // HOTFIX 2025-12-11: Invalider avec activePetId dans le queryKey
        invalidateActive(['conversations'])
        invalidateActive(['matches'])
        // Invalider le matching avec activePetId
        queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false })
        invalidateActive(['likedPets'])
        
        // Navigation automatique vers la conversation
        if (responseData.conversation_id && onMatch) {
          setTimeout(() => {
            onMatch(responseData.conversation_id)
          }, 500)
        }
        
        return
      }

      // HOTFIX 2025-12-11: Utiliser activePetId dans les invalidations
      // Pour PASS : c'est déjà fait dans onMutate (instantané)
      if (isPass) {
        // Invalider en arrière-plan avec délai plus long pour éviter que le profil réapparaisse
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false })
        }, 3000) // Délai de 3 secondes pour éviter la réapparition
        return
      }

      // Pour LIKE : le profil a déjà été retiré et on est passé au suivant
      // NE PAS invalider 'matching' immédiatement car cela déclencherait un refetch
      // qui pourrait remettre le profil liké dans la liste
      // On invalide seulement 'matches' et 'likedPets' en arrière-plan
      invalidateActive(['matches'])
      
      // Refetch likedPets en arrière-plan pour remplacer le like optimiste par les vraies données
      // Utiliser setTimeout pour ne pas bloquer l'UI
      setTimeout(() => {
        queryClient.refetchQueries({ queryKey: ['likedPets'], exact: false }).catch(() => {})
      }, 100)
      
      // HOTFIX: Invalider 'matching' avec activePetId seulement après un délai plus long
      // Le profil est déjà retiré de allLoadedPets, donc même si le refetch arrive,
      // il ne sera pas affiché grâce au filtrage et à la protection temporelle
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false })
      }, 3000) // Délai de 3 secondes pour laisser le temps au profil suivant de s'afficher et éviter la réapparition
      
      // Retirer de la queue de rollback (succès)
      rollbackQueueRef.current = rollbackQueueRef.current.filter(
        item => item.petId !== currentPetId
      )
    },
    onError: (error, variables, context) => {
      const currentPetId = context?.currentPetId
      const isPass = context?.isPass
      
      // Retirer de la queue de rollback
      const rollbackItem = rollbackQueueRef.current.find(
        item => item.petId === currentPetId
      )
      
      if (error.isOffline) {
        toast.success('Action mise en queue. Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📤',
          duration: 3000
        })
        return
      }
      
      // HOTFIX 2025-12-11: Utiliser activePetId dans le queryKey pour rollback
      const matchingQueryKey = ['matching', activePetId, distanceFilter]
      
      // ROLLBACK SILENCIEUX : remettre le profil dans la liste seulement si c'était un LIKE
      if (!isPass && rollbackItem && rollbackItem.previousData) {
        // Remettre le profil dans la liste (silencieux, sans interrompre l'utilisateur)
        queryClient.setQueryData(matchingQueryKey, rollbackItem.previousData)
        
        // Rollback de la liste des likes : retirer le like optimiste
        if (rollbackItem.previousLikedPets) {
          queryClient.setQueryData(['likedPets'], rollbackItem.previousLikedPets)
        } else {
          // Sinon, retirer juste le like optimiste
          queryClient.setQueryData(['likedPets'], (oldData) => {
            if (!oldData?.data) return oldData
            const filtered = oldData.data.filter(like => 
              !(like._isOptimistic && like.pet_id === currentPetId)
            )
            return {
              ...oldData,
              data: filtered
            }
          })
        }
        
        // Retirer de la session des likes
        // Note: useLikedPets ne permet pas de retirer, donc on laisse comme ça
        // L'utilisateur pourra reliker si nécessaire
      } else if (context?.previousMatches) {
        // Fallback pour les passes
        queryClient.setQueryData(matchingQueryKey, context.previousMatches)
      }
      
      // Retirer de la queue
      rollbackQueueRef.current = rollbackQueueRef.current.filter(
        item => item.petId !== currentPetId
      )
      
      if (error.response?.status === 429) {
        const retryAfter = error.response.data?.retry_after || 60
        toast.error(`Trop de requêtes. Veuillez ralentir et réessayer dans ${retryAfter} secondes.`, {
          duration: 5000,
        })
      } else {
        // Erreur silencieuse pour ne pas interrompre le flux
        // On a déjà fait le rollback, l'utilisateur peut continuer
        logger.error('Erreur lors du like:', error)
      }
      
      if (onError) {
        onError(error, variables, context)
      }
    },
  })

  const like = useCallback((petId, currentPetId) => {
    if (!petId) return
    
    likeMutation.mutate({
      to_pet_id: petId,
      is_liked: true,
      _currentPetId: currentPetId || petId,
    })
  }, [likeMutation])

  const pass = useCallback((petId, currentPetId) => {
    if (!petId) return
    
    likeMutation.mutate({
      to_pet_id: petId,
      is_liked: false,
      _currentPetId: currentPetId || petId,
    })
  }, [likeMutation])

  return {
    like,
    pass,
    isPending: likeMutation.isPending,
    isError: likeMutation.isError,
    error: likeMutation.error,
  }
}

