import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { likeApi } from '@/services/api'
import { useLikedPets } from './useLikedPets'
import { useGlobalInvalidation } from './useGlobalInvalidation'
import toast from 'react-hot-toast'
import logger from '@/lib/logger.js'
// import { FirstMatchToast } from '@/components/FirstMatchToast'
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
    page,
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
      const currentPetKey = currentPetId ? String(currentPetId) : null
      
      // HOTFIX 2025-12-11: Utiliser activePetId dans les queryKeys + page
      const matchingQueryKey = ['matching', activePetId, distanceFilter, page]
      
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
          const filteredPets = petsList.filter(pet => String(pet?.id) !== currentPetKey)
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
        // Retirer aussi ce profil de toutes les variantes de matching pour éviter toute réapparition
        queryClient.setQueriesData(
          { queryKey: ['matching'], exact: false },
          (oldData) => {
            if (!oldData) return oldData
            const petsList = oldData.data?.data || oldData.data || []
            const filteredPets = petsList.filter(pet => String(pet?.id) !== currentPetKey)
            if (oldData.data?.data) {
              return {
                ...oldData,
                data: {
                  data: filteredPets,
                  metadata: oldData.data.metadata || { total_found: filteredPets.length }
                }
              }
            }
            return {
              ...oldData,
              data: filteredPets,
              metadata: oldData.metadata || { total_found: filteredPets.length }
            }
          }
        )
        
        // Appeler le callback pour passer au suivant immédiatement
        // CRITIQUE : Passer au suivant AVANT même d'envoyer la requête pour fluidité maximale
        if (onNextProfile) {
          // Utiliser requestIdleCallback ou setTimeout(0) pour ne pas bloquer
          // mais passer quand même immédiatement
          if (typeof requestIdleCallback !== 'undefined') {
            requestIdleCallback(() => {
              onNextProfile(0, currentPetId)
            }, { timeout: 0 })
          } else {
            setTimeout(() => {
              onNextProfile(0, currentPetId)
            }, 0)
          }
        }
      }
      
      // Pour LIKE : passage IMMÉDIAT au suivant (optimistic update total)
      // CRITIQUE : Retirer le profil AVANT même d'envoyer la requête pour fluidité maximale
      if (!isPass && currentPetId) {
        // HOTFIX: Utiliser le queryKey avec activePetId
        // Récupérer les données du profil actuel pour l'optimistic update sur likedPets
        const currentMatches = queryClient.getQueryData(matchingQueryKey)
        const petsList = currentMatches?.data?.data || currentMatches?.data || []
        const likedPet = petsList.find(pet => String(pet?.id) === currentPetKey)
        
        // Retirer immédiatement le profil de la liste (AVANT la requête)
        // Cela garantit que même si la requête est lente, le profil ne réapparaît pas
        queryClient.setQueryData(matchingQueryKey, (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          const filteredPets = petsList.filter(pet => String(pet?.id) !== currentPetKey)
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
        // Retirer aussi ce profil de toutes les variantes de matching pour éviter toute réapparition
        queryClient.setQueriesData(
          { queryKey: ['matching'], exact: false },
          (oldData) => {
            if (!oldData) return oldData
            const petsList = oldData.data?.data || oldData.data || []
            const filteredPets = petsList.filter(pet => String(pet?.id) !== currentPetKey)
            if (oldData.data?.data) {
              return {
                ...oldData,
                data: {
                  data: filteredPets,
                  metadata: oldData.data.metadata || { total_found: filteredPets.length }
                }
              }
            }
            return {
              ...oldData,
              data: filteredPets,
              metadata: oldData.metadata || { total_found: filteredPets.length }
            }
          }
        )
        
        // 🔥 BUG 2 FIX : Ajouter à la session pour éviter de liker deux fois
        // CRITIQUE : Cette action doit persister même après changement de chien actif
        addLikedPet(currentPetId)
        
        // 🔥 BUG 2 FIX : Ajouter aussi à recentlyLikedPets pour éviter réapparition immédiate
        // Cette liste est gérée par le composant parent et persiste pendant la session
        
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

      // 🎉 PRODUIT : Gérer les matches avec célébration améliorée
      if (responseData.match) {
        // Vérifier si c'est le premier match en comptant les matches existants
        const existingMatches = queryClient.getQueryData(['matches'])
        const matchesList = existingMatches?.data || []
        const isFirstMatch = matchesList.length === 0
        
        // 🎉 PRODUIT : Célébration spéciale pour le premier match
        if (isFirstMatch) {
          toast.success(
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
    <div style={{ fontSize: '1.1rem', fontWeight: 600 }}>
      🎉 Félicitations ! Votre premier match !
    </div>
    <div style={{ fontSize: '0.9rem', opacity: 0.9 }}>
      Vous pouvez maintenant discuter et organiser une rencontre
    </div>
  </div>,
            {
              duration: 3000,
              icon: '🎉',
              style: {
                background: 'linear-gradient(135deg, #F4A6A0 0%, #E46A4E 100%)',
                color: '#fff',
                padding: '1rem',
              },
            }
          )
        } else {
          toast.success('🎉 Match ! Vous pouvez maintenant discuter', {
            duration: 2000,
            icon: '🎉',
          })
        }
        
        // HOTFIX 2025-12-11: Invalider avec activePetId dans le queryKey
        invalidateActive(['conversations'])
        invalidateActive(['matches'])
        // Invalider le matching avec activePetId et global pour toutes les variantes
        queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false, refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['matching'], exact: false, refetchType: 'active' })
        invalidateActive(['likedPets'])
        
        // Navigation automatique vers la conversation
        if (responseData.conversation_id && onMatch) {
          setTimeout(() => {
            onMatch(responseData.conversation_id)
          }, isFirstMatch ?1000 : 500) // Délai plus long pour laisser voir la célébration
        }
        
        return
      }

      // UX AMÉLIORÉ : Feedback pour PASS
      // HOTFIX 2025-12-11: Utiliser activePetId dans les invalidations
      // Pour PASS : c'est déjà fait dans onMutate (instantané) + refetch avec délai
      if (isPass) {
        // Feedback discret pour le pass
        toast.success('Profil passé', { 
          duration: 1500,
          icon: '👋',
          style: { fontSize: '0.875rem' }
        })
        
        // DÉLAI CRITIQUE : Attendre 500ms pour que le backend invalide le hotdeck
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false, refetchType: 'none' })
          queryClient.invalidateQueries({ queryKey: ['matching'], exact: false, refetchType: 'none' })
          // Refetch en arrière-plan après délai (hotdeck invalidé côté backend)
          queryClient.refetchQueries({ queryKey: ['matching', activePetId], exact: false }).catch(() => {})
          queryClient.refetchQueries({ queryKey: ['matching'], exact: false }).catch(() => {})
        }, 500) // 500ms pour laisser le temps au backend d'invalider
        return
      }
      
      // UX AMÉLIORÉ : Feedback pour LIKE (sans match)
      toast.success('Like envoyé ❤️', { 
        duration: 2000,
        icon: '❤️',
        style: { fontSize: '0.875rem' }
      })

      // Pour LIKE : le profil a déjà été retiré et on est passé au suivant
      // CRITIQUE : Délayer le refetch pour laisser le temps au backend d'invalider le hotdeck
      // Sinon on récupère l'ancien hotdeck et le profil réapparaît
      invalidateActive(['matches'])
      
      // Refetch likedPets en arrière-plan pour remplacer le like optimiste par les vraies données
      setTimeout(() => {
        queryClient.refetchQueries({ queryKey: ['likedPets'], exact: false }).catch(() => {})
      }, 100)
      
      // DÉLAI CRITIQUE : Attendre 500ms pour que le backend invalide le hotdeck
      // Le backend invalide le hotdeck après le commit, mais il faut laisser le temps
      // à l'invalidation de se propager dans le cache
      setTimeout(() => {
        // Invalider les queries matching (sans refetch immédiat)
        queryClient.invalidateQueries({ queryKey: ['matching', activePetId], exact: false, refetchType: 'none' })
        queryClient.invalidateQueries({ queryKey: ['matching'], exact: false, refetchType: 'none' })
        
        // Refetch en arrière-plan après délai (hotdeck invalidé côté backend)
        queryClient.refetchQueries({ queryKey: ['matching', activePetId], exact: false }).catch(() => {})
        queryClient.refetchQueries({ queryKey: ['matching'], exact: false }).catch(() => {})
      }, 500) // 500ms pour laisser le temps au backend d'invalider
      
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
        const data = error.response?.data || {}
        const errors = data.errors || {}
        const hasUpgrade = errors.upgrade_action ?? data.upgrade_action
        if (hasUpgrade) {
          window.dispatchEvent(
            new CustomEvent('subscription-limit-error', { detail: { response: error.response } })
          )
        } else {
          const retryAfter = data.retry_after || 60
          toast.error(`Trop de requêtes. Veuillez ralentir et réessayer dans ${retryAfter} secondes.`, {
            duration: 5000,
          })
        }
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

