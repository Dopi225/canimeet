import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'

/**
 * Hook pour écouter les événements en temps réel via Server-Sent Events (SSE)
 * Met à jour automatiquement le cache React Query selon les événements reçus
 */
export function useRealtime() {
  const queryClient = useQueryClient()
  const { token, isAuthenticated } = useAuthStore()
  const eventSourceRef = useRef(null)
  const reconnectTimeoutRef = useRef(null)
  const reconnectAttemptsRef = useRef(0)
  const lastEventIdRef = useRef(null)
  const isConnectedRef = useRef(false)
  
  // Exposer l'état de connexion pour désactiver le polling
  useEffect(() => {
    // Mettre à jour la variable globale quand la connexion change
    const updateConnectionStatus = () => {
      window.__realtimeConnected = isConnectedRef.current
    }
    updateConnectionStatus()
    return () => {
      window.__realtimeConnected = false
    }
  }, [])

  useEffect(() => {
    if (!isAuthenticated || !token) {
      // Fermer la connexion si déconnecté
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      return
    }

    const connect = () => {
      // Fermer la connexion existante si elle existe
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
      }

      try {
        // Construire l'URL avec le token et le dernier ID d'événement
        const baseUrl = import.meta.env.VITE_API_URL || '/backend/public'
        let url = `${baseUrl}/api/realtime/events?token=${encodeURIComponent(token)}`
        
        // Ajouter le dernier ID d'événement si disponible
        if (lastEventIdRef.current) {
          url += `&lastEventId=${lastEventIdRef.current}`
        }

        // Créer la connexion EventSource avec authentification via query string
        // Note: EventSource ne supporte pas les headers personnalisés, donc on passe le token en query
        console.log('[Realtime] Connexion à:', url.replace(/token=[^&]+/, 'token=***'))
        const eventSource = new EventSource(url)
        eventSourceRef.current = eventSource

        eventSource.onopen = () => {
          console.log('[Realtime] Connexion établie avec succès')
          reconnectAttemptsRef.current = 0
          isConnectedRef.current = true
          window.__realtimeConnected = true
        }

        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)
            handleRealtimeEvent(data)
          } catch (error) {
            console.error('[Realtime] Erreur lors du parsing de l\'événement:', error)
          }
        }

        // Gérer les événements typés
        eventSource.addEventListener('connected', (event) => {
          console.log('[Realtime] Connecté:', event.data)
        })

        eventSource.addEventListener('match_created', (event) => {
          const data = JSON.parse(event.data)
          handleMatchCreated(data)
        })

        eventSource.addEventListener('match_deleted', (event) => {
          const data = JSON.parse(event.data)
          handleMatchDeleted(data)
        })

        eventSource.addEventListener('conversation_created', (event) => {
          const data = JSON.parse(event.data)
          handleConversationCreated(data)
        })

        eventSource.addEventListener('conversation_deleted', (event) => {
          const data = JSON.parse(event.data)
          handleConversationDeleted(data)
        })

        eventSource.addEventListener('message_sent', (event) => {
          const data = JSON.parse(event.data)
          handleMessageSent(data)
        })

        eventSource.addEventListener('notification_created', (event) => {
          const data = JSON.parse(event.data)
          handleNotificationCreated(data)
        })

        eventSource.addEventListener('notification_updated', (event) => {
          const data = JSON.parse(event.data)
          handleNotificationUpdated(data)
        })

        eventSource.addEventListener('user_blocked', (event) => {
          const data = JSON.parse(event.data)
          handleUserBlocked(data)
        })

        eventSource.addEventListener('user_unblocked', (event) => {
          const data = JSON.parse(event.data)
          handleUserUnblocked(data)
        })

        eventSource.addEventListener('report_created', (event) => {
          const data = JSON.parse(event.data)
          handleReportCreated(data)
        })

        eventSource.addEventListener('pet_updated', (event) => {
          const data = JSON.parse(event.data)
          handlePetUpdated(data)
        })

        eventSource.addEventListener('profile_updated', (event) => {
          const data = JSON.parse(event.data)
          handleProfileUpdated(data)
        })

        eventSource.addEventListener('activity_created', (event) => {
          const data = JSON.parse(event.data)
          handleActivityCreated(data)
        })

        eventSource.addEventListener('activity_updated', (event) => {
          const data = JSON.parse(event.data)
          handleActivityUpdated(data)
        })

        eventSource.addEventListener('activity_deleted', (event) => {
          const data = JSON.parse(event.data)
          handleActivityDeleted(data)
        })

        eventSource.addEventListener('activity_joined', (event) => {
          const data = JSON.parse(event.data)
          handleActivityJoined(data)
        })

        eventSource.addEventListener('activity_left', (event) => {
          const data = JSON.parse(event.data)
          handleActivityLeft(data)
        })

        eventSource.addEventListener('pet_created', (event) => {
          const data = JSON.parse(event.data)
          handlePetCreated(data)
        })

        eventSource.addEventListener('pet_deleted', (event) => {
          const data = JSON.parse(event.data)
          handlePetDeleted(data)
        })

        eventSource.addEventListener('like_created', (event) => {
          const data = JSON.parse(event.data)
          handleLikeCreated(data)
        })

        eventSource.addEventListener('like_sent', (event) => {
          const data = JSON.parse(event.data)
          handleLikeSent(data)
        })

        eventSource.onerror = (error) => {
          console.error('[Realtime] Erreur de connexion:', error)
          isConnectedRef.current = false
          window.__realtimeConnected = false
          eventSource.close()
          eventSourceRef.current = null

          // Reconnexion avec backoff exponentiel
          const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 30000)
          reconnectAttemptsRef.current++
          
          reconnectTimeoutRef.current = setTimeout(() => {
            if (isAuthenticated && token) {
              connect()
            }
          }, delay)
        }

        // Stocker le dernier ID d'événement
        eventSource.addEventListener('message', (event) => {
          if (event.lastEventId) {
            lastEventIdRef.current = event.lastEventId
          }
        })

      } catch (error) {
        console.error('[Realtime] Erreur lors de la création de la connexion:', error)
      }
    }

    // Fonctions de gestion des événements
    const handleRealtimeEvent = (data) => {
      // Événement générique
      if (data.type) {
        switch (data.type) {
          case 'match_created':
            handleMatchCreated(data)
            break
          case 'match_deleted':
            handleMatchDeleted(data)
            break
          case 'conversation_deleted':
            handleConversationDeleted(data)
            break
          case 'message_sent':
            handleMessageSent(data)
            break
          case 'notification_created':
            handleNotificationCreated(data)
            break
          case 'user_blocked':
            handleUserBlocked(data)
            break
          case 'report_created':
            handleReportCreated(data)
            break
          case 'activity_created':
            handleActivityCreated(data)
            break
          case 'activity_updated':
            handleActivityUpdated(data)
            break
          case 'activity_deleted':
            handleActivityDeleted(data)
            break
          case 'activity_joined':
            handleActivityJoined(data)
            break
          case 'activity_left':
            handleActivityLeft(data)
            break
          case 'pet_created':
            handlePetCreated(data)
            break
          case 'pet_deleted':
            handlePetDeleted(data)
            break
          case 'pet_updated':
            handlePetUpdated(data)
            break
          case 'profile_updated':
            handleProfileUpdated(data)
            break
          case 'like_created':
            handleLikeCreated(data)
            break
          case 'like_sent':
            handleLikeSent(data)
            break
        }
      }
    }

    const handleMatchCreated = (data) => {
      // CRITIQUE : Mettre à jour optimistement le cache si on a les données du match
      if (data?.match) {
        queryClient.setQueryData(['matches'], (oldData) => {
          if (!oldData?.data) return oldData
          // Vérifier si le match n'existe pas déjà
          const exists = oldData.data.some(m => m.id === data.match.id)
          if (exists) return oldData
          return {
            ...oldData,
            data: [data.match, ...oldData.data]
          }
        })
      }
      
      // CRITIQUE : Invalider et refetch immédiatement une seule fois
      // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
      queryClient.invalidateQueries({ queryKey: ['likes'] })
      
      // Refetch immédiat une seule fois pour synchroniser avec la base de données
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['sent-likes'], exact: false })
    }

    const handleMatchDeleted = (data) => {
      // Supprimer le match du cache immédiatement
      queryClient.setQueriesData(
        { queryKey: ['matches'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.filter(m => m.id !== data.match_id)
          }
        }
      )
      
      // Invalider et refetch immédiatement une seule fois
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
    }

    const handleConversationCreated = () => {
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
    }

    const handleConversationDeleted = (data) => {
      // Supprimer la conversation du cache
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(c => c.id !== data.conversation_id)
        }
      })
      // Invalider aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', data.conversation_id] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
    }

    const handleMessageSent = (data) => {
      // Mettre à jour optimistement les messages
      if (data.conversation_id) {
        queryClient.setQueryData(['messages', data.conversation_id], (oldData) => {
          if (!oldData) return oldData
          
          // Vérifier si le message existe déjà
          const exists = oldData.data?.some(msg => msg.id === data.message?.id)
          if (exists) return oldData
          
          return {
            ...oldData,
            data: [...(oldData.data || []), data.message]
          }
        })
        
        // Invalider pour synchronisation complète
        queryClient.invalidateQueries({ queryKey: ['messages', data.conversation_id] })
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
      }
    }

    const handleNotificationCreated = (data) => {
      // Ajouter la notification au cache
      queryClient.setQueryData(['notifications'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: [data.notification, ...oldData.data]
        }
      })
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] })
    }

    const handleNotificationUpdated = (data) => {
      // Mise à jour optimiste : si toutes les notifications sont marquées comme lues
      if (data.all_read) {
        queryClient.setQueryData(['notifications'], (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(n => ({ ...n, is_read: true }))
          }
        })
        queryClient.setQueryData(['notifications-unread-count'], () => ({
          data: { unread_count: 0 }
        }))
      } else if (data.notification_id) {
        // Mise à jour optimiste pour une notification spécifique
        queryClient.setQueryData(['notifications'], (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(n => 
              n.id === data.notification_id ? { ...n, is_read: true } : n
            )
          }
        })
        // Mettre à jour le compteur
        queryClient.setQueryData(['notifications-unread-count'], (oldData) => {
          const currentCount = oldData?.data?.unread_count || 0
          return {
            data: { unread_count: Math.max(0, currentCount - 1) }
          }
        })
      }
      
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] })
      queryClient.refetchQueries({ queryKey: ['notifications'], exact: false })
      queryClient.refetchQueries({ queryKey: ['notifications-unread-count'], exact: false })
    }

    const handleUserBlocked = () => {
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      // Refetch immédiat pour toutes les variantes
      queryClient.refetchQueries({ queryKey: ['blocks'], exact: false })
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
    }

    const handleUserUnblocked = () => {
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      // Refetch immédiat pour toutes les variantes
      queryClient.refetchQueries({ queryKey: ['blocks'], exact: false })
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
    }

    const handleReportCreated = () => {
      // Invalider les queries car un signalement peut affecter matches/conversations
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
    }

    const handlePetUpdated = (data) => {
      if (data.pet_id) {
        // Mise à jour optimiste du pet dans le cache
        if (data.pet) {
          queryClient.setQueryData(['pet', data.pet_id], (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: { ...oldData.data, ...data.pet }
            }
          })
          queryClient.setQueryData(['pets'], (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: oldData.data.map(p => 
                p.id === data.pet_id ? { ...p, ...data.pet } : p
              )
            }
          })
        }
        queryClient.invalidateQueries({ queryKey: ['pet', data.pet_id] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      }
    }

    const handleProfileUpdated = (data) => {
      // Mise à jour optimiste du profil
      if (data.user) {
        queryClient.setQueryData(['profile'], (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: { ...oldData.data, ...data.user }
          }
        })
      }
      queryClient.invalidateQueries({ queryKey: ['user-profile'] })
      queryClient.invalidateQueries({ queryKey: ['user-settings'] })
      queryClient.invalidateQueries({ queryKey: ['profile'] })
    }

    const handleActivityCreated = (data) => {
      // Ajouter la nouvelle activité au cache immédiatement
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: [data.activity, ...oldData.data]
        }
      })
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
    }

    const handleActivityUpdated = (data) => {
      // Mettre à jour l'activité dans le cache immédiatement
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(a => 
            a.id === data.activity_id ? { ...a, ...data.activity } : a
          )
        }
      })
      queryClient.setQueryData(['activity', data.activity_id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data.activity }
        }
      })
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', data.activity_id] })
      // Forcer le refetch pour temps réel - toutes les variantes de queryKey
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['activity', data.activity_id] })
    }

    const handleActivityDeleted = (data) => {
      // Retirer l'activité du cache immédiatement
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(a => a.id !== data.activity_id)
        }
      })
      queryClient.removeQueries({ queryKey: ['activity', data.activity_id] })
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      // Forcer le refetch pour temps réel - toutes les variantes de queryKey
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
    }

    const handleActivityJoined = (data) => {
      // CRITIQUE : Gérer le cas où un participant existe déjà avec status 'cancelled' - on le réactive
      const updateActivity = (a) => {
        if (a.id === data.activity_id) {
          const participants = a.participants || []
          // Chercher si le participant existe déjà (peu importe le statut)
          const existingParticipant = participants.find(
            p => p.user_id === data.user_id && p.pet_id === data.pet_id
          )
          
          let updatedParticipants = [...participants]
          
          if (existingParticipant) {
            // Si le participant existe déjà avec status 'accepted', ne rien faire
            if (existingParticipant.status === 'accepted') {
              return a
            }
            // Si le participant existe avec status 'cancelled', le réactiver
            updatedParticipants = updatedParticipants.map(p => 
              (p.user_id === data.user_id && p.pet_id === data.pet_id)
                ? { ...data.participant, user_id: data.user_id, pet_id: data.pet_id, status: 'accepted' }
                : p
            )
          } else {
            // Ajouter un nouveau participant
            updatedParticipants = [...updatedParticipants, {
              ...data.participant,
              user_id: data.user_id,
              pet_id: data.pet_id,
              status: 'accepted'
            }]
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
      queryClient.setQueryData(['activity', data.activity_id], (oldData) => {
        if (!oldData?.data) return oldData
        const participants = oldData.data.participants || []
        
        // Chercher si le participant existe déjà (peu importe le statut)
        const existingParticipant = participants.find(
          p => p.user_id === data.user_id && p.pet_id === data.pet_id
        )
        
        let updatedParticipants = [...participants]
        
        if (existingParticipant) {
          // Si le participant existe déjà avec status 'accepted', ne rien faire
          if (existingParticipant.status === 'accepted') {
            return oldData
          }
          // Si le participant existe avec status 'cancelled', le réactiver
          updatedParticipants = updatedParticipants.map(p => 
            (p.user_id === data.user_id && p.pet_id === data.pet_id)
              ? { ...data.participant, user_id: data.user_id, pet_id: data.pet_id, status: 'accepted' }
              : p
          )
        } else {
          // Ajouter un nouveau participant
          updatedParticipants = [...updatedParticipants, {
            ...data.participant,
            user_id: data.user_id,
            pet_id: data.pet_id,
            status: 'accepted'
          }]
        }
        
        // Calculer le nombre de participants acceptés
        const acceptedCount = updatedParticipants.filter(p => p.status === 'accepted').length
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: acceptedCount,
            participants: updatedParticipants,
            // CRITIQUE : Mettre à jour conversation_id si une conversation a été créée
            conversation_id: data.conversation_id || oldData.data.conversation_id
          }
        }
      })
      // CRITIQUE : Invalider et refetch immédiatement pour toutes les vues
      // Toujours montrer les données actualisées, actuelles dans la base de données et réelles
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', data.activity_id] })
      
      // Forcer le refetch pour temps réel - toutes les variantes de queryKey
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['activity', data.activity_id] })
    }

    const handleActivityLeft = (data) => {
      // CRITIQUE : Mettre à jour le statut du participant à 'cancelled' au lieu de simplement le retirer
      // Cela garantit que les données sont cohérentes avec la base de données
      const updateActivity = (a) => {
        if (a.id === data.activity_id) {
          // Mettre à jour le statut du participant à 'cancelled'
          const updatedParticipants = (a.participants || []).map(p => 
            (p.user_id === data.user_id && p.pet_id === data.pet_id && p.status === 'accepted')
              ? { ...p, status: 'cancelled' }
              : p
          )
          // Calculer le nombre de participants acceptés
          const acceptedCount = updatedParticipants.filter(p => p.status === 'accepted').length
          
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
      queryClient.setQueryData(['activity', data.activity_id], (oldData) => {
        if (!oldData?.data) return oldData
        
        // Mettre à jour le statut du participant à 'cancelled'
        const updatedParticipants = (oldData.data.participants || []).map(p => 
          (p.user_id === data.user_id && p.pet_id === data.pet_id && p.status === 'accepted')
            ? { ...p, status: 'cancelled' }
            : p
        )
        
        // Calculer le nombre de participants acceptés
        const acceptedCount = updatedParticipants.filter(p => p.status === 'accepted').length
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            participants_count: Math.max(0, acceptedCount),
            participants: updatedParticipants,
            // Retirer la conversation_id si elle existe
            conversation_id: null
          }
        }
      })
      
      // CRITIQUE : Invalider et refetch immédiatement pour synchroniser avec la base de données
      queryClient.invalidateQueries({ queryKey: ['activity', data.activity_id] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activity', data.activity_id] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      
      // CRITIQUE : Supprimer immédiatement la conversation de la liste des conversations
      // Utiliser setQueriesData pour mettre à jour toutes les variantes de queryKey
      queryClient.setQueriesData(
        { queryKey: ['conversations'], exact: false },
        (oldData) => {
          if (!oldData) return oldData
          
          const filterConversation = (c) => {
            // Retirer les conversations d'activité où l'utilisateur est participant et l'activité correspond
            if (c.conversation_type === 'activity' && c.activity_id === data.activity_id) {
              // Si l'utilisateur qui quitte est le participant, retirer la conversation
              if (c.participant_user_id === data.user_id) {
                return false
              }
            }
            // Aussi retirer par conversation_id si disponible
            if (data.conversation_id && c.id === data.conversation_id) {
              return false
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
      
      // Supprimer aussi les messages de cette conversation si on connaît l'ID
      if (data.conversation_id) {
        queryClient.removeQueries({ queryKey: ['messages', data.conversation_id] })
      }
      
      // Invalider et refetch immédiatement une seule fois
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', data.activity_id] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      queryClient.refetchQueries({ queryKey: ['activity', data.activity_id] })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
    }

    const handlePetCreated = (data) => {
      // Ajouter le nouveau pet au cache
      queryClient.setQueryData(['pets'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: [data.pet, ...oldData.data]
        }
      })
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
    }

    const handlePetDeleted = (data) => {
      // Retirer le pet du cache
      queryClient.setQueryData(['pets'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(p => p.id !== data.pet_id)
        }
      })
      queryClient.removeQueries({ queryKey: ['pet', data.pet_id] })
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
    }

    const handleLikeCreated = (data) => {
      // CRITIQUE : Mettre à jour immédiatement les likes reçus
      // Si on a reçu un like, cela peut créer un match
      if (data?.is_liked) {
        // Invalider et refetch immédiatement pour synchroniser avec la base de données
        queryClient.invalidateQueries({ queryKey: ['likes'] })
        queryClient.invalidateQueries({ queryKey: ['matches'] })
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
        
        // Refetch immédiat pour toutes les variantes
        queryClient.refetchQueries({ queryKey: ['likes'], exact: false })
        queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
        queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
        queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
      }
    }

    const handleLikeSent = (data) => {
      // CRITIQUE : Mettre à jour optimistement les matches potentiels
      // Le profil liké/passé ne devrait plus apparaître dans les suggestions
      queryClient.setQueriesData(
        { queryKey: ['potential-matches'], exact: false },
        (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          // CRITIQUE : Retirer le profil qui vient d'être liké/passé (double vérification)
          const filteredPets = petsList.filter(pet => pet.id !== data.to_pet_id)
          
          if (oldData.data?.data) {
            return {
              ...oldData,
              data: {
                data: filteredPets,
                metadata: oldData.data.metadata || { total_found: filteredPets.length }
              }
            }
          } else {
            return {
              ...oldData,
              data: filteredPets,
              metadata: oldData.metadata || { total_found: filteredPets.length }
            }
          }
        }
      )
      
      // CRITIQUE : Si c'est un like (pas un pass), mettre à jour les sent-likes immédiatement
      if (data?.is_liked !== false) {
        queryClient.setQueryData(['sent-likes'], (oldData) => {
          if (!oldData?.data) {
            oldData = { data: [] }
          }
          
          // Vérifier si le like n'existe pas déjà
          const exists = oldData.data.some(like => like.pet_id === data.to_pet_id)
          if (exists) return oldData
          
          // Ajouter le like temporairement (sera remplacé par les vraies données après refetch)
          const newLike = {
            id: data.like_id || Date.now(),
            pet_id: data.to_pet_id,
            created_at: new Date().toISOString()
          }
          return {
            ...oldData,
            data: [newLike, ...oldData.data]
          }
        })
      }
      
      // CRITIQUE : Invalider et refetch immédiatement une seule fois pour synchroniser avec la base de données
      queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      
      // Refetch immédiat pour toutes les variantes - synchronisation rapide avec la base de données
      queryClient.refetchQueries({ queryKey: ['sent-likes'], exact: false })
      queryClient.refetchQueries({ queryKey: ['matches'], exact: false })
      queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
      queryClient.refetchQueries({ queryKey: ['potential-matches'], exact: false })
    }

    // Connecter au démarrage
    connect()

    // Nettoyage
    return () => {
      isConnectedRef.current = false
      window.__realtimeConnected = false
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
    }
  }, [isAuthenticated, token, queryClient])
}

