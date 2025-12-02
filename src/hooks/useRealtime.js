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
    window.__realtimeConnected = isConnectedRef.current
    return () => {
      window.__realtimeConnected = false
    }
  }, [isConnectedRef.current])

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
        const eventSource = new EventSource(url)
        eventSourceRef.current = eventSource

        eventSource.onopen = () => {
          console.log('[Realtime] Connexion établie')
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
        }
      }
    }

    const handleMatchCreated = (data) => {
      // Invalider les queries de matches et conversations
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
    }

    const handleMatchDeleted = (data) => {
      // Supprimer le match du cache
      queryClient.setQueryData(['matches'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(m => m.id !== data.match_id)
        }
      })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
    }

    const handleConversationCreated = (data) => {
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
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
      queryClient.invalidateQueries({ queryKey: ['notifications'] })
      queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'] })
    }

    const handleUserBlocked = (data) => {
      // Invalider toutes les queries liées
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['pets'] })
    }

    const handleUserUnblocked = (data) => {
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
    }

    const handleReportCreated = (data) => {
      // Invalider les queries car un signalement peut affecter matches/conversations
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
    }

    const handlePetUpdated = (data) => {
      if (data.pet_id) {
        queryClient.invalidateQueries({ queryKey: ['pet', data.pet_id] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
      }
    }

    const handleProfileUpdated = (data) => {
      queryClient.invalidateQueries({ queryKey: ['user-profile'] })
      queryClient.invalidateQueries({ queryKey: ['user-settings'] })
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

