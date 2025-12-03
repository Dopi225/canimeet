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
                // Vérifier si l'utilisateur n'est pas déjà dans la liste
                const alreadyParticipating = (a.participants || []).some(
                  p => p.user_id === currentUserId && p.status === 'accepted'
                )
                
                if (alreadyParticipating) return a
                
                // Créer un participant temporaire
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
                
                return {
                  ...a,
                  participants_count: (a.participants_count || 0) + 1,
                  participants: [...(a.participants || []), newParticipant]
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
        
        // Vérifier si l'utilisateur n'est pas déjà dans la liste
        const alreadyParticipating = (oldData.data.participants || []).some(
          p => p.user_id === currentUserId && p.status === 'accepted'
        )
        
        if (alreadyParticipating) return oldData
        
        // Créer un participant temporaire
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
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: (oldData.data.participants_count || 0) + 1,
            participants: [...(oldData.data.participants || []), newParticipant]
          }
        }
      })
      
      return { previousActivities, previousActivity }
    },
    onSuccess: (response, variables) => {
      toast.success('Participation enregistrée avec succès !')
      
      // CRITIQUE : Si une conversation a été créée, forcer un refetch immédiat des conversations
      if (response.data?.conversation_id) {
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
        
        // Proposer d'ouvrir la conversation
        toast.success('Une conversation a été créée !', {
          duration: 3000,
          action: {
            label: 'Ouvrir',
            onClick: () => navigate(`/chat/${response.data.conversation_id}?type=activity`)
          }
        })
      } else {
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      }
      
      // CRITIQUE : Invalider et refetch l'activité pour s'assurer que conversation_id est à jour partout
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', variables.activityId] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', variables.activityId], context.previousActivity)
      }
      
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
      const updateActivity = (a) => {
        if (a.id === activityId) {
          const filteredParticipants = (a.participants || []).filter(
            p => !(p.user_id === currentUserId && p.pet_id === petId && p.status === 'accepted')
          )
          return {
            ...a,
            participants_count: Math.max(0, filteredParticipants.length),
            participants: filteredParticipants,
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
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        const filteredParticipants = (oldData.data.participants || []).filter(
          p => !(p.user_id === currentUserId && p.pet_id === petId && p.status === 'accepted')
        )
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: Math.max(0, filteredParticipants.length),
            participants: filteredParticipants,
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
    onSuccess: (response, variables) => {
      toast.success('Participation annulée')
      
      // Invalider et refetch immédiatement une seule fois
      queryClient.invalidateQueries({ queryKey: ['activity', variables.activityId] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.refetchQueries({ queryKey: ['activity', variables.activityId] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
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

