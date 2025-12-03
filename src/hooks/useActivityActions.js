import { useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'

/**
 * Hook global pour gérer les actions sur les activités (participer/annuler)
 * Permet de participer ou annuler une participation depuis n'importe où dans l'app
 */
export function useActivityActions() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const navigate = useNavigate()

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
      
      // Mise à jour optimiste : incrémenter le nombre de participants et ajouter l'utilisateur
      const currentUserId = user?.id
      const selectedPet = myPets.find(p => p.id === petId)
      
      // Mettre à jour toutes les variantes de queryKey pour les activités
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(a => {
              if (a.id === activityId) {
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
                  // Créer un nouveau participant temporaire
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
                
                return {
                  ...a,
                  participants_count: acceptedCount,
                  participants: updatedParticipants
                }
              }
              return a
            })
          }
        }
      )
      
      // Mettre à jour l'activité spécifique
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        
        // CRITIQUE : Vérifier si l'utilisateur n'est pas déjà dans la liste avec status 'accepted'
        // Mais aussi vérifier s'il y a un participant avec status 'cancelled' qu'on doit réactiver
        const existingParticipant = (oldData.data.participants || []).find(
          p => p.user_id === currentUserId && p.pet_id === petId
        )
        
        // Si déjà participant avec status 'accepted', ne rien faire
        if (existingParticipant && existingParticipant.status === 'accepted') {
          return oldData
        }
        
        // Si participant existe avec status 'cancelled', le mettre à jour à 'accepted'
        let updatedParticipants = [...(oldData.data.participants || [])]
        if (existingParticipant && existingParticipant.status === 'cancelled') {
          updatedParticipants = updatedParticipants.map(p => 
            (p.user_id === currentUserId && p.pet_id === petId)
              ? { ...p, status: 'accepted' }
              : p
          )
        } else {
          // Créer un nouveau participant temporaire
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
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: acceptedCount,
            participants: updatedParticipants
          }
        }
      })
      
      return { previousActivities, previousActivity }
    },
    onSuccess: async (response, variables) => {
      toast.success('Participation enregistrée avec succès !')
      
      // CRITIQUE : Invalider immédiatement toutes les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', variables.activityId] })
      
      // CRITIQUE : Forcer un refetch immédiat pour synchroniser avec la base de données
      // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false }),
        queryClient.refetchQueries({ queryKey: ['activities'], exact: false }),
        queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
      ])
      
      // CRITIQUE : Si une conversation a été créée, proposer d'ouvrir la conversation
      if (response.data?.conversation_id) {
        toast.success('Une conversation a été créée !', {
          duration: 3000,
          action: {
            label: 'Ouvrir',
            onClick: () => navigate(`/chat/${response.data.conversation_id}?type=activity`)
          }
        })
      }
      
      // CRITIQUE : Forcer un deuxième refetch après un court délai pour s'assurer que les données sont bien synchronisées
      // Cela garantit que même si on reste sur la page, les données sont à jour
      setTimeout(async () => {
        await queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
        await queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      }, 300)
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', variables.activityId], context.previousActivity)
      }
      
      // CRITIQUE : Invalider les queries pour forcer un refetch et avoir les vraies données
      queryClient.invalidateQueries({ queryKey: ['activity', variables.activityId] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      
      const errorMessage = error.response?.data?.error || 'Erreur lors de la participation'
      toast.error(errorMessage)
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
      
      const currentUserId = user?.id
      
      // Récupérer l'ID de la conversation à supprimer (si elle existe)
      const activityData = queryClient.getQueryData(['activity', activityId])
      const conversationId = activityData?.data?.conversation_id || null
      
      // Mise à jour optimiste : décrémenter le nombre de participants et retirer l'utilisateur
      // CRITIQUE : Retirer le participant avec status 'accepted' et mettre à jour le count
      const updateActivity = (a) => {
        if (a.id === activityId) {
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
          
          return {
            ...a,
            participants_count: Math.max(0, acceptedCount),
            participants: updatedParticipants,
            conversation_id: null
          }
        }
        return a
      }
      
      // Mettre à jour toutes les variantes de queryKey pour les activités
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(updateActivity)
          }
        }
      )
      
      // Mettre à jour l'activité spécifique
      // CRITIQUE : Mettre à jour le statut du participant à 'cancelled' et recalculer le count
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        
        // Mettre à jour le statut du participant à 'cancelled'
        const updatedParticipants = (oldData.data.participants || []).map(p => 
          (p.user_id === currentUserId && p.pet_id === petId && p.status === 'accepted')
            ? { ...p, status: 'cancelled' }
            : p
        )
        
        // Calculer le nombre de participants acceptés (sans celui qui vient d'annuler)
        const acceptedCount = updatedParticipants.filter(p => p.status === 'accepted').length
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: Math.max(0, acceptedCount),
            participants: updatedParticipants,
            conversation_id: null
          }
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
      toast.success('Participation annulée')
      
      // CRITIQUE : Invalider immédiatement toutes les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', variables.activityId] })
      
      // CRITIQUE : Forcer un refetch immédiat pour synchroniser avec la base de données
      // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false }),
        queryClient.refetchQueries({ queryKey: ['activities'], exact: false }),
        queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
      ])
      
      // CRITIQUE : Forcer un deuxième refetch après un court délai pour s'assurer que les données sont bien synchronisées
      // Cela garantit que même si on revient rapidement sur la page, les données sont à jour
      setTimeout(async () => {
        await queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
        await queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      }, 300)
    },
    onError: (error, variables, context) => {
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
      
      const errorMessage = error.response?.data?.error || 'Erreur lors de l\'annulation'
      toast.error(errorMessage)
    },
  })

  return {
    joinActivity: joinMutation.mutate,
    leaveActivity: leaveMutation.mutate,
    isJoining: joinMutation.isPending,
    isLeaving: leaveMutation.isPending,
  }
}

