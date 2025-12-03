import { useState, useEffect, useRef } from 'react'
import { useParams, Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi, blockApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import { moderationReminders } from '@/services/moderationReminders'
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import BlockButton from '@/components/BlockButton/BlockButton'
import ReportModal from '@/components/ReportModal/ReportModal'
import { useAdaptivePolling } from '@/hooks/useAdaptivePolling'
import toast from 'react-hot-toast'
import './ChatConversation.scss'

export default function ChatConversation() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [message, setMessage] = useState('')
  const messagesEndRef = useRef(null)
  
  // Détecter le type de conversation depuis l'URL
  const searchParams = new URLSearchParams(window.location.search)
  const conversationType = searchParams.get('type') || 'match'

  const isActive = !document.hidden
  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  // Toujours appeler le hook (règle des hooks React)
  const adaptiveInterval = useAdaptivePolling(isActive, 5000)
  const messagesInterval = !isRealtimeConnected ? adaptiveInterval : false

  const { data, isLoading } = useQuery({
    queryKey: ['messages', id, conversationType],
    queryFn: () => chatApi.getMessages(Number(id), { type: conversationType }),
    refetchInterval: messagesInterval,
    refetchOnWindowFocus: true, // Rafraîchir quand on revient sur la fenêtre
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 60000, // Garder en cache 60s
  })

  const sendMutation = useMutation({
    mutationFn: async (data) => {
      try {
        return await chatApi.sendMessage(Number(id), data, conversationType)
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
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['messages', id, conversationType] })
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot des valeurs précédentes
      const previousMessages = queryClient.getQueryData(['messages', id, conversationType])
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
      
      // Ajouter le message temporaire immédiatement
      queryClient.setQueryData(['messages', id, conversationType], (oldData) => {
        if (!oldData) return { data: [tempMessage] }
        
        // Vérifier si le message n'existe pas déjà
        const exists = oldData.data?.some(msg => 
          msg.id === tempMessage.id || 
          (msg.message_text === tempMessage.message_text && msg.sender_user_id === tempMessage.sender_user_id)
        )
        if (exists) return oldData
        
        return {
          ...oldData,
          data: [...(oldData.data || []), tempMessage]
        }
      })
      
      // Scroll vers le bas immédiatement
      setTimeout(() => {
        messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
      }, 50)
      
      return { previousMessages, previousConversations, tempMessage }
    },
    onSuccess: (response, variables, context) => {
      setMessage('')
      
      // Remplacer le message temporaire par le vrai message
      if (response.success && response.data) {
        const newMessage = response.data
        
        queryClient.setQueryData(['messages', id, conversationType], (oldData) => {
          if (!oldData) return { data: [newMessage] }
          
          // Remplacer le message temporaire par le vrai message
          const filteredData = oldData.data?.filter(msg => 
            !msg.is_temp || msg.id !== context?.tempMessage?.id
          ) || []
          
          // Vérifier si le message n'existe pas déjà
          const exists = filteredData.some(msg => msg.id === newMessage.id)
          if (exists) {
            return oldData
          }
          
          return {
            ...oldData,
            data: [...filteredData, newMessage]
          }
        })
        
        // Scroll vers le bas immédiatement
        setTimeout(() => {
          messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
        }, 100)
      }
      
      // CRITIQUE : Invalider et refetch immédiat avec plusieurs tentatives
      queryClient.invalidateQueries({ queryKey: ['messages', id, conversationType] })
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      
      const refetchAll = async () => {
        try {
          await queryClient.refetchQueries({ queryKey: ['messages', id, conversationType] })
          await queryClient.refetchQueries({ queryKey: ['conversations'], exact: false })
        } catch (error) {
          console.error('Erreur lors du refetch:', error)
        }
      }
      
      refetchAll()
      setTimeout(() => refetchAll(), 200)
      setTimeout(() => refetchAll(), 500)
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousMessages) {
        queryClient.setQueryData(['messages', id, conversationType], context.previousMessages)
      }
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      
      if (error.isOffline) {
        toast.success('Message mis en queue. Il sera envoyé dès que la connexion reviendra.', {
          icon: '📤',
          duration: 3000
        })
      } else {
        toast.error(error.response?.data?.error || 'Erreur lors de l\'envoi')
      }
    },
  })

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [data])

  // Afficher le rappel de modération une fois au chargement (avec possibilité de fermer)
  const [reminderDismissed, setReminderDismissed] = useState(false)
  const reminderToastIdRef = useRef(null)
  
  useEffect(() => {
    // Ne pas afficher si tous les rappels sont désactivés
    if (moderationReminders.areAllRemindersDisabled()) {
      return
    }
    
    const reminder = moderationReminders.chatMessage()
    
    // Ne pas afficher si ce rappel spécifique est désactivé
    if (moderationReminders.isReminderDisabled(reminder.key)) {
      return
    }
    
    // Vérifier si l'utilisateur a déjà fermé le rappel dans cette session
    const hasSeenReminder = sessionStorage.getItem('chatModerationReminder')
    const hasDismissedReminder = sessionStorage.getItem('chatModerationReminderDismissed')
    
    // Ne pas afficher si déjà vu ET fermé dans cette session
    if (hasSeenReminder && hasDismissedReminder) {
      return
    }
    
    if (!hasSeenReminder && !reminderDismissed) {
      // Créer un message avec bouton de fermeture
      const message = reminder.link 
        ? `${reminder.message}\n\n👉 ${reminder.linkText}`
        : reminder.message
      
      const toastId = toast(message, {
        duration: 10000, // 10 secondes
        position: 'top-right',
        icon: 'ℹ️',
        action: {
          label: 'Ne plus afficher',
          onClick: () => {
            setReminderDismissed(true)
            sessionStorage.setItem('chatModerationReminderDismissed', 'true')
            // Désactiver ce rappel spécifique
            moderationReminders.disableReminder(reminder.key)
          }
        },
        onClick: reminder.link ? () => {
          window.location.href = reminder.link
        } : undefined
      })
      
      reminderToastIdRef.current = toastId
      sessionStorage.setItem('chatModerationReminder', 'true')
    }
  }, [reminderDismissed])

  const [selectedImage, setSelectedImage] = useState(null)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef(null)
  const [lightboxImage, setLightboxImage] = useState(null)

  const handleSubmit = (e) => {
    e.preventDefault()
    if (message.trim() || selectedImage) {
      // Simuler la progression de l'upload
      setUploadProgress(0)
      const progressInterval = setInterval(() => {
        setUploadProgress(prev => {
          if (prev >= 90) {
            clearInterval(progressInterval)
            return 90
          }
          return prev + 10
        })
      }, 100)

      sendMutation.mutate(
        { 
          message_text: message,
          image: selectedImage 
        },
        {
          onSuccess: () => {
            clearInterval(progressInterval)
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
            clearInterval(progressInterval)
            setUploadProgress(0)
          }
        }
      )
    }
  }

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0]
    if (file) {
      // Vérifier la taille (max 5MB)
      if (file.size > 5 * 1024 * 1024) {
        toast.error('L\'image est trop volumineuse (max 5MB)')
        return
      }
      setSelectedImage(file)
    }
  }

  // Extraire les messages et les infos de conversation
  const messages = data?.data || []
  const conversationInfo = data?.conversation_info || null
  const otherUserId = conversationInfo?.other_user_id || null
  const otherPetId = conversationInfo?.other_pet_id || null

  const [showReportModal, setShowReportModal] = useState(false)
  const [isBlocked, setIsBlocked] = useState(false)

  // Vérifier si l'utilisateur est bloqué
  const { data: blocksData } = useQuery({
    queryKey: ['blocks'],
    queryFn: () => blockApi.getAll(),
    enabled: !!otherUserId,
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
    mutationFn: () => chatApi.deleteConversation(Number(id)),
    onMutate: async () => {
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      await queryClient.cancelQueries({ queryKey: ['messages', id] })
      
      // Snapshot de la valeur précédente
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // Mise à jour optimiste : supprimer la conversation du cache
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(c => c.id !== Number(id))
        }
      })
      
      // Supprimer aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', id] })
      
      return { previousConversations }
    },
    onSuccess: () => {
      toast.success('Conversation supprimée')
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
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
    if (window.confirm('Êtes-vous sûr de vouloir supprimer définitivement cette conversation ?\n\nCette action supprimera également le match associé et ne pourra pas être annulée.')) {
      deleteConversationMutation.mutate()
    }
  }

  return (
    <div className="chat-conversation-page">
      <div className="container">
        <div className="chat-header-actions">
          <Link to="/chat" className="back-link">← Retour aux conversations</Link>
          <div className="conversation-actions-wrapper">
            {conversationType === 'match' && otherUserId && (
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

        <div className="chat-container">
          <div className="messages-list">
            {isLoading ? (
              <div className="loading-state">Chargement des messages...</div>
            ) : messages.length === 0 ? (
              <div className="empty-state">Aucun message. Commencez la conversation !</div>
            ) : (
              messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`message ${msg.sender_user_id === user?.id ? 'message-sent' : 'message-received'}`}
                >
                  {msg.message_type === 'image' && msg.media_url && (
                    <img 
                      src={getImageUrl(msg.media_url)} 
                      alt="Message" 
                      className="message-image"
                      onClick={() => setLightboxImage(getImageUrl(msg.media_url))}
                      style={{ cursor: 'pointer' }}
                    />
                  )}
                  {msg.message_text && (
                    <p style={{ 
                      whiteSpace: 'pre-wrap', 
                      wordBreak: 'break-word',
                      overflowWrap: 'break-word',
                      maxWidth: '100%'
                    }}>
                      {msg.message_text}
                    </p>
                  )}
                  <span className="message-time">
                    {new Date(msg.created_at).toLocaleTimeString()}
                  </span>
                </div>
              ))
            )}
            <div ref={messagesEndRef} />
          </div>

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
                placeholder="Tapez votre message..."
                disabled={sendMutation.isPending}
              />
              <label className="image-upload-btn" title="Ajouter une image">
                📷
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleImageSelect}
                  style={{ display: 'none' }}
                />
              </label>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={sendMutation.isPending || (!message.trim() && !selectedImage)}
              >
                Envoyer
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
            <img src={lightboxImage} alt="Message agrandi" className="lightbox-image" />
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
        />
      )}
    </div>
  )
}

