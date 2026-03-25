import { useEffect, useRef, useMemo, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authStore'
// 🔥 FIX BOUCLE : Ne plus importer syncAllWalkQueries pour éviter les boucles infinies
// L'invalidation directe suffit pour synchroniser les queries actives
import logger from '@/lib/logger.js'
import { debounce } from '@/lib/utils.js'
import { PHASE_1 } from '@/config/phase1'
import { realtimeSseDisabled } from '@/config/env.js'
import { safeDispatchEvent } from '@/utils/eventLoopProtection'

// Cache setup pour éviter 2x POST /realtime/setup (Strict Mode / double mount) et réduire la charge
let _lastSetupToken = null
let _lastSetupTime = 0
const SETUP_CACHE_MS = 30000

/**
 * Hook pour écouter les événements en temps réel via Server-Sent Events (SSE)
 * Met à jour automatiquement le cache React Query selon les événements reçus
 */
export function useRealtime() {
  const queryClient = useQueryClient()
  const { token, isAuthenticated, user } = useAuthStore()
  const eventSourceRef = useRef(null)
  const reconnectTimeoutRef = useRef(null)
  const reconnectAttemptsRef = useRef(0)
  const lastEventIdRef = useRef(null)
  const seenEventIdsRef = useRef({ order: [], set: new Set() })
  const lastLikeSyncRef = useRef({ key: null, at: 0 })
  const isConnectedRef = useRef(false)
  const refetchTimeoutRef = useRef(null)
  /** Timestamp de l'établissement de la connexion SSE (pour traiter "interrupted while loading" en log debug) */
  const connectionOpenedAtRef = useRef(null)

  const publishConnectionState = useCallback((connected) => {
    if (isConnectedRef.current === connected) return
    isConnectedRef.current = connected
    if (typeof window === 'undefined') return
    window.__realtimeConnected = connected
    try {
      window.dispatchEvent(new CustomEvent('realtime-connection-change', {
        detail: { connected }
      }))
    } catch {
      // noop
    }
  }, [])

  const lastEventIdStorageKey = useMemo(() => {
    const userId = user?.id ?? 'anonymous'
    return `realtime:lastEventId:${userId}`
  }, [user?.id])
  
  // Debounced refetch pour éviter les race conditions
  // Utiliser useMemo pour éviter les warnings de dépendances
  const debouncedRefetchActivity = useMemo(
    () => debounce(async (activityId) => {
      if (activityId) {
        await Promise.all([
          queryClient.refetchQueries({ queryKey: ['activity', activityId] }),
          queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
        ])
      }
    }, 2000),
    [queryClient]
  )

  // Debounced invalidation conversations : évite la rafale de GET /api/conversations quand plusieurs événements SSE arrivent en rafale
  const debouncedInvalidateConversations = useMemo(
    () => debounce(() => {
      debouncedInvalidateConversations()
    }, 1800),
    [queryClient]
  )
  
  // Exposer l'état de connexion pour désactiver le polling 
  useEffect(() => {
    // Mettre à jour la variable globale quand la connexion change
    const updateConnectionStatus = () => {
      publishConnectionState(isConnectedRef.current)
    }
    updateConnectionStatus()
    return () => {
      publishConnectionState(false)
    }
  }, [publishConnectionState])

  useEffect(() => {
    if (!isAuthenticated || !token) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      publishConnectionState(false)
      _lastSetupToken = null
      _lastSetupTime = 0
      lastEventIdRef.current = null
      seenEventIdsRef.current = { order: [], set: new Set() }
      return
    }

    // Option env : désactiver complètement la connexion SSE (utile en dev si peu de workers PHP)
    if (realtimeSseDisabled) {
      logger.debug('[Realtime] SSE désactivé via VITE_DISABLE_REALTIME_SSE')
      return
    }

    // 🔥 OPTIMISATION PERFORMANCE : Délayer la connexion SSE pour ne pas bloquer le chargement initial
    // Attendre que l'app soit chargée avant de se connecter
    let connectTimeout
    const connect = async () => {
      // Fermer la connexion existante si elle existe
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
      }

      try {
        // Construire l'URL avec le dernier ID d'événement uniquement
        // Le token sera envoyé automatiquement via cookie HTTP-only (sécurisé)
        // En développement, utiliser /api pour passer par le proxy Vite (comme axios)
        // En production, utiliser l'URL relative pour éviter les problèmes CORS
        // 🔥 FIX : Détection robuste du mode développement
        // Vérifier directement l'URL actuelle pour être sûr
        const isLocalhost = window.location.hostname === 'localhost' || 
                           window.location.hostname === '127.0.0.1' ||
                           window.location.port === '5173'
        const isDevelopment = import.meta.env.DEV || 
                              import.meta.env.MODE === 'development' || 
                              isLocalhost
        
        // 🔥 FIX : Toujours utiliser /api en développement (comme axios), sauf si VITE_API_URL est explicitement défini
        // Forcer /api si on est sur localhost:5173 (serveur Vite)
        let baseUrl = import.meta.env.VITE_API_URL
        if (!baseUrl) {
          if (isLocalhost || isDevelopment) {
            baseUrl = '/api' // 🔥 FORCER /api en développement pour utiliser le proxy Vite
          } else {
            baseUrl = '/backend/public'
          }
        }
        
        // S'assurer que l'URL est relative en production pour les cookies
        const isProduction = import.meta.env.PROD || window.location.protocol === 'https:'
        const finalBaseUrl = isProduction && baseUrl.startsWith('http') 
          ? baseUrl.replace(/^https?:\/\/[^/]+/, '') 
          : baseUrl
        
        // 🔥 DEBUG : Logger l'URL pour diagnostiquer les problèmes
        logger.debug('[Realtime] Configuration URL:', {
          isDevelopment,
          VITE_API_URL: import.meta.env.VITE_API_URL,
          baseUrl,
          finalBaseUrl,
          hostname: window.location.hostname,
          port: window.location.port
        })
        
        // Initialiser lastEventId depuis localStorage si disponible (important pour les events typés)
        if (!lastEventIdRef.current) {
          try {
            const stored = localStorage.getItem(lastEventIdStorageKey)
            if (stored && /^\d+$/.test(stored)) {
              lastEventIdRef.current = stored
            }
          } catch {
            // ignore
          }
        }

        let url = `${finalBaseUrl}/realtime/events`
        
        // Ajouter le dernier ID d'événement si disponible
        if (lastEventIdRef.current) {
          url += `?lastEventId=${lastEventIdRef.current}`
        }

        // SÉCURITÉ : configurer le cookie HTTP-only (dédupliqué pour éviter 2x POST en double mount)
        const skipSetup = _lastSetupToken === token && (Date.now() - _lastSetupTime) < SETUP_CACHE_MS
        if (!skipSetup) {
          try {
            const setupUrl = `${finalBaseUrl}/realtime/setup`
            logger.debug('[Realtime] Tentative de connexion SSE setup:', setupUrl)
            const setupResponse = await fetch(setupUrl, {
              method: 'POST',
              credentials: 'include',
              headers: {
                'Authorization': `Bearer ${token}`,
                'Content-Type': 'application/json'
              }
            })
            if (!setupResponse.ok) {
              const errorData = await setupResponse.text()
              logger.warn('[Realtime] Erreur lors de la configuration SSE:', { status: setupResponse.status, error: errorData })
              throw new Error(`SSE setup failed: ${setupResponse.status}`)
            }
            _lastSetupToken = token
            _lastSetupTime = Date.now()
            logger.debug('[Realtime] Cookie SSE configuré avec succès')
          } catch (err) {
            logger.error('[Realtime] Erreur lors de la configuration SSE:', err)
            throw err
          }
        } else {
          logger.debug('[Realtime] Réutilisation du setup récent, skip POST /realtime/setup')
        }

        // Créer la connexion EventSource après avoir configuré le cookie
        // Le cookie HTTP-only sera automatiquement envoyé par le navigateur
        // Plus sécurisé que de passer le token dans l'URL
        logger.debug('[Realtime] Connexion à:', url)
        
        // Note: EventSource envoie automatiquement les cookies si on est sur le même domaine
        // Pas besoin de withCredentials (non supporté par EventSource natif)
        const eventSource = new EventSource(url)
        eventSourceRef.current = eventSource

        const rememberEventId = (evt) => {
          const id = evt?.lastEventId
          if (!id) return
          lastEventIdRef.current = id
          try {
            localStorage.setItem(lastEventIdStorageKey, String(id))
          } catch {
            // ignore
          }

          // Déduplication intra-session (évite de re-traiter des événements lors des reconnexions rapides)
          const state = seenEventIdsRef.current
          if (!state?.set || !state?.order) return
          if (!state.set.has(id)) {
            state.set.add(id)
            state.order.push(id)
            if (state.order.length > 500) {
              const removed = state.order.shift()
              if (removed) state.set.delete(removed)
            }
          }
        }

        const alreadySeen = (evt) => {
          const id = evt?.lastEventId
          if (!id) return false
          return seenEventIdsRef.current?.set?.has(id) === true
        }

        eventSource.onopen = () => {
          connectionOpenedAtRef.current = Date.now()
          logger.log('[Realtime] Connexion établie avec succès')
          reconnectAttemptsRef.current = 0
          publishConnectionState(true)
        }

        eventSource.onmessage = (event) => {
          try {
            if (alreadySeen(event)) return
            rememberEventId(event)

            if (!event.data) {
              logger.warn('[Realtime] Événement sans données reçu')
              return
            }
            
            // Gérer les erreurs SSE qui arrivent comme des messages
            if (event.data.startsWith('data: ')) {
              const jsonData = event.data.substring(6) // Enlever "data: "
              try {
                const parsed = JSON.parse(jsonData)
                if (parsed.error) {
                  logger.warn('[Realtime] Erreur SSE reçue:', parsed.error)
                  // Si c'est une erreur d'authentification, fermer la connexion
                  if (parsed.error.includes('Token') || parsed.error.includes('Invalid')) {
                    eventSource.close()
                    publishConnectionState(false)
                    return
                  }
                }
              } catch {
                // Ignorer les erreurs de parsing pour les messages SSE bruts
              }
            }
            
            // Parser les données JSON normalement
            let data
            try {
              data = JSON.parse(event.data)
            } catch (parseError) {
              // Si le parsing échoue, essayer de parser depuis "data: {...}"
              if (event.data.startsWith('data: ')) {
                const jsonStr = event.data.substring(6)
                data = JSON.parse(jsonStr)
              } else {
                throw parseError
              }
            }
            
            if (!data || typeof data !== 'object') {
              logger.warn('[Realtime] Données d\'événement invalides:', data)
              return
            }
            
            // Ignorer les messages d'erreur
            if (data.error) {
              logger.warn('[Realtime] Erreur dans l\'événement:', data.error)
              return
            }
            
            handleRealtimeEvent(data)
          } catch (error) {
            logger.error('[Realtime] Erreur lors du parsing de l\'événement:', error, {
              eventData: event.data?.substring(0, 200) // Logger les 200 premiers caractères pour debug
            })
            // Ne pas crasher l'app, juste logger l'erreur et continuer
          }
        }

        // Gérer les événements typés
        eventSource.addEventListener('connected', (event) => {
          try {
            if (alreadySeen(event)) return
            rememberEventId(event)
            const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
            logger.log('[Realtime] Connecté:', data)
          } catch {
            logger.log('[Realtime] Connecté')
          }
        })

        eventSource.addEventListener('match_created', (event) => {
          try {
            if (alreadySeen(event)) return
            rememberEventId(event)
            const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data
            handleMatchCreated(data)
          } catch (e) {
            logger.error('[Realtime] Erreur parsing match_created:', e)
          }
        })

        // Helper pour parser les événements de manière sécurisée
        const safeParseEvent = (event) => {
          try {
            if (alreadySeen(event)) return null
            rememberEventId(event)
            return typeof event.data === 'string' ? JSON.parse(event.data) : event.data
          } catch (e) {
            logger.error('[Realtime] Erreur parsing événement:', e, { data: event.data })
            return null
          }
        }

        eventSource.addEventListener('match_deleted', (event) => {
          const data = safeParseEvent(event)
          if (data) handleMatchDeleted(data)
        })

        eventSource.addEventListener('conversation_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handleConversationCreated(data)
        })

        eventSource.addEventListener('conversation_deleted', (event) => {
          const data = safeParseEvent(event)
          if (data) handleConversationDeleted(data)
        })

        eventSource.addEventListener('message_sent', (event) => {
          const data = safeParseEvent(event)
          if (data) handleMessageSent(data)
        })

        eventSource.addEventListener('messages_read', (event) => {
          const data = safeParseEvent(event)
          if (data) handleMessagesRead(data)
        })

        eventSource.addEventListener('typing_start', (event) => {
          const data = safeParseEvent(event)
          if (data) handleTyping(data, true)
        })

        eventSource.addEventListener('typing_stop', (event) => {
          const data = safeParseEvent(event)
          if (data) handleTyping(data, false) 
        })

        eventSource.addEventListener('notification_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handleNotificationCreated(data)
        })

        eventSource.addEventListener('notification_updated', (event) => {
          const data = safeParseEvent(event)
          if (data) handleNotificationUpdated(data)
        })

        eventSource.addEventListener('user_blocked', (event) => {
          const data = safeParseEvent(event)
          if (data) handleUserBlocked(data)
        })

        eventSource.addEventListener('user_unblocked', (event) => {
          const data = safeParseEvent(event)
          if (data) handleUserUnblocked(data)
        })

        eventSource.addEventListener('report_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handleReportCreated(data)
        })

        eventSource.addEventListener('pet_updated', (event) => {
          const data = safeParseEvent(event)
          if (data) handlePetUpdated(data)
        })

        eventSource.addEventListener('profile_updated', (event) => {
          const data = safeParseEvent(event)
          if (data) handleProfileUpdated(data)
        })

        eventSource.addEventListener('activity_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityCreated(data)
        })

        eventSource.addEventListener('activity_updated', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityUpdated(data)
        })

        eventSource.addEventListener('activity_deleted', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityDeleted(data)
        })

        // IMPORTANT : l'API backend émet aussi activity_cancelled
        // (la liste /activities exclut status='cancelled', donc on doit retirer du cache)
        eventSource.addEventListener('activity_cancelled', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityCancelled(data)
        })

        eventSource.addEventListener('activity_joined', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityJoined(data)
        })

        eventSource.addEventListener('activity_left', (event) => {
          const data = safeParseEvent(event)
          if (data) handleActivityLeft(data)
        })

        eventSource.addEventListener('pet_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handlePetCreated(data)
        })

        eventSource.addEventListener('pet_deleted', (event) => {
          const data = safeParseEvent(event)
          if (data) handlePetDeleted(data)
        })

        eventSource.addEventListener('like_created', (event) => {
          const data = safeParseEvent(event)
          if (data) handleLikeCreated(data)
        })

        eventSource.addEventListener('like_sent', (event) => {
          const data = safeParseEvent(event)
          if (data) handleLikeSent(data)
        })

        eventSource.onerror = () => {
          const readyState = eventSource.readyState
          // Interruption "while page was loading" ou navigation rapide : log en debug pour ne pas alarmer
          const openDuration = connectionOpenedAtRef.current != null ? Date.now() - connectionOpenedAtRef.current : 0
          const likelyPageLoadOrNavigation = openDuration < 15000 || readyState === EventSource.CLOSED

          if (readyState === EventSource.CONNECTING) {
            if (likelyPageLoadOrNavigation) {
              logger.debug('[Realtime] Connexion interrompue (CONNECTING), probablement navigation ou chargement de page')
            } else {
              logger.warn('[Realtime] Erreur lors de la connexion (CONNECTING)')
            }
          } else if (readyState === EventSource.OPEN) {
            if (likelyPageLoadOrNavigation) {
              logger.debug('[Realtime] Connexion interrompue (OPEN), probablement navigation ou chargement de page')
            } else {
              logger.warn('[Realtime] Erreur sur connexion ouverte (OPEN)')
            }
          } else if (readyState === EventSource.CLOSED) {
            if (likelyPageLoadOrNavigation) {
              logger.debug('[Realtime] Connexion fermée (CLOSED), reconnexion automatique prévue')
            } else {
              logger.log('[Realtime] Connexion fermée (CLOSED)')
            }
            if (!isAuthenticated || !token) {
              return
            }
          }
          
          publishConnectionState(false)
          
          // Fermer proprement la connexion
          if (eventSourceRef.current) {
            try {
              // Retirer tous les event listeners avant de fermer
              eventSourceRef.current.onopen = null
              eventSourceRef.current.onmessage = null
              eventSourceRef.current.onerror = null
              eventSourceRef.current.close()
            } catch (e) {
              // Ignorer les erreurs de fermeture
              logger.warn('[Realtime] Erreur lors de la fermeture:', e)
            }
            eventSourceRef.current = null
          }

          // Reconnexion avec backoff exponentiel (seulement si authentifié)
          // Limiter le nombre de tentatives pour éviter les reconnexions infinies
          if (isAuthenticated && token && reconnectAttemptsRef.current < 10) {
            const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 30000)
            reconnectAttemptsRef.current++
            
            logger.log(`[Realtime] Tentative de reconnexion ${reconnectAttemptsRef.current}/10 dans ${delay}ms`)
            
            // Nettoyer le timeout précédent s'il existe
            if (reconnectTimeoutRef.current) {
              clearTimeout(reconnectTimeoutRef.current)
            }
            
            reconnectTimeoutRef.current = setTimeout(() => {
              // Vérifier à nouveau l'état avant de reconnecter
              if (isAuthenticated && token && reconnectAttemptsRef.current < 10) {
                connect()
              } else {
                logger.warn('[Realtime] Trop de tentatives de reconnexion, arrêt')
                reconnectAttemptsRef.current = 0 // Réinitialiser après un délai
              }
            }, delay)
          } else if (reconnectAttemptsRef.current >= 10) {
            logger.error('[Realtime] Limite de tentatives de reconnexion atteinte (10)')
            // Réinitialiser après 5 minutes pour permettre une nouvelle tentative
            if (reconnectTimeoutRef.current) {
              clearTimeout(reconnectTimeoutRef.current)
            }
            reconnectTimeoutRef.current = setTimeout(() => {
              reconnectAttemptsRef.current = 0
              logger.log('[Realtime] Réinitialisation des tentatives de reconnexion')
              if (isAuthenticated && token) {
                connect()
              }
            }, 5 * 60 * 1000)
          }
        }
        // NOTE: le stockage du lastEventId est géré dans rememberEventId() pour TOUS les types d'events

      } catch (error) {
        logger.error('[Realtime] Erreur lors de la création de la connexion:', error)
        // Nettoyer les références en cas d'erreur
        publishConnectionState(false)
        if (eventSourceRef.current) {
          eventSourceRef.current.close()
          eventSourceRef.current = null
        }
        
        // Reconnexion avec backoff exponentiel en cas d'erreur de configuration
        if (isAuthenticated && token && reconnectAttemptsRef.current < 10) {
          const delay = Math.min(1000 * Math.pow(2, reconnectAttemptsRef.current), 30000)
          reconnectAttemptsRef.current++
          
          logger.log(`[Realtime] Tentative de reconnexion ${reconnectAttemptsRef.current}/10 dans ${delay}ms`)
          
          if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current)
          }
          
          reconnectTimeoutRef.current = setTimeout(() => {
            if (isAuthenticated && token && reconnectAttemptsRef.current < 10) {
              connect().catch(err => {
                logger.error('[Realtime] Erreur lors de la reconnexion:', err)
              })
            }
          }, delay)
        }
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
          case 'messages_read':
            handleMessagesRead(data)
            break
          case 'typing_start':
            handleTyping(data, true)
            break
          case 'typing_stop':
            handleTyping(data, false)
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
          case 'activity_cancelled':
            handleActivityCancelled(data)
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
          case 'walk_status_changed':
            handleWalkStatusChanged(data)
            break
          case 'location_updated':
            handleLocationUpdated(data)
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
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['sent-likes'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['likes'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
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
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      debouncedInvalidateConversations()
    }

    const handleConversationCreated = (data) => {
      // CRITIQUE : Mise à jour optimiste si on a les données de la conversation
      if (data.conversation) {
        queryClient.setQueriesData(
          { queryKey: ['conversations'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            const exists = oldData.data.some(c => c.id === data.conversation.id)
            if (exists) return oldData
            return {
              ...oldData,
              data: [data.conversation, ...oldData.data]
            }
          }
        )
      }
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
    }

    const handleConversationDeleted = (data) => {
      // Supprimer la conversation du cache
      const conversationId = Number(data?.conversation_id)
      queryClient.setQueriesData(
        { queryKey: ['conversations'], exact: false },
        (oldData) => {
          if (!oldData) return oldData

          if (Array.isArray(oldData)) {
            return oldData.filter(c => Number(c?.id) !== conversationId)
          }

          if (oldData?.data && Array.isArray(oldData.data)) {
            return {
              ...oldData,
              data: oldData.data.filter(c => Number(c?.id) !== conversationId)
            }
          }

          return oldData
        }
      )
      // Invalider aussi les messages de cette conversation
      if (conversationId && !Number.isNaN(conversationId)) {
        queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      }
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active' })
    }

    // Réception : SSE = payload serveur → setQueryData (synchro serveur, visible, persistant via cache RQ)
    const handleMessageSent = (data) => {
      if (!data?.conversation_id || !data?.message) return

      // CRITIQUE: Normaliser l'ID (backend peut renvoyer une string) sinon queryKey mismatch
      const conversationId = Number(data.conversation_id)
      if (!conversationId || Number.isNaN(conversationId)) return
      const newMessage = data.message

      // 🔥 DEBUG
      logger.debug('[Realtime] 📨 Message reçu via SSE:', {
        conversationId,
        messageId: newMessage.id,
        senderId: newMessage.sender_user_id || newMessage.sender_id,
        hasText: !!newMessage.message_text,
        preview: newMessage.message_text?.slice(0, 50),
        keys: Object.keys(newMessage)
      })

      // 🔥 NORMALISATION DU MESSAGE
      if (!newMessage.sender_user_id && newMessage.sender_id) {
        newMessage.sender_user_id = newMessage.sender_id
      }
      if (!newMessage.conversation_id) {
        newMessage.conversation_id = conversationId
      }
      // Normaliser conversation_id en nombre pour cohérence
      if (newMessage.conversation_id && typeof newMessage.conversation_id !== 'number') {
        const cid = Number(newMessage.conversation_id)
        if (!Number.isNaN(cid) && cid) newMessage.conversation_id = cid
      }
      if (typeof newMessage.is_read === 'undefined') {
        newMessage.is_read = false
      }
      if (!newMessage.image_url && newMessage.media_url) {
        newMessage.image_url = newMessage.media_url
      }
      if (!newMessage.created_at && newMessage.timestamp) {
        newMessage.created_at = newMessage.timestamp
      }
      if (!newMessage.created_at) {
        newMessage.created_at = new Date().toISOString()
      }

      const conversationTypes = ['match', 'activity']
      let messageAddedToCache = false

      // 🔥 1️⃣ SYNCHRO TEMPS RÉEL — CACHE DES MESSAGES
      conversationTypes.forEach((conversationType) => {
        const queryKey = ['messages', conversationId, conversationType]

        queryClient.setQueryData(queryKey, (old) => {
          // Si la query n'existe pas encore (ex: l'utilisateur est dans la conversation mais les messages
          // sont encore en train de charger), initialiser le cache pour un affichage instantané.
          if (!old) {
            messageAddedToCache = true
            return {
              success: true,
              data: {
                data: [newMessage],
                conversation_info: null
              }
            }
          }

          // Supporter les deux formats rencontrés:
          // - { success, data: { data: [...] } }
          // - { data: [...] }
          const nested = Array.isArray(old?.data?.data) ? old.data.data : null
          const flat = Array.isArray(old?.data) ? old.data : null
          const currentMessages = nested || flat || []

          // ❌ Éviter les doublons
          if (currentMessages.some(msg => msg.id === newMessage.id)) {
            return old
          }

          logger.debug('[Realtime] ➕ Ajout message au cache:', {
            queryKey,
            before: currentMessages.length
          })

          messageAddedToCache = true

          if (nested) {
            return {
              ...old,
              data: {
                ...old.data,
                data: [...currentMessages, newMessage]
              }
            }
          }

          if (flat) {
            return {
              ...old,
              data: [...currentMessages, newMessage]
            }
          }

          return old
        })
      })

      // 🔥 2️⃣ SYNCHRO TEMPS RÉEL — CACHE DES CONVERSATIONS
      queryClient.setQueriesData(
        { queryKey: ['conversations'], exact: false },
        (old) => {
          if (!old) return old

          const list = Array.isArray(old)
            ? old
            : Array.isArray(old.data) ? old.data : []

          const updatedList = list.map((conv) => {
            const convId = Number(conv?.id)
            if (!convId || Number.isNaN(convId) || convId !== conversationId) return conv

            // Utiliser l'ID utilisateur courant (plus fiable que des champs optionnels dans conv)
            const currentUserId = user?.id ?? null
            const shouldIncUnread =
              currentUserId != null && Number(currentUserId) !== Number(newMessage.sender_user_id)

            return {
              ...conv,
              last_message: newMessage.message_text || '📎 Nouveau message',
              last_message_at: newMessage.created_at,
              updated_at: newMessage.created_at,
              unread_count: shouldIncUnread
                ? (conv.unread_count || 0) + 1
                : (conv.unread_count || 0),
            }
          })

          return Array.isArray(old)
            ? updatedList
            : { ...old, data: updatedList }
        }
      )

      // 🔥 3️⃣ EVENT UI (scroll auto, animations, etc.)
      window.dispatchEvent(new CustomEvent('new-message', {
        detail: {
          conversationId,
          messageId: newMessage.id,
          message: newMessage,
          addedToCache: messageAddedToCache
        }
      }))

      // 🔥 4️⃣ SÉCURITÉ : SYNCHRO SERVEUR (sans dépendre d’elle)
      // Pas d'invalidate : cache déjà à jour → affichage instantané
    }

    // Indicateurs de lecture type WhatsApp : l'autre a ouvert la conversation → marquer mes messages comme lus
    const handleMessagesRead = (data) => {
      const conversationId = data?.conversation_id != null ? Number(data.conversation_id) : null
      const conversationType = data?.conversation_type === 'activity' ? 'activity' : 'match'
      if (!conversationId || Number.isNaN(conversationId) || !user?.id) return

      const queryKey = ['messages', conversationId, conversationType]
      queryClient.setQueryData(queryKey, (old) => {
        if (!old) return old
        const nested = Array.isArray(old?.data?.data) ? old.data.data : null
        const flat = Array.isArray(old?.data) && !old.data?.data ? old.data : null
        const currentMessages = nested || flat || []
        const myId = Number(user.id)
        const updated = currentMessages.map((msg) => {
          const senderId = Number(msg.sender_user_id ?? msg.sender_id)
          if (senderId === myId) return { ...msg, is_read: true }
          return msg
        })
        if (nested) return { ...old, data: { ...old.data, data: updated } }
        if (flat) return { ...old, data: updated }
        return old
      })
      debouncedInvalidateConversations()
    }

    const handleTyping = (data, isTyping) => {
      const conversationId = data?.conversation_id != null ? Number(data.conversation_id) : null
      const conversationType = data?.conversation_type === 'activity' ? 'activity' : 'match'
      const userId = data?.user_id != null ? Number(data.user_id) : null
      const firstName = data?.first_name || 'Quelqu\'un'
      if (!conversationId || Number.isNaN(conversationId)) return
      try {
        window.dispatchEvent(new CustomEvent('chat-typing', {
          detail: { conversationId, conversationType, userId, firstName, isTyping }
        }))
      } catch {
        // ignore dispatch errors (e.g. in tests)
      }
    }

    // HOTFIX 2025-12-11: Traiter chaque notification de façon isolée avec try/catch
    const handleNotificationCreated = (data) => {
      try {
        // Valider que data et data.notification existent
        if (!data || !data.notification) {
          logger.warn('Invalid notification data received:', data)
          return // Ignorer et ne pas interrompre la queue
        }

        const notification = data.notification

        // Valider les propriétés minimales requises
        if (!notification.id || !notification.title || typeof notification.is_read !== 'boolean') {
          logger.warn('Invalid notification structure, ignoring:', notification)
          return // Ignorer et ne pas interrompre la queue
        }

        // Ajouter la notification au cache de façon isolée
        queryClient.setQueryData(['notifications'], (oldData) => {
          if (!oldData?.data) {
            return { data: [notification] }
          }
          // Éviter les doublons
          const exists = oldData.data.some(n => n.id === notification.id)
          if (exists) {
            return oldData
          }
          return {
            ...oldData,
            data: [notification, ...oldData.data]
          }
        })
        
        // Invalider les queries (ne pas interrompre si échec)
        try {
          queryClient.invalidateQueries({ queryKey: ['notifications'], refetchType: 'active' })
          queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'], refetchType: 'active' })
        } catch (invalidationError) {
          logger.warn('Failed to invalidate notification queries:', invalidationError)
          // Ne pas re-throw, continuer le traitement
        }
      } catch (error) {
        // HOTFIX: Si une notification invalide → la supprimer/ignorer, logger l'erreur, ne pas interrompre la queue
        logger.error('Error processing notification (isolated, queue continues):', {
          error: error.message,
          data,
          stack: error.stack
        })
        // Ne pas re-throw : la queue continue avec les autres notifications
      }
    }

    // HOTFIX 2025-12-11: Traiter chaque mise à jour de notification de façon isolée
    const handleNotificationUpdated = (data) => {
      try {
        if (!data) {
          logger.warn('Invalid notification update data received:', data)
          return
        }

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
          // Valider que notification_id est valide
          if (typeof data.notification_id !== 'number' && typeof data.notification_id !== 'string') {
            logger.warn('Invalid notification_id in update:', data)
            return
          }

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
        
        // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
        try {
          queryClient.invalidateQueries({ queryKey: ['notifications'], refetchType: 'active' })
          queryClient.invalidateQueries({ queryKey: ['notifications-unread-count'], refetchType: 'active' })
        } catch (invalidationError) {
          logger.warn('Failed to invalidate notification queries:', invalidationError)
          // Ne pas re-throw
        }
      } catch (error) {
        // HOTFIX: Si erreur → logger, ne pas interrompre la queue
        logger.error('Error processing notification update (isolated, queue continues):', {
          error: error.message,
          data,
          stack: error.stack
        })
        // Ne pas re-throw : la queue continue
      }
    }

    const handleUserBlocked = (data) => {
      // CRITIQUE : Mise à jour optimiste du cache
      if (data.blocked_user_id) {
        queryClient.setQueriesData(
          { queryKey: ['blocks'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            const exists = oldData.data.some(b => b.blocked_user_id === data.blocked_user_id)
            if (exists) return oldData
            return {
              ...oldData,
              data: [...oldData.data, { blocked_user_id: data.blocked_user_id, ...data }]
            }
          }
        )
      }
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['blocks'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
    }

    const handleUserUnblocked = (data) => {
      // CRITIQUE : Mise à jour optimiste du cache
      if (data.blocked_user_id) {
        queryClient.setQueriesData(
          { queryKey: ['blocks'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: oldData.data.filter(b => b.blocked_user_id !== data.blocked_user_id)
            }
          }
        )
      }
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['blocks'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
    }

    const handleReportCreated = (data) => {
      // CRITIQUE : Mise à jour optimiste si on a les données du report
      if (data.report) {
        queryClient.setQueriesData(
          { queryKey: ['reports'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            const exists = oldData.data.some(r => r.id === data.report.id)
            if (exists) return oldData
            return {
              ...oldData,
              data: [data.report, ...oldData.data]
            }
          }
        )
      }
      
      // Invalider toutes les queries concernées avec exact: false pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['blocks'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['reports'], refetchType: 'active', exact: false })
    }

    const handlePetUpdated = (data) => {
      if (data.pet_id) {
        // CRITIQUE : Mise à jour optimiste IMMÉDIATE du pet dans TOUS les caches
        if (data.pet) {
          // Mettre à jour toutes les variantes de ['pet', id]
          queryClient.setQueriesData(
            { queryKey: ['pet', data.pet_id], exact: false },
            (oldData) => {
              if (!oldData?.data) return oldData
              return {
                ...oldData,
                data: { ...oldData.data, ...data.pet }
              }
            }
          )
          
          // Mettre à jour toutes les variantes de ['pets']
          queryClient.setQueriesData(
            { queryKey: ['pets'], exact: false },
            (oldData) => {
              if (!oldData?.data) return oldData
              return {
                ...oldData,
                data: oldData.data.map(p => 
                  p.id === data.pet_id ? { ...p, ...data.pet } : p
                )
              }
            }
          )
        }
        
        // Invalider ET refetch immédiatement pour synchroniser toutes les pages
        queryClient.invalidateQueries({ queryKey: ['pet', data.pet_id], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
        queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active', exact: false })
      }
    }

    const handleProfileUpdated = (data) => {
      // CRITIQUE : Mise à jour optimiste IMMÉDIATE du profil dans TOUS les caches
      if (data.user) {
        // Mettre à jour toutes les variantes de ['profile']
        queryClient.setQueriesData(
          { queryKey: ['profile'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: { ...oldData.data, ...data.user }
            }
          }
        )
        
        // Mettre à jour aussi ['user-profile'] si différent
        queryClient.setQueriesData(
          { queryKey: ['user-profile'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: { ...oldData.data, ...data.user }
            }
          }
        )
      }
      
      // Invalider ET refetch immédiatement pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['user-profile'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['user-settings'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['profile'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
    }

    const handleActivityCreated = (data) => {
      const activityId = Number(data?.activity_id || data?.activity?.id)
      // activity_id peut être string selon le backend -> normaliser
      const normalizedActivity = data?.activity && activityId && !Number.isNaN(activityId)
        ? { ...data.activity, id: Number(data.activity.id ?? activityId) }
        : data?.activity

      // CRITIQUE : Ajouter la nouvelle activité au cache pour TOUTES les variantes de queryKey
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          // Vérifier si l'activité n'existe pas déjà
          const newId = Number(normalizedActivity?.id)
          const exists = Number.isFinite(newId) && oldData.data.some(a => Number(a?.id) === newId)
          if (exists) return oldData
          return {
            ...oldData,
            data: [normalizedActivity || data.activity, ...oldData.data]
          }
        }
      )
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
    }

    const handleActivityUpdated = (data) => {
      const activityId = Number(data?.activity_id || data?.activity?.id)
      if (!activityId || Number.isNaN(activityId)) return

      // CRITIQUE : Mettre à jour l'activité dans le cache pour TOUTES les variantes de queryKey
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(a => 
              Number(a?.id) === activityId ? { ...a, ...data.activity, id: activityId } : a
            )
          }
        }
      )
      queryClient.setQueryData(['activity', activityId], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data.activity, id: activityId }
        }
      })
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['activity', activityId], refetchType: 'active' })
    }

    const handleActivityDeleted = (data) => {
      const activityId = Number(data?.activity_id || data?.activity?.id)
      if (!activityId || Number.isNaN(activityId)) return

      // CRITIQUE : Retirer l'activité du cache pour TOUTES les variantes de queryKey
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.filter(a => Number(a?.id) !== activityId)
          }
        }
      )
      queryClient.removeQueries({ queryKey: ['activity', activityId] })
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
      debouncedInvalidateConversations()
    }

    const handleActivityCancelled = (data) => {
      const activityId = Number(data?.activity_id || data?.activity?.id)
      if (!activityId || Number.isNaN(activityId)) return

      // La liste /activities exclut status='cancelled' -> on retire du cache immédiatement
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.filter(a => Number(a?.id) !== activityId)
          }
        }
      )

      // Détail : soit retirer, soit marquer annulée (ici on retire pour éviter affichage obsolète)
      queryClient.removeQueries({ queryKey: ['activity', activityId] })

      // Conversations / messages de l'activité peuvent changer
      debouncedInvalidateConversations()
      queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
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
      
      // CRITIQUE : Mettre à jour toutes les variantes de queryKey pour les activités
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page liste
      const cacheTimestamp = Date.now()
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(updateActivity),
            _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour
          }
        }
      )
      
      // CRITIQUE : Mettre à jour l'activité spécifique
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page détails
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
            return {
              ...oldData,
              _cacheUpdated: cacheTimestamp // Forcer la mise à jour même si pas de changement
            }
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
          },
          _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour (même timestamp que la liste)
        }
      })
      // CRITIQUE : Ne pas invalider/refetch immédiatement pour éviter d'écraser les mises à jour optimistes
      // Les mises à jour optimistes dans useActivityActions sont déjà en place
      // On refetch seulement en arrière-plan après un délai pour garantir la synchronisation
      // Invalider seulement les conversations si une nouvelle a été créée
      if (data.conversation_id) {
        debouncedInvalidateConversations()
      }
      
      // Refetch en arrière-plan après un délai pour garantir la synchronisation finale
      // Utiliser debounce pour éviter les refetch multiples en cas de race conditions
      debouncedRefetchActivity(data.activity_id)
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
      
      // CRITIQUE : Mettre à jour toutes les variantes de queryKey pour les activités
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page liste
      const cacheTimestamp = Date.now()
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(updateActivity),
            _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour
          }
        }
      )
      
      // CRITIQUE : Mettre à jour l'activité spécifique
      // FORCER la mise à jour pour que l'UI se mette à jour immédiatement sur la page détails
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
          },
          _cacheUpdated: cacheTimestamp // Marqueur pour forcer la mise à jour (même timestamp que la liste)
        }
      })
      
      // CRITIQUE : Ne pas invalider/refetch immédiatement pour éviter d'écraser les mises à jour optimistes
      // Les mises à jour optimistes dans useActivityActions sont déjà en place
      // On refetch seulement en arrière-plan après un délai pour garantir la synchronisation
      // Invalider seulement les conversations si une a été supprimée
      debouncedInvalidateConversations()
      
      // Refetch en arrière-plan après un délai pour garantir la synchronisation finale
      // Utiliser debounce pour éviter les refetch multiples en cas de race conditions
      debouncedRefetchActivity(data.activity_id)
      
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
      
      // OPTIMISATION : Invalider une seule fois (refetch automatique si query active)
      queryClient.invalidateQueries({ queryKey: ['activities'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['activity', data.activity_id], refetchType: 'active' })
      debouncedInvalidateConversations()
    }

    // 🔥 INSTANTANÉ : Handler pour création de pet via SSE (synchronisation temps réel)
    const handlePetCreated = (data) => {
      const pet = data?.pet
      if (!pet || !pet.id) return
      
      // Mettre à jour immédiatement toutes les variantes de ['pets'] avec le pet du serveur
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) {
            return { ...(oldData || {}), data: [pet] }
          }
          const exists = oldData.data.some((p) => p?.id === pet.id)
          if (exists) {
            return {
              ...oldData,
              data: oldData.data.map((p) => (p?.id === pet.id ? pet : p))
            }
          }
          return {
            ...oldData,
            data: [pet, ...oldData.data]
          }
        }
      )
      
      // Mettre à jour aussi ['pet', id] pour la page de détail
      queryClient.setQueryData(['pet', pet.id], { success: true, data: pet })
      
      // Invalider pour synchroniser toutes les pages
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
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
      queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active' })
    }

    const handleLikeCreated = (data) => {
      const now = Date.now()
      const likeKey = `like:${data?.like_id || data?.to_pet_id || 'unknown'}:${data?.is_liked !== false ? '1' : '0'}`
      if (lastLikeSyncRef.current.key === likeKey && (now - lastLikeSyncRef.current.at) < 1500) {
        return
      }
      lastLikeSyncRef.current = { key: likeKey, at: now }

      // CRITIQUE : Mettre à jour aussi le cache matching pour retirer le profil liké
      // Mettre à jour TOUS les query keys de matching (avec ou sans distanceFilter)
      queryClient.setQueriesData(
        { queryKey: ['matching'], exact: false },
        (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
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
      
      // OPTIMISATION : invalider légèrement les caches impactés
      // et laisser React Query refetch uniquement si des vues sont actives.
      // Cela évite les refetch multiples qui peuvent écraser les mises à jour optimistes.
      if (data?.is_liked) {
        queryClient.invalidateQueries({ queryKey: ['likes'], refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['likedPets'], refetchType: 'active' })
        // Limiter les invalidations match/chat uniquement quand le payload indique un lien direct.
        if (data?.match_id || data?.already_matched) {
          queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active' })
        }
        if (data?.conversation_id) {
          debouncedInvalidateConversations()
        }
        queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active' })
      }

      // Mode PHASE_1 – Modale contextuelle "like reçu" (déclencheur UI)
      // NOTE: best-effort, ne doit jamais casser l'existant.
      if (PHASE_1 && data?.is_liked) {
        try {
          window.dispatchEvent(new CustomEvent('phase1:like_received'))
        } catch {
          // ignore
        }
      }
    }

    // 🔥 SYNCHRONISATION GLOBALE : Handler pour changements de statut de balade via SSE
    // 🔥 FIX CRITIQUE : Ce handler fonctionne même après 30+ minutes de balade
    // La connexion SSE reste active indéfiniment (reconnexion automatique si déconnexion)
    // 🔥 FIX BOUCLE INFINIE : Utiliser seulement 'active' et système de protection
    const handleWalkStatusChanged = (data) => {
      logger.debug('[Realtime] 🚶 Changement statut balade:', data)
      
      // 🔥 FIX BOUCLE : Invalider seulement (refetch automatique si query active)
      // Ne pas utiliser refetchType: 'all' pour éviter les boucles infinies
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'nearby'], refetchType: 'active' })
      
      // 🔥 FIX BOUCLE : Utiliser safeDispatchEvent pour éviter les boucles infinies
      // Le système de protection empêche les dispatches multiples et les boucles
      safeDispatchEvent('walk-status-changed', { 
        source: 'sse', 
        data 
      }, 1000) // Throttle de 1 seconde minimum entre dispatches
      
      // 🔥 FIX BOUCLE : NE PAS appeler syncAllWalkQueries ici car :
      // 1. Il invalide déjà les mêmes queries (double invalidation)
      // 2. Il dispatch un autre événement walk-status-changed (boucle)
      // 3. Il utilise refetchType: 'all' qui peut déclencher des effets de bord
      // L'invalidation ci-dessus suffit pour synchroniser les queries actives
    }

    // 🔥 INSTANTANÉ : Handler pour mise à jour de localisation via SSE
    const handleLocationUpdated = (data) => {
      logger.debug('[Realtime] 📍 Localisation mise à jour:', data)
      
      const location = data?.location
      if (!location) return
      
      // Mettre à jour immédiatement le cache React Query avec la localisation du serveur
      queryClient.setQueriesData(
        { queryKey: ['location'], exact: false },
        () => {
          return { success: true, data: location }
        }
      )
      
      // Invalider les queries qui dépendent de la localisation
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['activities'], refetchType: 'active', exact: false })
    }

    const handleLikeSent = (data) => {
      const now = Date.now()
      const likeKey = `like:${data?.like_id || data?.to_pet_id || 'unknown'}:${data?.is_liked !== false ? '1' : '0'}`
      if (lastLikeSyncRef.current.key === likeKey && (now - lastLikeSyncRef.current.at) < 1500) {
        return
      }
      lastLikeSyncRef.current = { key: likeKey, at: now }

      // CRITIQUE : Mettre à jour optimistement les matches potentiels
      // Le profil liké/passé ne devrait plus apparaître dans les suggestions
      // Mettre à jour TOUS les query keys de matching (avec ou sans distanceFilter)
      queryClient.setQueriesData(
        { queryKey: ['matching'], exact: false },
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
      
      // Aussi mettre à jour potential-matches pour compatibilité
      queryClient.setQueriesData(
        { queryKey: ['potential-matches'], exact: false },
        (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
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
      
      // CRITIQUE : Si c'est un like (pas un pass), mettre à jour likedPets immédiatement
      if (data?.is_liked !== false) {
        queryClient.setQueryData(['likedPets'], (oldData) => {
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
            created_at: new Date().toISOString(),
            _isOptimistic: true
          }
          return {
            ...oldData,
            data: [newLike, ...oldData.data]
          }
        })
        
        // Mettre à jour sent-likes aussi
        queryClient.setQueryData(['sent-likes'], (oldData) => {
          if (!oldData?.data) {
            oldData = { data: [] }
          }
          
          const exists = oldData.data.some(like => like.pet_id === data.to_pet_id)
          if (exists) return oldData
          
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
      
      // OPTIMISATION : Invalider en arrière-plan (refetch automatique si query active)
      if (data?.is_liked !== false) {
        queryClient.invalidateQueries({ queryKey: ['sent-likes'], refetchType: 'active' })
        queryClient.invalidateQueries({ queryKey: ['likedPets'], refetchType: 'active' })
      }
      if (data?.match_id || data?.already_matched) {
        queryClient.invalidateQueries({ queryKey: ['matches'], refetchType: 'active' })
      }
      if (data?.conversation_id) {
        debouncedInvalidateConversations()
      }
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active' })
    }

    // 🔥 INSTANTANÉ PWA : Connexion SSE après délai pour synchronisation temps réel
    // Délai pour laisser csrf, login, location, pets, etc. terminer avant la connexion longue (SSE)
    // En dev (localhost), délai plus long (3s) pour éviter de saturer les workers PHP
    const isLocalhost = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' || window.location.port === '5173'
    const SSE_CONNECT_DELAY_MS = isLocalhost ? 3000 : 600
    let connectScheduledId = null // requestIdleCallback id à annuler au cleanup (évite 2x connexion en Strict Mode)
    let visibilityReconnectId = null

    const scheduleConnect = () => {
      if ('requestIdleCallback' in window) {
        connectScheduledId = window.requestIdleCallback(() => {
          connect().catch(err => {
            logger.error('[Realtime] Erreur lors de la connexion initiale:', err)
          })
        }, { timeout: SSE_CONNECT_DELAY_MS })
      } else {
        connectTimeout = setTimeout(() => {
          connect().catch(err => {
            logger.error('[Realtime] Erreur lors de la connexion initiale:', err)
          })
        }, SSE_CONNECT_DELAY_MS)
      }
    }

    scheduleConnect()

    // 🔥 BATTERIE : fermer la SSE quand l'onglet est caché, reconnecter à la réaffichage
    const handleVisibilityChange = () => {
      if (document.hidden) {
        if (visibilityReconnectId) {
          clearTimeout(visibilityReconnectId)
          visibilityReconnectId = null
        }
        if (connectTimeout) {
          clearTimeout(connectTimeout)
          connectTimeout = null
        }
        if (connectScheduledId != null && typeof window.cancelIdleCallback === 'function') {
          window.cancelIdleCallback(connectScheduledId)
          connectScheduledId = null
        }
        publishConnectionState(false)
        if (reconnectTimeoutRef.current) {
          clearTimeout(reconnectTimeoutRef.current)
          reconnectTimeoutRef.current = null
        }
        if (eventSourceRef.current) {
          try {
            eventSourceRef.current.onopen = null
            eventSourceRef.current.onmessage = null
            eventSourceRef.current.onerror = null
            eventSourceRef.current.close()
          } catch (e) {
            logger.warn('[Realtime] Fermeture visibility:', e)
          }
          eventSourceRef.current = null
        }
        logger.debug('[Realtime] SSE fermée (onglet caché)')
      } else {
        if (eventSourceRef.current) return
        visibilityReconnectId = setTimeout(() => {
          visibilityReconnectId = null
          scheduleConnect()
        }, 800)
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    // Nettoyage complet pour éviter les memory leaks (et 2x GET /realtime/events en Strict Mode)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (visibilityReconnectId) {
        clearTimeout(visibilityReconnectId)
        visibilityReconnectId = null
      }
      if (connectTimeout) {
        clearTimeout(connectTimeout)
      }
      if (connectScheduledId != null && typeof window.cancelIdleCallback === 'function') {
        window.cancelIdleCallback(connectScheduledId)
      }
      // Marquer comme déconnecté
      publishConnectionState(false)
      
      // Fermer proprement EventSource
      if (eventSourceRef.current) {
        try {
          // Retirer tous les event listeners avant de fermer
          eventSourceRef.current.onopen = null
          eventSourceRef.current.onmessage = null
          eventSourceRef.current.onerror = null
          eventSourceRef.current.close()
        } catch (e) {
          // Ignorer les erreurs de fermeture
          logger.warn('[Realtime] Erreur lors de la fermeture EventSource:', e)
        }
        eventSourceRef.current = null
      }
      
      // Nettoyer le timeout de reconnexion
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
      
      // Nettoyer le timeout de refetch
      if (refetchTimeoutRef.current) {
        clearTimeout(refetchTimeoutRef.current)
        refetchTimeoutRef.current = null
      }
      
      // Réinitialiser les compteurs
      reconnectAttemptsRef.current = 0
      // Ne pas reset lastEventId ici : on veut pouvoir reprendre après reconnexion
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, token, queryClient, lastEventIdStorageKey, publishConnectionState])
}

