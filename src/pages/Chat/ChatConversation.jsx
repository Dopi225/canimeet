import { useState, useEffect, useRef, useMemo } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi, blockApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import MessageBubble from '@/components/MessageBubble/MessageBubble'
import { validateUploadedFile, compressImageFile } from '@/lib/utils.js'
import { moderationReminders } from '@/services/moderationReminders'
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import BlockButton from '@/components/BlockButton/BlockButton'
import ReportModal from '@/components/ReportModal/ReportModal'
import { useAdaptivePolling } from '@/hooks/useAdaptivePolling'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useRealtimeConnectionStatus } from '@/hooks/useRealtimeConnectionStatus'
import { classifyMessage } from '@/lib/moderationClient'
import toast from 'react-hot-toast'
import './ChatConversation.scss'

export default function ChatConversation() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  
  // 🔥 FIX AUDIT: Définir conversationType AVANT son utilisation dans les hooks
  // Détecter le type de conversation depuis l'URL
  const searchParams = new URLSearchParams(window.location.search)
  const conversationType = searchParams.get('type') || 'match'
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 BUG 3 FIX : Vérifier que l'ID est valide (mais après les hooks)
  const conversationId = id ? Number(id) : null
  const isValidId = conversationId && !isNaN(conversationId)
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['messages', conversationId, 'conversations'])
  
  // 🔥 SYNCHRONISATION INSTANTANÉE : Écouter les événements new-message pour mise à jour immédiate
  useEffect(() => {
    if (!isValidId) return
    
    const handleNewMessage = (event) => {
      const { conversationId: eventConversationId, message: newMessage, addedToCache } = event.detail || {}
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Si c'est pour cette conversation, mettre à jour immédiatement
      if (eventConversationId === conversationId) {
        // Si le message a déjà été ajouté au cache par useRealtime, on force juste un refetch
        // Sinon, on ajoute le message au cache puis on refetch
        if (newMessage && !addedToCache) {
          // Le message n'a pas été ajouté au cache, on l'ajoute maintenant
          const queryKey = ['messages', conversationId, conversationType]
          const oldData = queryClient.getQueryData(queryKey)
          
          if (oldData) {
            const currentMessages = oldData.data?.data || oldData.data || []
            const exists = currentMessages.some(msg => msg.id === newMessage.id)
            
            if (!exists) {
              queryClient.setQueryData(queryKey, {
                ...oldData,
                data: {
                  ...oldData.data,
                  data: [...currentMessages, newMessage]
                }
              })
            }
          }
        }
        
        requestAnimationFrame(() => {
          if (messagesEndRef.current) {
            messagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
          }
        })
      }
    }
    
    window.addEventListener('new-message', handleNewMessage)
    return () => {
      window.removeEventListener('new-message', handleNewMessage)
    }
  }, [queryClient, conversationId, conversationType, isValidId])

  const [message, setMessage] = useState('')
  const [otherUserTyping, setOtherUserTyping] = useState({ firstName: null, isTyping: false })
  const messagesEndRef = useRef(null)
  const lastSendRef = useRef(0)
  // 🔥 FIX CRITIQUE : Ref pour nettoyer les timeouts de scroll
  const scrollTimeoutRef = useRef(null)
  const typingStopTimeoutRef = useRef(null)

  // Indicateur "X est en train d'écrire" (style WhatsApp)
  useEffect(() => {
    if (!isValidId) return
    const handleChatTyping = (event) => {
      const { conversationId: cId, conversationType: cType, firstName: fn, isTyping } = event.detail || {}
      if (Number(cId) !== conversationId || cType !== conversationType) return
      setOtherUserTyping({ firstName: fn || null, isTyping: !!isTyping })
    }
    window.addEventListener('chat-typing', handleChatTyping)
    return () => {
      window.removeEventListener('chat-typing', handleChatTyping)
      setOtherUserTyping({ firstName: null, isTyping: false })
    }
  }, [conversationId, conversationType, isValidId])

  // Envoyer typing_start / typing_stop (debounce)
  useEffect(() => {
    if (!isValidId || !user?.id) return
    if (message.trim()) {
      chatApi.setTyping(conversationId, conversationType, 'start')
      if (typingStopTimeoutRef.current) clearTimeout(typingStopTimeoutRef.current)
      typingStopTimeoutRef.current = setTimeout(() => {
        chatApi.setTyping(conversationId, conversationType, 'stop')
        typingStopTimeoutRef.current = null
      }, 2500)
    }
    return () => {
      if (typingStopTimeoutRef.current) {
        clearTimeout(typingStopTimeoutRef.current)
        typingStopTimeoutRef.current = null
      }
      if (message.trim()) chatApi.setTyping(conversationId, conversationType, 'stop')
    }
  }, [message, conversationId, conversationType, isValidId, user?.id])

  // Au démontage ou changement de conversation, envoyer typing_stop
  useEffect(() => {
    return () => {
      if (typingStopTimeoutRef.current) clearTimeout(typingStopTimeoutRef.current)
      if (isValidId && user?.id) chatApi.setTyping(conversationId, conversationType, 'stop')
    }
  }, [conversationId, conversationType, isValidId, user?.id])

  const isActive = !document.hidden
  // 🔥 FIX P2 : Désactiver complètement le polling si SSE est connecté
  const isRealtimeConnected = useRealtimeConnectionStatus()
  // Toujours appeler le hook (règle des hooks React)
  // 🔥 INSTANTANÉ SANS SSE : cadence réduite pour limiter la charge réseau/batterie.
  const adaptiveInterval = useAdaptivePolling(isActive, 2000)
  // Si SSE est connecté, désactiver complètement le polling
  const messagesInterval = isRealtimeConnected ? false : adaptiveInterval

  // HOTFIX 2025-12-11: Validation conversationId avant API call avec fallback UI
  const { data, isLoading, error: messagesError, refetch } = useQuery({
    queryKey: ['messages', conversationId, conversationType],
    queryFn: async () => {
      if (!isValidId) {
        throw new Error('ID de conversation invalide')
      }
      if (!user?.id) {
        throw new Error('Utilisateur non authentifié')
      }
      try {
        const response = await chatApi.getMessages(conversationId, { type: conversationType })
        return response
      } catch (error) {
        // Logger l'erreur pour debugging (utiliser logger au lieu de console)
        const { default: logger } = await import('@/lib/logger')
        logger.error('[ChatConversation] Erreur lors de la récupération des messages:', {
          conversationId,
          conversationType,
          error: error.response?.data || error.message,
          status: error.response?.status
        })
        throw error
      }
    },
    enabled: isValidId && !!user?.id,
    staleTime: 30 * 1000, // 30s : évite refetch trop agressif, sync serveur au focus/mount
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchOnMount: true, // Refetch si stale au mount → sync serveur + persistant
    retry: 1,
    refetchInterval: messagesInterval,
    gcTime: 30 * 60 * 1000, // 30 min : cache conservé pour persistance (reload, switch de conversation)
  })

  // Envoi : optimiste → réponse serveur → setQueryData (synchro serveur, visible, persistant via cache RQ)
  const sendMutation = useMutation({
    mutationFn: async (data) => {
      try {
        // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant d'envoyer le message
        if (!isValidId) {
          throw new Error('ID de conversation invalide')
        }
        
        // Messages illimités pour tout le monde - plus de vérification
        return await chatApi.sendMessage(conversationId, data, conversationType)
      } catch (error) {
        // Si erreur offline, mettre en queue
        if (error.isOffline || !navigator.onLine) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          queueOfflineAction({
            type: 'SEND_MESSAGE',
            conversationId: Number(id),
            conversationType,
            data
          })
          // Retourner une réponse simulée pour l'UI optimiste
          return {
            success: true,
            data: {
              id: Date.now(),
              conversation_id: Number(id),
              sender_user_id: user?.id,
              message_text: data.message_text,
              created_at: new Date().toISOString(),
              is_queued: true
            }
          }
        }
        throw error
      }
    },
    onMutate: async (data) => {
      // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de continuer
      if (!isValidId) {
        return { previousMessages: null, previousConversations: null, tempMessage: null }
      }
      
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['messages', conversationId, conversationType] })
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot des valeurs précédentes
      const previousMessages = queryClient.getQueryData(['messages', conversationId, conversationType])
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // MISE À JOUR OPTIMISTE IMMÉDIATE : Créer un message temporaire
      const tempMessage = {
        id: `temp-${Date.now()}`,
        conversation_id: Number(id),
        sender_user_id: user?.id,
        message_text: data.message_text,
        image_url: null,
        created_at: new Date().toISOString(),
        is_read: false,
        is_temp: true
      }
      
      // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de mettre à jour le cache
      if (!isValidId) {
        return { previousMessages, previousConversations, tempMessage: null }
      }
      
      // 🔥 BUG 3 FIX : Ajouter le message temporaire immédiatement
      // oldData a la structure : { success: true, data: { data: [...], conversation_info: {...} } }
      queryClient.setQueryData(['messages', conversationId, conversationType], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              data: [tempMessage],
              conversation_info: null
            }
          }
        }
        
        // Extraire les messages (peut être dans data.data ou data selon la structure)
        const currentMessages = oldData.data?.data || oldData.data || []
        
        // Vérifier si le message n'existe pas déjà
        const exists = currentMessages.some(msg => 
          msg.id === tempMessage.id || 
          (msg.message_text === tempMessage.message_text && msg.sender_user_id === tempMessage.sender_user_id)
        )
        if (exists) return oldData
        
        return {
          ...oldData,
          data: {
            ...oldData.data,
            data: [...currentMessages, tempMessage]
          }
        }
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Scroll vers le bas immédiatement (sans délai)
      // Le message temporaire est déjà visible, on scroll immédiatement
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current)
      }
      // Scroll immédiat pour feedback instantané
      requestAnimationFrame(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
        }
      })
      
      return { previousMessages, previousConversations, tempMessage }
    },
    onSuccess: (response, variables, context) => {
      setMessage('')
      if (response?.data?.moderation?.decision === 'warn') {
        toast('Message envoye avec avertissement de moderation', {
          icon: 'ℹ️',
          duration: 3500,
          id: `moderation-warn-${response?.data?.id || Date.now()}`,
        })
      }
      
      // Remplacer le message temporaire par le vrai message
      if (response.success && response.data) {
        const newMessage = response.data
        
        // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de mettre à jour le cache
        if (!isValidId) {
          return
        }
        
        // 🔥 BUG 3 FIX : Remplacer le message temporaire par le vrai message
        // oldData a la structure : { success: true, data: { data: [...], conversation_info: {...} } }
        queryClient.setQueryData(['messages', conversationId, conversationType], (oldData) => {
          if (!oldData) {
            return {
              success: true,
              data: {
                data: [newMessage],
                conversation_info: null
              }
            }
          }
          
          // Extraire les messages (peut être dans data.data ou data selon la structure)
          const currentMessages = oldData.data?.data || oldData.data || []
          
          // Remplacer le message temporaire par le vrai message
          const filteredData = currentMessages.filter(msg => 
            !msg.is_temp || msg.id !== context?.tempMessage?.id
          )
          
          // Vérifier si le message n'existe pas déjà
          const exists = filteredData.some(msg => msg.id === newMessage.id)
          if (exists) {
            return oldData
          }
          
          return {
            ...oldData,
            data: {
              ...oldData.data,
              data: [...filteredData, newMessage]
            }
          }
        })
        
        // 🔥 FIX CRITIQUE : Scroll vers le bas avec nettoyage du timeout
        if (scrollTimeoutRef.current) {
          clearTimeout(scrollTimeoutRef.current)
        }
        scrollTimeoutRef.current = setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
          scrollTimeoutRef.current = null
        }, 100)
      }

      if (isValidId && response?.data) {
        const newMessage = response.data
        queryClient.setQueriesData(
          { queryKey: ['conversations'], exact: false },
          (old) => {
            if (!old) return old
            const list = Array.isArray(old) ? old : old?.data
            if (!Array.isArray(list)) return old
            const updated = list.map((conv) => {
              if (Number(conv?.id) !== Number(conversationId)) return conv
              return {
                ...conv,
                last_message: newMessage.message_text || '📎 Nouveau message',
                last_message_at: newMessage.created_at,
                updated_at: newMessage.created_at,
              }
            })
            return Array.isArray(old) ? updated : { ...old, data: updated }
          }
        )
      }
      // 🔥 INSTANTANÉ SANS SSE : après envoi, resync immédiate pour récupérer d'éventuelles réponses sans attendre le prochain poll
      if (typeof window !== 'undefined' && window.__realtimeConnected !== true) {
        refetch().catch(() => {})
        queryClient.refetchQueries({ queryKey: ['conversations'] }).catch(() => {})
      }
      // Pas d'invalidate/refetch quand SSE actif : setQueryData = source serveur, cache RQ persisté
    },
    onError: (error, variables, context) => {
      // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de restaurer
      if (context?.previousMessages && isValidId) {
        queryClient.setQueryData(['messages', conversationId, conversationType], context.previousMessages)
      }
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      
      if (error.isOffline) {
        toast.success('Message mis en queue. Il sera envoyé dès que la connexion reviendra.', {
          icon: '📤',
          duration: 3000
        })
      } else if (error?.response?.data?.error_code === 'MODERATION_BLOCKED') {
        const moderation = error?.response?.data?.errors?.moderation
        const reason = moderation?.reason ? ` (${moderation.reason})` : ''
        toast.error(`Message bloque par moderation${reason}. Modifie-le puis reessaie.`, {
          duration: 5000,
          id: 'moderation-blocked',
        })
      } else if (error?.response?.status === 429) {
        toast.error('Trop de messages. Merci de patienter 2s.', { duration: 2000 })
      } else {
        toast.error(error.response?.data?.error || 'Erreur lors de l\'envoi')
      }
    },
  })

  // 🔥 FIX CRITIQUE : Nettoyer les timeouts au démontage
  useEffect(() => {
    return () => {
      if (scrollTimeoutRef.current) {
        clearTimeout(scrollTimeoutRef.current)
        scrollTimeoutRef.current = null
      }
    }
  }, [])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [data])

  // Afficher le rappel de modération une fois au chargement (avec possibilité de fermer)
  const reminderToastIdRef = useRef(null)
  const hasShownReminderRef = useRef(false)
  
  useEffect(() => {
    
    
    const reminder = moderationReminders.reminders?.chatMessage

      if (
        reminder &&
        !moderationReminders.areAllRemindersDisabled() &&
        !moderationReminders.isReminderDisabled(reminder.key)
      ) {
        moderationReminders.showReminder(reminder, toast, navigate)
      }
    
    
    // Ne pas afficher si déjà affiché dans cette session (évite les doublons)
    if (hasShownReminderRef.current) {
      return
    }
    
      // Créer un message avec bouton de fermeture
      const message = reminder.link 
        ? `${reminder.message}\n\n👉 ${reminder.linkText}`
        : reminder.message
      
    const handleClose = () => {
      toast.dismiss(reminderToastIdRef.current)
    }
    
    const handleDontShowAgain = () => {
      // Désactiver ce rappel spécifique (utilise localStorage pour persister)
      moderationReminders.disableReminder(reminder.key)
      toast.dismiss(reminderToastIdRef.current)
      hasShownReminderRef.current = true
    }
    
    const toastId = toast(() => (
      <div style={{ 
        display: 'flex', 
        alignItems: 'flex-start', 
        gap: '12px', 
        maxWidth: '400px',
        position: 'relative',
        paddingRight: '24px'
      }}>
        <span style={{ flex: 1, lineHeight: '1.5' }}>{message}</span>
        <button
          onClick={(e) => {
            e.stopPropagation()
            handleClose()
          }}
          style={{
            position: 'absolute',
            top: '4px',
            right: '4px',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            fontSize: '16px',
            padding: '4px',
            lineHeight: '1',
            color: '#666',
            flexShrink: 0,
            transition: 'color 0.2s'
          }}
          onMouseEnter={(e) => e.target.style.color = '#333'}
          onMouseLeave={(e) => e.target.style.color = '#666'}
          title="Fermer"
          aria-label="Fermer"
        >
          ❌
        </button>
      </div>
    ), {
      duration: Infinity, // Ne pas fermer automatiquement - l'utilisateur doit fermer manuellement
        position: 'top-right',
        icon: 'ℹ️',
      style: {
        cursor: 'default'
      },
        action: {
          label: 'Ne plus afficher',
        onClick: handleDontShowAgain
        },
        onClick: reminder.link ? () => {
        navigate(reminder.link)
        } : undefined
      })
      
      reminderToastIdRef.current = toastId
    hasShownReminderRef.current = true
    
    // Nettoyer le toast au démontage
    return () => {
      if (reminderToastIdRef.current) {
        toast.dismiss(reminderToastIdRef.current)
      }
    }
  }, [navigate]) // Se déclencher seulement au montage du composant

  const [selectedImage, setSelectedImage] = useState(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef(null)
  const [lightboxImage, setLightboxImage] = useState(null)
  const progressIntervalRef = useRef(null) // AUDIT 2025: Ref pour nettoyer l'intervalle
  const lastModerationWarnRef = useRef({ text: '', at: 0 })

  // AUDIT 2025: Nettoyer l'intervalle au démontage
  useEffect(() => {
    return () => {
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current)
        progressIntervalRef.current = null
      }
    }
  }, [])

  const handleSubmit = (e) => {
    e.preventDefault()
    // Vérifier si l'utilisateur est bloqué avant d'envoyer
    if (isBlocked) {
      toast.error('Vous ne pouvez pas envoyer de message à un utilisateur bloqué')
      return
    }
    // Anti spam / anti 429 : ignorer si une mutation est en cours ou si envoi < 400ms
    const now = Date.now()
    if (sendMutation.isPending || now - lastSendRef.current < 400) {
      return
    }
    const trimmedMessage = message.trim()
    if (trimmedMessage || selectedImage) {
      if (trimmedMessage) {
        const moderationPreview = classifyMessage(trimmedMessage, {
          channel: conversationType === 'match' ? 'dm' : 'activity_chat',
        })

        if (moderationPreview.decision === 'warn') {
          const sameMessageRecently =
            lastModerationWarnRef.current.text === trimmedMessage &&
            (now - lastModerationWarnRef.current.at) < 12000

          if (!sameMessageRecently) {
            const shouldContinue = window.confirm(
              'Ton message peut etre percu comme agressif. Veux-tu l\'envoyer quand meme ?'
            )
            if (!shouldContinue) return
            lastModerationWarnRef.current = { text: trimmedMessage, at: now }
          }
        }
      }

      // Nettoyer l'intervalle précédent s'il existe
      if (progressIntervalRef.current) {
        clearInterval(progressIntervalRef.current)
        progressIntervalRef.current = null
      }
      
      // Simuler la progression de l'upload
      setUploadProgress(0)
      progressIntervalRef.current = setInterval(() => {
        setUploadProgress(prev => {
          if (prev >= 90) {
            if (progressIntervalRef.current) {
              clearInterval(progressIntervalRef.current)
              progressIntervalRef.current = null
            }
            return 90
          }
          return prev + 10
        })
      }, 100)

      sendMutation.mutate(
        { 
          message_text: trimmedMessage,
          image: selectedImage 
        },
        {
          onSuccess: () => {
            if (progressIntervalRef.current) {
              clearInterval(progressIntervalRef.current)
              progressIntervalRef.current = null
            }
            lastSendRef.current = Date.now()
            setUploadProgress(100)
            setTimeout(() => {
              setMessage('')
              setSelectedImage(null)
              setUploadProgress(0)
              if (fileInputRef.current) {
                fileInputRef.current.value = ''
              }
            }, 300)
          },
          onError: () => {
            if (progressIntervalRef.current) {
              clearInterval(progressIntervalRef.current)
              progressIntervalRef.current = null
            }
            setUploadProgress(0)
          }
        }
      )
    }
  }

  const handleImageSelect = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    // Utiliser la validation stricte
    const validation = validateUploadedFile(file, {
      maxSize: 15 * 1024 * 1024,
      allowedTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'],
    })

    if (!validation.valid) {
      toast.error(validation.error)
      if (e.target) e.target.value = '' // Réinitialiser l'input
      return
    }

    // Compression légère côté client avant upload, avec fallback silencieux
    try {
      const compressed = await compressImageFile(file, {
        maxWidth: 1920,
        maxHeight: 1920,
        quality: 0.86,
      })
      setSelectedImage(compressed)
    } catch {
      setSelectedImage(file)
    }
  }

  // 🔥 BUG 3 FIX : Extraire les messages et les infos de conversation
  // La réponse du backend est : { success: true, data: { data: [...], conversation_info: {...} } }
  // chatApi.getMessages() retourne response.data, donc data = { success: true, data: {...} }
  // Donc data.data = { data: [...], conversation_info: {...} }
  // Et data.data.data = [...messages]
  const messages = data?.data?.data || data?.data || []
  const conversationInfo = data?.data?.conversation_info || data?.conversation_info || null
  const otherUserId = conversationInfo?.other_user_id || null
  const otherPetId = conversationInfo?.other_pet_id || null

  // AUDIT 2025 : Virtualisation pour listes > 50 messages
  const useVirtualization = messages.length > 50
  const listHeight = useMemo(() => {
    if (typeof window === 'undefined') return 600
    return Math.min(window.innerHeight - 300, 700)
  }, [])
  
  // 🔥 SYNCHRONISATION INSTANTANÉE : Scroll automatique quand un nouveau message arrive
  const lastMessageId = messages.length > 0 ? messages[messages.length - 1]?.id : null
  const previousMessageCountRef = useRef(messages.length)
  const previousLastMessageIdRef = useRef(lastMessageId)
  
  useEffect(() => {
    // 🔥 SYNCHRONISATION INSTANTANÉE : Scroll seulement si un nouveau message est arrivé
    const isNewMessage = 
      messages.length > previousMessageCountRef.current || 
      (lastMessageId && lastMessageId !== previousLastMessageIdRef.current)
    
    if (isNewMessage && messages.length > 0 && messagesEndRef.current) {
      // Petit délai pour s'assurer que le DOM est mis à jour avec le nouveau message
      const scrollTimeout = setTimeout(() => {
        if (messagesEndRef.current) {
          messagesEndRef.current.scrollIntoView({ behavior: 'smooth' })
        }
      }, 50) // Délai réduit pour réactivité maximale
      
      previousMessageCountRef.current = messages.length
      previousLastMessageIdRef.current = lastMessageId
      
      return () => {
        clearTimeout(scrollTimeout)
      }
    } else {
      // Mettre à jour les refs même si pas de nouveau message
      previousMessageCountRef.current = messages.length
      previousLastMessageIdRef.current = lastMessageId
    }
  }, [messages.length, lastMessageId])

  const [showReportModal, setShowReportModal] = useState(false)
  const [isBlocked, setIsBlocked] = useState(false)

  // Vérifier si l'utilisateur est bloqué
  const { data: blocksData } = useQuery({
    queryKey: ['blocks'],
    queryFn: () => blockApi.getAll(),
    enabled: !!otherUserId,
    staleTime: 30 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchOnMount: true,
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  useEffect(() => {
    if (blocksData?.data && otherUserId) {
      const blocked = blocksData.data.some(block => 
        block.blocked_user_id === otherUserId || block.blocker_user_id === otherUserId
      )
      setIsBlocked(blocked)
    }
  }, [blocksData, otherUserId])

  const deleteConversationMutation = useMutation({
    mutationFn: () => {
      // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de supprimer
      if (!isValidId) {
        throw new Error('ID de conversation invalide')
      }
      return chatApi.deleteConversation(conversationId)
    },
    onMutate: async () => {
      // 🔥 BUG 3 FIX : Vérifier que l'ID est valide avant de continuer
      if (!isValidId) {
        return { previousConversations: null }
      }
      
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      await queryClient.cancelQueries({ queryKey: ['messages', conversationId] })
      
      // Snapshot de la valeur précédente
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // Mise à jour optimiste : supprimer la conversation du cache
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(c => c.id !== conversationId)
        }
      })
      
      // Supprimer aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      
      return { previousConversations }
    },
    onSuccess: () => {
      toast.success('Conversation supprimée')
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false })
      
      queryClient.refetchQueries({ queryKey: ['conversations'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['matches'] }).catch(() => {})
      queryClient.invalidateQueries({ refetchType: 'active' })
      navigate('/chat')
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    },
  })

  const handleDeleteConversation = () => {
    if (window.confirm('Es-tu sûr de vouloir supprimer définitivement cette conversation ?\n\nCette action supprimera également l\'intérêt mutuel associé et ne pourra pas être annulée.')) {
      deleteConversationMutation.mutate()
    }
  }

  // 🔥 BUG 3 FIX : Afficher une erreur si l'ID est invalide ou si la requête a échoué
  // (après tous les hooks pour respecter les règles de React)
  if (!isValidId) {
    return (
      <div className="chat-conversation-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Conversation introuvable</h2>
            <p>L'identifiant de la conversation est invalide.</p>
            <Link to="/chat" className="btn btn-primary">
              Retour aux conversations
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // HOTFIX 2025-12-11: Gestion d'erreurs contextuelle avec fallback UI
  if (messagesError && !isLoading) {
    const errorStatus = messagesError.response?.status
    const errorMessage = messagesError.response?.data?.error || messagesError.message || 'Impossible de charger la conversation'
    
    // HOTFIX: Détecter si la conversation est supprimée ou bloquée
    const isDeleted = errorStatus === 404 || errorMessage.toLowerCase().includes('not found')
    const isBlocked = errorStatus === 403 || errorMessage.toLowerCase().includes('blocked')
    const isInvalidId = !isValidId || !conversationId
    
    // HOTFIX: Message contextuel selon le type d'erreur
    let title = 'Oups, une erreur s\'est produite'
    let message = errorMessage
    let showRetry = false
    
    if (isInvalidId) {
      title = 'Conversation invalide'
      message = 'L\'identifiant de la conversation est invalide.'
    } else if (isDeleted) {
      title = 'Conversation supprimée'
      message = 'Cette conversation a été supprimée. Elle a peut-être été supprimée suite à un blocage ou un signalement.'
    } else if (isBlocked) {
      title = 'Conversation inaccessible'
      message = 'Vous ne pouvez pas accéder à cette conversation car l\'utilisateur a été bloqué.'
    } else {
      // Autres erreurs : permettre retry
      showRetry = true
    }
    
    // UX AMÉLIORÉ : Messages d'erreur plus clairs et guidants
    return (
      <div className="chat-conversation-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">
              {title.includes('introuvable') || title.includes('invalide') ? '🔍' : 
               title.includes('autorisé') || title.includes('interdit') ? '🚫' : '⚠️'}
            </div>
            <h2>{title}</h2>
            <p style={{ marginBottom: '1rem' }}>{message}</p>
            
            {/* UX AMÉLIORÉ : Guidance contextuelle selon le type d'erreur */}
            {title.includes('introuvable') && (
              <div style={{ 
                marginBottom: '1rem', 
                padding: '0.75rem', 
                backgroundColor: '#f0f9ff', 
                borderRadius: '8px',
                border: '1px solid #bae6fd'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1' }}>
                  💡 Cette conversation a peut-être été supprimée ou n'existe plus. 
                  Retournez à la liste de vos conversations pour voir les messages actifs.
                </p>
              </div>
            )}
            
            {title.includes('autorisé') && (
              <div style={{ 
                marginBottom: '1rem', 
                padding: '0.75rem', 
                backgroundColor: '#fef2f2', 
                borderRadius: '8px',
                border: '1px solid #fecaca'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#991b1b' }}>
                  💡 Vous n'avez pas accès à cette conversation. 
                  Cela peut arriver si l'un des participants a bloqué l'autre ou si la conversation a été supprimée.
                </p>
              </div>
            )}
            
            <div className="error-actions" style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              {showRetry && (
                <button
                  onClick={() => refetch()}
                  className="btn btn-primary"
                  disabled={isLoading}
                >
                  {isLoading ? (
                    <>
                      <span className="spinner-small"></span>
                      <span>Chargement...</span>
                    </>
                  ) : (
                    '🔄 Réessayer'
                  )}
                </button>
              )}
              <Link to="/chat" className="btn btn-outline">
                ← Retour aux conversations
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="chat-conversation-page">
      <div className="container">
        <div className="chat-header-actions">
          <button
            onClick={() => {
              if (window.history.length > 1) {
                navigate(-1)
              } else {
                navigate('/chat')
              }
            }}
            className="back-link"
          >
            Retour aux conversations
          </button>
          <div className="conversation-actions-wrapper">
            {/* 🔥 BUG 2 FIX : Ajouter blocage et signalement pour matchs ET activités */}
            {otherUserId && (conversationType === 'match' || conversationType === 'activity') && (
              <div className="conversation-actions">
                <BlockButton 
                  userId={otherUserId} 
                  isBlocked={isBlocked}
                  onBlockChange={(blocked) => {
                    setIsBlocked(blocked)
                    if (blocked) {
                      toast.success('Utilisateur bloqué. La conversation sera supprimée.')
                      setTimeout(() => navigate('/chat'), 1000)
                    }
                  }}
                />
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setShowReportModal(true)}
                  aria-label="Signaler cette conversation"
                >
                  🚨 Signaler
                </button>
              </div>
            )}
            <button
              type="button"
              className="btn btn-ghost btn-sm delete-conversation-btn"
              onClick={handleDeleteConversation}
              disabled={deleteConversationMutation.isPending}
              aria-label="Supprimer cette conversation"
            >
              {deleteConversationMutation.isPending ? 'Suppression...' : '🗑️ Supprimer'}
            </button>
          </div>
        </div>

        <LegalDisclaimer type="chat" />

        {/* AFFICHAGE INFOS INTERLOCUTEUR : Pour les conversations d'activité */}
        {conversationType === 'activity' && conversationInfo && (
          <div className="conversation-participant-info">
            <h3>Discussion avec</h3>
            <div className="participant-header-info">
              {conversationInfo.other_user_picture && (
                <LazyImage
                  src={getImageUrl(conversationInfo.other_user_picture)}
                  alt={conversationInfo.other_user_name || 'Utilisateur'}
                  className="participant-avatar-large"
                  placeholder={conversationInfo.other_user_name?.[0] || 'U'}
                />
              )}
              <div className="participant-details">
                <p className="participant-name-large">
                  {conversationInfo.other_user_name || 'Utilisateur'}
                </p>
                {conversationInfo.other_pet_name && (
                  <div className="participant-pet-info">
                    {conversationInfo.other_pet_picture && (
                      <LazyImage
                        src={getImageUrl(conversationInfo.other_pet_picture)}
                        alt={conversationInfo.other_pet_name}
                        className="pet-avatar-medium"
                        placeholder="🐾"
                      />
                    )}
                    <span className="pet-name-label">{conversationInfo.other_pet_name}</span>
                  </div>
                )}
                {conversationInfo.activity_title && (
                  <p className="activity-title-label">Activité : {conversationInfo.activity_title}</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 🔥 AFFICHAGE CHIENS : Afficher les chiens concernés par la conversation */}
        {conversationInfo?.other_pet_id && conversationType === 'match' && (
          <div className="conversation-pet-info">
            {conversationInfo.my_pet_name && conversationInfo.other_pet_name ? (
              <>
                <div className="conversation-pet-item">
                  <div className="conversation-pet-avatar">
                    <span className="pet-avatar-placeholder">🐾</span>
                  </div>
                  <div className="conversation-pet-details">
                    <span className="conversation-pet-label">Mon chien :</span>
                    <span className="conversation-pet-name">{conversationInfo.my_pet_name}</span>
                  </div>
                </div>
                <div className="conversation-pet-separator">↔</div>
                <div className="conversation-pet-item">
                  <div className="conversation-pet-avatar">
                    {conversationInfo.other_pet_picture ? (
                      <LazyImage 
                        src={getImageUrl(conversationInfo.other_pet_picture)} 
                        alt="Chien de l'autre utilisateur"
                        placeholder="🐾"
                      />
                    ) : (
                      <span className="pet-avatar-placeholder">🐾</span>
                    )}
                  </div>
                  <div className="conversation-pet-details">
                    <span className="conversation-pet-label">Leur chien :</span>
                    <span className="conversation-pet-name">
                      {conversationInfo.other_pet_name || 'Chien'}
                    </span>
                  </div>
                </div>
              </>
            ) : (
              <div className="conversation-pet-item">
                <div className="conversation-pet-avatar">
                  {conversationInfo.other_pet_picture ? (
                    <LazyImage 
                      src={getImageUrl(conversationInfo.other_pet_picture)} 
                      alt="Chien concerné"
                      placeholder="🐾"
                    />
                  ) : (
                    <span className="pet-avatar-placeholder">🐾</span>
                  )}
                </div>
                <div className="conversation-pet-details">
                  <span className="conversation-pet-label">Conversation concernant :</span>
                  <span className="conversation-pet-name">
                    {conversationInfo.other_pet_name || 'Chien'}
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="chat-container">
          <div className="messages-list">
            {isLoading ? (
              <div className="loading-state">Chargement...</div>
            ) : messages.length === 0 ? (
              <div className="empty-state">Aucun message. Commence la conversation !</div>
            ) : useVirtualization ? (
              // AUDIT 2025 : Liste virtualisée pour performance (messages longs)
              <VirtualizedList
                items={messages}
                itemHeight={80}
                height={listHeight}
                renderItem={({ item: msg, style }) => (
                  <div style={style} className="message-wrapper">
                    <MessageBubble
                      message={msg}
                      isOwnMessage={msg.sender_user_id === user?.id}
                      senderName={conversationInfo?.other_user_first_name || 'Utilisateur'}
                      senderPicture={conversationInfo?.other_user_picture}
                      onImageClick={setLightboxImage}
                    />
                  </div>
                )}
              />
            ) : (
              messages.map((msg) => (
                <MessageBubble
                  key={msg.id}
                  message={msg}
                  isOwnMessage={msg.sender_user_id === user?.id}
                  senderName={conversationInfo?.other_user_first_name || 'Utilisateur'}
                  senderPicture={conversationInfo?.other_user_picture}
                  onImageClick={setLightboxImage}
                />
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

          {otherUserTyping.isTyping && otherUserTyping.firstName && (
            <div className="typing-indicator" role="status">
              {otherUserTyping.firstName} est en train d'écrire…
            </div>
          )}

          <form onSubmit={handleSubmit} className="message-form">
            {selectedImage && (
              <div className="image-preview">
                <img src={URL.createObjectURL(selectedImage)} alt="Preview" />
                <button
                  type="button"
                  onClick={() => {
                    setSelectedImage(null)
                    setUploadProgress(0)
                    if (fileInputRef.current) fileInputRef.current.value = ''
                  }}
                  className="remove-image-btn"
                  disabled={sendMutation.isPending}
                >
                  ×
                </button>
                {sendMutation.isPending && uploadProgress > 0 && (
                  <div className="upload-progress">
                    <div className="progress-bar">
                      <div
                        className="progress-fill"
                        style={{ width: `${uploadProgress}%` }}
                      />
                    </div>
                    <span className="progress-text">{uploadProgress}%</span>
                  </div>
                )}
              </div>
            )}
            <div className="input-group">
              <input
                type="text"
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={isBlocked ? "Tu ne peux pas envoyer de message à un utilisateur bloqué" : "Tape ton message..."}
                disabled={sendMutation.isPending || isBlocked}
              />
              <label className="image-upload-btn" title="Ajouter une image" style={{ pointerEvents: isBlocked ? 'none' : 'auto', opacity: isBlocked ? 0.5 : 1 }}>
                📷
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  style={{ display: 'none' }}
                  disabled={isBlocked}
                />
              </label>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sendMutation.isPending || (!message.trim() && !selectedImage) || isBlocked}
              >
                {sendMutation.isPending ? (
                  <>
                    <span className="spinner-small"></span>
                    Envoi...
                  </>
                ) : (
                  'Envoyer'
                )}
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Lightbox pour les images */}
      {lightboxImage && (
        <div 
          className="lightbox-overlay"
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Fermer"
            >
              ×
            </button>
            <LazyImage src={lightboxImage} alt="Message agrandi" className="lightbox-image" />
          </div>
        </div>
      )}

      {/* Modal de signalement */}
      {showReportModal && otherUserId && (
        <ReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          reportedUserId={otherUserId}
          reportedPetId={otherPetId || null}
          onReportSuccess={() => {
            // 🔥 BUG 4 FIX : Fermer la conversation après signalement
            toast.success('Utilisateur signalé. La conversation sera supprimée.')
            setTimeout(() => navigate('/chat'), 1000)
          }}
        />
      )}
    </div>
  )
}

