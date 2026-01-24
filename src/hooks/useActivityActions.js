import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef, useCallback } from 'react'
import { activityApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'
import { useNavigate } from 'react-router-dom'
import { useGlobalInvalidation } from './useGlobalInvalidation'
import { getErrorMessage, isRetryableError } from '@/lib/errorUtils'
import toast from 'react-hot-toast'

/**
 * Hook global pour gérer les actions sur les activités (participer/annuler)
 * Permet de participer ou annuler une participation depuis n'importe où dans l'app
 * 
 * Fonctionnalités :
 * - Optimistic update instantané
 * - Protection contre les double-clicks (300-500ms)
 * - Mise à jour du store AVANT l'appel backend
 */
export function useActivityActions() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { invalidateActive } = useGlobalInvalidation()
  const { setParticipation, removeParticipation } = useActivityParticipationStore()
  
  // Protection contre les double-clicks : timestamp de la dernière action
  const lastActionRef = useRef({ join: 0, leave: 0, cancel: 0 })
  const DEBOUNCE_DELAY = 400 // 400ms pour éviter les double-clicks

  const joinMutation = useMutation({
    mutationFn: ({ activityId, petId }) => activityApi.join(activityId, { pet_id: petId }),
    onMutate: async ({ activityId, petId }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activities'] })
      await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot des valeurs précédentes
      const previousActivities = queryClient.getQueryData(['activities'])
      const previousActivity = queryClient.getQueryData(['activity', activityId])
      
      // Récupérer les pets depuis le cache
      const petsData = queryClient.getQueryData(['pets', 'my'])
      const myPets = petsData?.data || []
      
      // 🔥 CRITIQUE : MISE À JOUR INSTANTANÉE DU STORE AVANT TOUT
      // Le store est mis à jour immédiatement, l'UI se met à jour instantanément
      setParticipation(activityId, petId, 'accepted')
      
      // Mise à jour optimiste : incrémenter le nombre de participants et ajouter l'utilisateur
      const currentUserId = user?.id
      const selectedPet = myPets.find(p => p.id === petId)
      
      // Mise à jour optimiste : incrémenter le nombre de participants et ajouter l'utilisateur
      // CRITIQUE : Ajouter le participant avec status 'accepted' et mettre à jour le count
      // FORCER la création de nouveaux objets pour déclencher le re-render React
      const updateActivity = (a) => {
        if (Number(a?.id) === Number(activityId)) {
          // CRITIQUE : Vérifier si l'utilisateur n'est pas déjà dans la liste avec status 'accepted'
          // Mais aussi vérifier s'il y a un participant avec status 'cancelled' qu'on doit réactiver
          const existingParticipant = (a.participants || []).find(
            p => p.user_id === currentUserId && p.pet_id === petId
          )
          
          // Si déjà participant avec status 'accepted', ne rien faire
          if (existingParticipant && existingParticipant.status === 'accepted') {
            return a
          }
          
          // Si participant existe avec status 'cancelled', le mettre à jour à 'accepted'
          let updatedParticipants = [...(a.participants || [])]
          if (existingParticipant && existingParticipant.status === 'cancelled') {
            updatedParticipants = updatedParticipants.map(p => 
              (p.user_id === currentUserId && p.pet_id === petId)
                ? { ...p, status: 'accepted' }
                : p
            )
          } else {
            // CRITIQUE : Créer un nouveau participant temporaire
            // La mutation backend créera directement un nouveau participant dans la base de données
            const newParticipant = {
              id: `temp-${Date.now()}`,
              user_id: currentUserId,
              pet_id: petId,
              status: 'accepted',
              first_name: user?.first_name || '',
              last_name: user?.last_name || '',
              profile_picture_url: user?.profile_picture_url || null,
              pet_name: selectedPet?.name || '',
              pet_picture: selectedPet?.profile_picture_url || null
            }
            updatedParticipants = [...updatedParticipants, newParticipant]
          }
          
          // Calculer le nombre de participants acceptés
          const acceptedCount = updatedParticipants.filter(p => p.status === 'accepted').length
          
          // CRITIQUE : Créer un nouvel objet complet pour forcer le re-render React
          return {
            ...a,
            participants_count: Math.max(0, acceptedCount),
            participants: updatedParticipants,
            // Ajouter un timestamp pour forcer la détection du changement
            _updatedAt: Date.now()
          }
        }
        return a
      }
      
      // CRITIQUE : Mettre à jour toutes les variantes de queryKey pour les activités
      // Cela inclut ['activities'], ['activities', filter], ['activities', filter, cityFilter], etc.
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page liste
      const cacheTimestamp = Date.now()
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          const updated = {
            ...oldData,
            data: oldData.data.map(updateActivity),
            _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour
          }
          // Forcer un nouveau objet pour déclencher le re-render
          return updated
        }
      )
      
      // CRITIQUE : Mettre à jour l'activité spécifique pour la page de détails
      // Utiliser la même logique que updateActivity pour garantir la cohérence entre liste et détails
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page détails
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        
        // Appliquer la même logique que updateActivity mais sur oldData.data directement
        const activityData = updateActivity(oldData.data)
        
        // Toujours retourner un nouvel objet pour forcer le re-render
        // Même si les données semblent identiques, on force la mise à jour avec un timestamp
        return {
          ...oldData,
          data: { ...activityData },
          _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour (même timestamp que la liste)
        }
      })
      
      return { previousActivities, previousActivity }
    },
    onSuccess: async (response, variables) => {
      const { activityId } = variables
      
      // Le store a déjà été mis à jour dans onMutate, on confirme juste
      toast.success('Participation enregistrée avec succès !')
      
      // CRITIQUE : Invalider ET refetch en arrière-plan (throttlé à 500ms)
      // Ne pas bloquer l'UI - les optimistic updates sont déjà en place
      invalidateActive(['activities'])
      invalidateActive(['activity', activityId])
      invalidateActive(['userActivities']) // Invalider les activités de l'utilisateur
      
      // Refetch en arrière-plan sans bloquer (les données sont déjà à jour via optimistic update)
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['activity', activityId], exact: false }).catch(() => {})
      
      // Mettre à jour les conversations si une nouvelle a été créée
      if (response.data?.conversation_id) {
        queryClient.setQueryData(['activity', activityId], (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: {
              ...oldData.data,
              conversation_id: response.data.conversation_id,
              _updatedAt: Date.now()
            }
          }
        })
        
        invalidateActive(['conversations'])
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false }).catch(() => {})
      }
      
      // Navigation si nécessaire
      const currentPath = window.location.pathname
      const isOnActivitiesList = currentPath === '/activities' || currentPath.startsWith('/activities?')
      
      if (isOnActivitiesList) {
        navigate(`/activities/${variables.activityId}`, { replace: false })
      }

      if (response.data?.conversation_id) {
        // 🔥 FEEDBACK INSTANTANÉ : Toast avec action et animation
        toast.success('Une conversation a été créée !', {
          duration: 1000,
          icon: '💬',
          className: 'success-feedback',
          action: {
            label: 'Ouvrir',
            onClick: () => navigate(`/chat/${response.data.conversation_id}?type=activity`)
          }
        })
        
        // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback spécial pour conversation
        if ('vibrate' in navigator) {
          navigator.vibrate([50, 30, 50, 30, 50])
        }
      }
    },
    onError: (error, variables, context) => {
      // Rollback du store en cas d'erreur
      removeParticipation(variables.activityId)
      
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', variables.activityId], context.previousActivity)
      }
      
      // Invalider selon les règles (throttlé à 500ms)
      invalidateActive(['activity', variables.activityId])
      invalidateActive(['activities'])
      
      const errorMessage = getErrorMessage(error, 'Erreur lors de la participation')
      const isRetryable = isRetryableError(error)
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(errorMessage, {
        duration: isRetryable ? 4000 : 2000,
        icon: '❌',
        className: 'error-feedback',
        ...(isRetryable && {
          action: {
            label: 'Réessayer',
            onClick: () => handleJoin({ activityId: variables.activityId, petId: variables.petId })
          }
        })
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  const leaveMutation = useMutation({
    mutationFn: ({ activityId, petId }) => activityApi.leave(activityId, { pet_id: petId }),
    onMutate: async ({ activityId, petId }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
      await queryClient.cancelQueries({ queryKey: ['activities'] })
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot des valeurs précédentes
      const previousActivity = queryClient.getQueryData(['activity', activityId])
      const previousActivities = queryClient.getQueryData(['activities'])
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // 🔥 CRITIQUE : MISE À JOUR INSTANTANÉE DU STORE AVANT TOUT
      // Le store est mis à jour immédiatement, l'UI se met à jour instantanément
      removeParticipation(activityId)
      
      const currentUserId = user?.id
      
      // Récupérer l'ID de la conversation à supprimer (si elle existe)
      const activityData = queryClient.getQueryData(['activity', activityId])
      const conversationId = activityData?.data?.conversation_id || null
      
      // Mise à jour optimiste : décrémenter le nombre de participants et retirer l'utilisateur
      // CRITIQUE : Retirer le participant avec status 'accepted' et mettre à jour le count
      // FORCER la création de nouveaux objets pour déclencher le re-render React
      const updateActivity = (a) => {
        if (Number(a?.id) === Number(activityId)) {
          // Filtrer les participants acceptés (retirer celui qui annule)
          const filteredAcceptedParticipants = (a.participants || []).filter(
            p => !(p.user_id === currentUserId && p.pet_id === petId && p.status === 'accepted')
          )
          // Mettre à jour le statut du participant à 'cancelled' dans la liste complète
          const updatedParticipants = (a.participants || []).map(p => 
            (p.user_id === currentUserId && p.pet_id === petId && p.status === 'accepted')
              ? { ...p, status: 'cancelled' }
              : p
          )
          // Calculer le nombre de participants acceptés
          const acceptedCount = filteredAcceptedParticipants.filter(p => p.status === 'accepted').length
          
          // CRITIQUE : Créer un nouvel objet complet pour forcer le re-render React
          return {
            ...a,
            participants_count: Math.max(0, acceptedCount),
            participants: updatedParticipants,
            conversation_id: null,
            // Ajouter un timestamp pour forcer la détection du changement
            _updatedAt: Date.now()
          }
        }
        return a
      }
      
      // CRITIQUE : Mettre à jour toutes les variantes de queryKey pour les activités
      // Cela inclut ['activities'], ['activities', filter], ['activities', filter, cityFilter], etc.
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page liste
      const cacheTimestamp = Date.now()
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          const updated = {
            ...oldData,
            data: oldData.data.map(updateActivity),
            _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour
          }
          // Forcer un nouveau objet pour déclencher le re-render
          return updated
        }
      )
      
      // CRITIQUE : Mettre à jour l'activité spécifique pour la page de détails
      // Utiliser la même logique que updateActivity pour garantir la cohérence entre liste et détails
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page détails
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        
        // Appliquer la même logique que updateActivity mais sur oldData.data directement
        const activityData = updateActivity(oldData.data)
        
        // Toujours retourner un nouvel objet pour forcer le re-render
        // Même si les données semblent identiques, on force la mise à jour avec un timestamp
        return {
          ...oldData,
          data: { ...activityData },
          _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour (même timestamp que la liste)
        }
      })
      
      // CRITIQUE : Supprimer immédiatement la conversation de la liste
      queryClient.setQueriesData(
        { queryKey: ['conversations'], exact: false },
        (oldData) => {
          if (!oldData) return oldData
          
          const filterConversation = (c) => {
            if (conversationId && c.id === conversationId) {
              return false
            }
            if (c.conversation_type === 'activity' && c.activity_id === activityId) {
              if (c.participant_user_id === currentUserId) {
                return false
              }
            }
            return true
          }
          
          if (Array.isArray(oldData)) {
            return oldData.filter(filterConversation)
          }
          if (oldData?.data) {
            return {
              ...oldData,
              data: Array.isArray(oldData.data)
                ? oldData.data.filter(filterConversation)
                : oldData.data
            }
          }
          return oldData
        }
      )
      
      // Supprimer aussi les messages de cette conversation
      if (conversationId) {
        queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      }
      
      return { previousActivity, previousActivities, previousConversations }
    },
    onSuccess: async (response, variables) => {
      const { activityId } = variables
      
      // Le store a déjà été mis à jour dans onMutate, on confirme juste
      // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
      toast.success('Participation annulée', {
        duration: 1000,
        icon: '✅',
        className: 'success-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50])
      }
      
      // CRITIQUE : Invalider ET refetch en arrière-plan (throttlé à 500ms)
      // Ne pas bloquer l'UI - les optimistic updates sont déjà en place
      invalidateActive(['activities'])
      invalidateActive(['activity', activityId])
      invalidateActive(['userActivities']) // Invalider les activités de l'utilisateur
      invalidateActive(['conversations'])
      
      // Refetch en arrière-plan sans bloquer (les données sont déjà à jour via optimistic update)
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['activity', activityId], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false }).catch(() => {})
      
      // Navigation si nécessaire
      const currentPath = window.location.pathname
      const isOnActivityDetail = currentPath === `/activities/${variables.activityId}`
      
      if (isOnActivityDetail) {
        navigate('/activities', { replace: false })
      }
    },
    onError: (error, variables, context) => {
      // Rollback du store en cas d'erreur
      // Récupérer le petId depuis le contexte ou les données précédentes
      const previousActivity = context?.previousActivity
      if (previousActivity?.data) {
        const participant = previousActivity.data.participants?.find(
          p => p.user_id === user?.id && p.status === 'accepted'
        )
        if (participant) {
          setParticipation(variables.activityId, participant.pet_id, 'accepted')
        }
      }
      
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', variables.activityId], context.previousActivity)
      }
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      
      const errorMessage = getErrorMessage(error, 'Erreur lors de l\'annulation')
      const isRetryable = isRetryableError(error)
      
      toast.error(errorMessage, {
        duration: isRetryable ? 6000 : 5000,
        ...(isRetryable && {
          action: {
            label: 'Réessayer',
            onClick: () => {
              const participant = context?.previousActivity?.data?.participants?.find(
                p => p.user_id === user?.id && p.status === 'accepted'
              )
              if (participant) {
                handleLeave({ activityId: variables.activityId, petId: participant.pet_id })
              }
            }
          }
        })
      })
    },
  })

  // Wrappers avec protection contre les double-clicks
  const handleJoin = useCallback((variables) => {
    const now = Date.now()
    const lastJoin = lastActionRef.current.join
    
    // Vérifier si on est dans la période de debounce
    if (now - lastJoin < DEBOUNCE_DELAY) {
      return // Ignorer le double-click
    }
    
    // Vérifier si une mutation est déjà en cours
    if (joinMutation.isPending || leaveMutation.isPending) {
      return // Ignorer si une action est déjà en cours
    }
    
    lastActionRef.current.join = now
    joinMutation.mutate(variables)
  }, [joinMutation, leaveMutation, DEBOUNCE_DELAY])
  
  const handleLeave = useCallback((variables) => {
    const now = Date.now()
    const lastLeave = lastActionRef.current.leave
    
    // Vérifier si on est dans la période de debounce
    if (now - lastLeave < DEBOUNCE_DELAY) {
      return // Ignorer le double-click
    }
    
    // Vérifier si une mutation est déjà en cours
    if (joinMutation.isPending || leaveMutation.isPending) {
      return // Ignorer si une action est déjà en cours
    }
    
    lastActionRef.current.leave = now
    leaveMutation.mutate(variables)
  }, [joinMutation, leaveMutation, DEBOUNCE_DELAY])

  const cancelMutation = useMutation({
    mutationFn: (activityId) => activityApi.cancel(activityId),
    onMutate: async (activityId) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
      await queryClient.cancelQueries({ queryKey: ['activities'], exact: false })
      
      // Snapshot des valeurs précédentes
      const previousActivity = queryClient.getQueryData(['activity', activityId])
      const previousActivities = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
      
      // Mise à jour optimiste : marquer comme annulée
      const cacheTimestamp = Date.now()
      
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(a =>
              Number(a?.id) === Number(activityId)
                ? { ...a, status: 'cancelled', _updatedAt: cacheTimestamp } 
                : a
            ),
            _cacheUpdated: cacheTimestamp
          }
        }
      )
      
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, status: 'cancelled', _updatedAt: cacheTimestamp },
          _cacheUpdated: cacheTimestamp
        }
      })
      
      return { previousActivity, previousActivities }
    },
    onSuccess: (response, activityId) => {
      // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
      toast.success('Activité annulée. Les participants ont été notifiés.', {
        duration: 4000,
        icon: '✅',
        className: 'success-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50])
      }
      
      // Invalider en arrière-plan
      invalidateActive(['activities'])
      invalidateActive(['activity', activityId])
      
      // Refetch en arrière-plan
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['activity', activityId] }).catch(() => {})
    },
    onError: (error, activityId, context) => {
      // Rollback
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', activityId], context.previousActivity)
      }
      if (context?.previousActivities) {
        context.previousActivities.forEach(([queryKey, data]) => {
          queryClient.setQueryData(queryKey, data)
        })
      }
      
      const errorMessage = getErrorMessage(error, 'Erreur lors de l\'annulation')
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(errorMessage, {
        duration: 1000,
        icon: '❌',
        className: 'error-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    }
  })

  const handleCancel = useCallback((activityId) => {
    const now = Date.now()
    const lastCancel = lastActionRef.current.cancel || 0
    
    if (now - lastCancel < DEBOUNCE_DELAY) {
      return // Ignorer le double-click
    }
    
    if (cancelMutation.isPending) {
      return // Ignorer si une action est déjà en cours
    }
    
    lastActionRef.current.cancel = now
    cancelMutation.mutate(activityId)
  }, [cancelMutation, DEBOUNCE_DELAY])

  return {
    joinActivity: handleJoin,
    leaveActivity: handleLeave,
    cancelActivity: handleCancel,
    isJoining: joinMutation.isPending,
    isLeaving: leaveMutation.isPending,
    isCancelling: cancelMutation.isPending,
  }
}

