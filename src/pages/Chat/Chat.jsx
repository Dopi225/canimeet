import { useState, useRef, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi, blockApi, reportApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import { useAuthStore } from '@/store/authStore'
import BlockButton from '@/components/BlockButton/BlockButton'
import ReportModal from '@/components/ReportModal/ReportModal'
import toast from 'react-hot-toast'
import './Chat.scss'

// AUDIT 2025 : Composant mémorisé pour éviter re-renders inutiles
import { memo } from 'react'

// Composant pour une conversation avec swipe-to-delete et boutons d'action
const ConversationItem = memo(function ConversationItem({ 
  conversation, 
  onDelete, 
  onBlock, 
  onReport,
  isDeleting,
  isBlocking,
  isReporting  
}) {
  const [swipeOffset, setSwipeOffset] = useState(0)
  const [isSwiping, setIsSwiping] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [swipeAction, setSwipeAction] = useState(null) // 'delete', 'block', 'report'
  const itemRef = useRef(null)
  const startXRef = useRef(0)
  const currentXRef = useRef(0)
  const SWIPE_THRESHOLD = 80 // Distance minimale pour déclencher une action

  // Extraire les IDs nécessaires pour bloquer/signaler (seulement pour les conversations de match)
  // Pour les conversations de match, on a user1_id et user2_id, il faut déterminer lequel est l'autre utilisateur
  const { user } = useAuthStore()
  const currentUserId = user?.id
  
  let otherUserId = null
  let otherPetId = null
   
  if (conversation.conversation_type === 'match') {
    // Si on a directement other_user_id (dans certaines réponses)
    if (conversation.other_user_id) {
      otherUserId = conversation.other_user_id
    } else if (conversation.user1_id && conversation.user2_id && currentUserId) {
      // Déterminer l'autre utilisateur
      otherUserId = conversation.user1_id === currentUserId ? conversation.user2_id : conversation.user1_id
    }
    
    // Pour other_pet_id, on peut l'extraire depuis pet1_id ou pet2_id
    if (conversation.other_pet_id) {
      otherPetId = conversation.other_pet_id
    } else if (conversation.pet1_id && conversation.pet2_id && currentUserId) {
      // Déterminer le pet de l'autre utilisateur
      // Si user1_id est l'utilisateur actuel, alors pet2_id est le pet de l'autre
      const isUser1 = conversation.user1_id === currentUserId
      otherPetId = isUser1 ? conversation.pet2_id : conversation.pet1_id
    }
  }
  
  const canBlockOrReport = conversation.conversation_type === 'match' && otherUserId

  const handleDelete = () => {
    if (window.confirm('Êtes-vous sûr de vouloir supprimer définitivement cette conversation ?\n\nCette action supprimera également le match associé et ne pourra pas être annulée.')) {
      onDelete(conversation.id)
      setSwipeOffset(0)
    }
  }

  const handleBlock = () => {
    if (window.confirm('Êtes-vous sûr de vouloir bloquer cet utilisateur ?\n\nLa conversation sera supprimée et vous ne pourrez plus communiquer avec cette personne.')) {
      onBlock(otherUserId, conversation.id)
      setSwipeOffset(0)
    }
  }

  const handleReport = () => {
    setShowReportModal(true)
  }

  const handleReportSubmit = (reportData) => {
    if (otherUserId) {
      // Le callback onReport sera appelé avec les données du signalement
      // La modal se fermera automatiquement après succès via onClose dans ReportModal
      onReport(otherUserId, otherPetId, conversation.id, reportData)
      setSwipeOffset(0)
    }
  }

  const handleTouchStart = (e) => {
    startXRef.current = e.touches[0].clientX
    currentXRef.current = startXRef.current
    setIsSwiping(true)
  }

  const handleTouchMove = (e) => {
    if (!isSwiping) return
    currentXRef.current = e.touches[0].clientX
    const diff = startXRef.current - currentXRef.current
    
    // Permettre seulement le swipe vers la gauche (négatif)
    if (diff > 0) {
      const offset = Math.min(diff, 420) // Limiter à 420px pour 3 actions (140px chacune)
      setSwipeOffset(offset)
      
      // Déterminer quelle action révéler selon la distance
      if (offset >= 280) {
        setSwipeAction('delete')
      } else if (offset >= 140) {
        setSwipeAction('block')
      } else if (offset >= 40) {
        setSwipeAction('report')
      } else {
        setSwipeAction(null)
      }
    } else {
      setSwipeOffset(0)
      setSwipeAction(null)
    }
  }

  const handleTouchEnd = () => {
    setIsSwiping(false)
    
    // Si on a swipé assez loin, déclencher l'action correspondante
    if (swipeOffset >= SWIPE_THRESHOLD) {
      if (swipeAction === 'delete') {
        handleDelete()
      } else if (swipeAction === 'block' && canBlockOrReport) {
        handleBlock()
      } else if (swipeAction === 'report' && canBlockOrReport) {
        handleReport()
      } else {
        // Retourner à la position initiale si pas assez swipé
        setSwipeOffset(0)
        setSwipeAction(null)
      }
    } else {
      // Retourner à la position initiale si pas assez swipé
      setSwipeOffset(0)
      setSwipeAction(null)
    }
  }

  // Réinitialiser le swipe si on clique ailleurs
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (itemRef.current && !itemRef.current.contains(e.target) && swipeOffset > 0) {
        setSwipeOffset(0)
        setSwipeAction(null)
      }
    }
    
    if (swipeOffset > 0) {
      document.addEventListener('click', handleClickOutside)
      return () => document.removeEventListener('click', handleClickOutside)
    }
  }, [swipeOffset])

  return (
    <div
      ref={itemRef}
      className="conversation-item-wrapper"
      style={{ transform: `translateX(-${swipeOffset}px)` }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      <Link
        to={`/chat/${conversation.id}${conversation.conversation_type === 'activity' ? '?type=activity' : ''}`}
        className="conversation-item"
        onClick={(e) => {
          // Empêcher la navigation si on est en train de swiper ou si on clique sur un bouton d'action
          if (swipeOffset > 0 || e.target.closest('.conversation-actions-buttons') || e.target.closest('.conversation-action-zone')) {
            e.preventDefault()
            setSwipeOffset(0)
            setSwipeAction(null)
          }
        }}
      >
        <div className="conversation-avatar">
          {conversation.conversation_type === 'activity' ? (
            <>
              {conversation.other_user_picture ? (
                <LazyImage 
                  src={getImageUrl(conversation.other_user_picture)} 
                  alt={conversation.other_user_first_name || 'Participant'} 
                  placeholder={conversation.other_user_first_name?.[0] || '🏃'} 
                />
              ) : (
                <div className="avatar-placeholder">
                  {conversation.other_user_first_name?.[0] || '🏃'}
                </div>
              )}
              <div className="avatar-badge-activity">🏃</div>
            </>
          ) : (
            <>
              {getImageUrl(conversation.other_pet_picture) ? (
            <LazyImage src={getImageUrl(conversation.other_pet_picture)} alt="Pet" placeholder="🐾" />
          ) : (
            <div className="avatar-placeholder">🐾</div>
              )}
              {conversation.other_user_picture && (
                <div className="avatar-user-overlay">
                  <LazyImage 
                    src={getImageUrl(conversation.other_user_picture)} 
                    alt={conversation.other_user_first_name || 'Utilisateur'} 
                    placeholder={conversation.other_user_first_name?.[0] || '👤'} 
                  />
                </div>
              )}
            </>
          )}
        </div>
        <div className="conversation-content">
          <div className="conversation-header">
            <div className="conversation-header-main">
            <h3>
              {conversation.conversation_type === 'activity' 
                  ? conversation.activity_title || 'Activité'
                : `${conversation.other_user_first_name} ${conversation.other_user_last_name}`
              }
            </h3>
              <div className="conversation-type-badge">
                {conversation.conversation_type === 'activity' ? (
                  <span className="badge badge-activity">🏃 Activité</span>
                ) : (
                  <span className="badge badge-match">🐶 Match</span>
                )}
              </div>
            </div>
            {conversation.last_message_at && (
              <span className="conversation-time">
                {new Date(conversation.last_message_at).toLocaleDateString('fr-FR', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit'
                })}
              </span>
            )}
          </div>
          
          {conversation.conversation_type === 'match' && (
            <div className="conversation-participant-details">
              {conversation.other_user_first_name && (
                <div className="participant-info-line">
                  <span className="info-label">Avec :</span>
                  <span className="info-value">
                    {conversation.other_user_first_name} {conversation.other_user_last_name}
                  </span>
                </div>
              )}
              {conversation.my_pet_name && conversation.other_pet_name && (
                <div className="conversation-pets-info">
                  <span className="conversation-pets-label">
                    {conversation.my_pet_name} ↔ {conversation.other_pet_name}
                  </span>
                </div>
              )}
              {conversation.other_pet_name && !conversation.my_pet_name && (
            <div className="conversation-pets-info">
              <span className="conversation-pets-label">
                    Chien concerné : {conversation.other_pet_name}
                  </span>
                </div>
              )}
            </div>
          )}
          
          {conversation.conversation_type === 'activity' && (
            <div className="conversation-participant-details">
              {conversation.other_user_first_name && (
                <div className="participant-info-line">
                  <span className="info-label">Avec :</span>
                  <span className="info-value">
                    {conversation.other_user_first_name} {conversation.other_user_last_name}
              </span>
                </div>
              )}
              {conversation.activity_title && (
                <div className="activity-info-line">
                  <span className="info-label">Activité :</span>
                  <span className="info-value">{conversation.activity_title}</span>
                </div>
              )}
            </div>
          )}
          
          <p className="conversation-preview">
            {conversation.last_message || 'Aucun message'}
          </p>
        </div>
        <div className="conversation-actions-buttons">
          {canBlockOrReport && (
            <>
              <button
                type="button"
                className="report-btn-visible"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleReport()
                }}
                disabled={isReporting}
                title="Signaler cette conversation"
                aria-label="Signaler cette conversation"
              >
                🚨
              </button>
              <button
                type="button"
                className="block-btn-visible"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  handleBlock()
                }}
                disabled={isBlocking}
                title="Bloquer cet utilisateur"
                aria-label="Bloquer cet utilisateur"
              >
                🚫
              </button>
            </>
          )}
          <button
            type="button"
            className="delete-btn-visible"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              handleDelete()
            }}
            disabled={isDeleting}
            title="Supprimer la conversation"
            aria-label="Supprimer la conversation"
          >
            🗑️
          </button>
        </div>
        {conversation.unread_count > 0 && (
          <div className="unread-badge">{conversation.unread_count}</div>
        )}
      </Link>
      {showReportModal && canBlockOrReport && (
        <ReportModal
          isOpen={showReportModal}
          onClose={() => setShowReportModal(false)}
          reportedUserId={otherUserId}
          reportedPetId={otherPetId}
          onReportSuccess={handleReportSubmit}
        />
      )}
      
      {/* Zones d'action en arrière-plan révélées par le swipe */}
      {canBlockOrReport && (
        <>
          <div 
            className={`conversation-action-zone conversation-report-action ${swipeAction === 'report' ? 'active' : ''}`}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              handleReport()
            }}
          >
            <span className="action-icon">🚨</span>
            <span className="action-text">Signaler</span>
          </div>
          <div 
            className={`conversation-action-zone conversation-block-action ${swipeAction === 'block' ? 'active' : ''}`}
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              handleBlock()
            }}
          >
            <span className="action-icon">🚫</span>
            <span className="action-text">Bloquer</span>
          </div>
        </>
      )}
      <div 
        className={`conversation-action-zone conversation-delete-action ${swipeAction === 'delete' ? 'active' : ''}`}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          handleDelete()
        }}
      >
        <span className="action-icon">🗑️</span>
        <span className="action-text">Supprimer</span>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // AUDIT 2025 : Comparaison personnalisée pour éviter re-renders inutiles
  const prev = prevProps.conversation
  const next = nextProps.conversation
  return (
    prev.id === next.id &&
    prev.last_message === next.last_message &&
    prev.unread_count === next.unread_count &&
    prev.updated_at === next.updated_at &&
    prevProps.isDeleting === nextProps.isDeleting &&
    prevProps.isBlocking === nextProps.isBlocking &&
    prevProps.isReporting === nextProps.isReporting
  )
})

ConversationItem.displayName = 'ConversationItem'

export default function Chat() {
  const queryClient = useQueryClient()
  const [viewMode, setViewMode] = useState('matches') // 'matches' | 'activities'
  
  const { data, isLoading, error } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatApi.getConversations(),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  const deleteMutation = useMutation({
    mutationFn: (conversationId) => chatApi.deleteConversation(conversationId),
    onMutate: async (conversationId) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot de la valeur précédente
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // Mise à jour optimiste : supprimer la conversation du cache
      queryClient.setQueryData(['conversations'], (oldData) => {
        // Gérer différents formats de réponse
        if (Array.isArray(oldData)) {
          return oldData.filter(c => c.id !== conversationId)
        }
        if (oldData?.data) {
          return {
            ...oldData,
            data: oldData.data.filter(c => c.id !== conversationId)
          }
        }
        return oldData
      })
      
      // Supprimer aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      
      return { previousConversations }
    },
    onSuccess: () => {
      toast.success('Conversation supprimée')
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ refetchType: 'active' })
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    },
  })

  const handleDelete = (conversationId) => {
    deleteMutation.mutate(conversationId)
  }

  const blockMutation = useMutation({
    mutationFn: ({ userId }) => blockApi.create({ blocked_user_id: userId }),
    onMutate: async ({ userId, conversationId }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      await queryClient.cancelQueries({ queryKey: ['blocks'] })
      await queryClient.cancelQueries({ queryKey: ['matches'] })
      
      // Snapshot des valeurs précédentes
      const previousConversations = queryClient.getQueryData(['conversations'])
      const previousBlocks = queryClient.getQueryData(['blocks'])
      
      // Mise à jour optimiste : supprimer la conversation du cache
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (Array.isArray(oldData)) {
          // Filtrer par conversationId ET par userId (pour supprimer toutes les conversations avec cet utilisateur)
          return oldData.filter(c => {
            if (c.id === conversationId) return false
            if (c.other_user_id === userId) return false
            if (c.user1_id === userId || c.user2_id === userId) return false
            return true
          })
        }
        if (oldData?.data) {
          return {
            ...oldData,
            data: oldData.data.filter(c => {
              if (c.id === conversationId) return false
              if (c.other_user_id === userId) return false
              if (c.user1_id === userId || c.user2_id === userId) return false
              return true
            })
          }
        }
        return oldData
      })
      
      // Supprimer aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      
      // Mise à jour optimiste : ajouter le blocage
      queryClient.setQueryData(['blocks'], (oldData) => {
        if (!oldData?.data) return oldData
        const newBlock = {
          id: Date.now(),
          blocker_user_id: null,
          blocked_user_id: userId,
          created_at: new Date().toISOString()
        }
        return {
          ...oldData,
          data: [...(oldData.data || []), newBlock]
        }
      })
      
      return { previousConversations, previousBlocks }
    },
    onSuccess: () => {
      toast.success('Utilisateur bloqué. La conversation a été supprimée.')
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['matching'] })
      queryClient.invalidateQueries({ refetchType: 'active' })
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      if (context?.previousBlocks) {
        queryClient.setQueryData(['blocks'], context.previousBlocks)
      }
      toast.error(error.response?.data?.error || 'Erreur lors du blocage')
    },
  })

  const reportMutation = useMutation({
    mutationFn: ({ userId, petId, reportData }) => reportApi.create({
      type: reportData?.type || 'harassment',
      description: reportData?.description || 'Signalement depuis la liste des conversations',
      reported_user_id: userId,
      reported_pet_id: petId || null
    }),
    onMutate: async ({ userId, conversationId }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      
      // Snapshot de la valeur précédente
      const previousConversations = queryClient.getQueryData(['conversations'])
      
      // Mise à jour optimiste : supprimer la conversation du cache
      // Le backend supprime automatiquement la conversation lors du signalement d'un utilisateur
      queryClient.setQueryData(['conversations'], (oldData) => {
        if (Array.isArray(oldData)) {
          // Filtrer par conversationId ET par userId (pour supprimer toutes les conversations avec cet utilisateur)
          return oldData.filter(c => {
            // Supprimer la conversation spécifique
            if (c.id === conversationId) return false
            // Supprimer aussi les autres conversations avec cet utilisateur
            if (c.other_user_id === userId) return false
            if (c.user1_id === userId || c.user2_id === userId) return false
            return true
          })
        }
        if (oldData?.data) {
          return {
            ...oldData,
            data: oldData.data.filter(c => {
              if (c.id === conversationId) return false
              if (c.other_user_id === userId) return false
              if (c.user1_id === userId || c.user2_id === userId) return false
              return true
            })
          }
        }
        return oldData
      })
      
      // Supprimer aussi les messages de cette conversation
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      
      return { previousConversations }
    },
    onSuccess: () => {
      toast.success('Signalement envoyé. La conversation a été supprimée.')
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ refetchType: 'active' })
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousConversations) {
        queryClient.setQueryData(['conversations'], context.previousConversations)
      }
      toast.error(error.response?.data?.error || 'Erreur lors du signalement')
    },
  })

  const handleBlock = (userId, conversationId) => {
    blockMutation.mutate({ userId, conversationId })
  }

  const handleReport = (userId, petId, conversationId, reportData) => {
    reportMutation.mutate({ userId, petId, conversationId, reportData })
  }

  // Calculer la hauteur de la liste AVANT les early returns (règle des hooks)
  const listHeight = useMemo(() => {
    if (typeof window === 'undefined') return 600
    return Math.min(window.innerHeight - 200, 800)
  }, [])

  if (isLoading) {
    return (
      <div className="chat-page">
        <div className="container">
          <div className="loading-state">Chargement des conversations...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="chat-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p>{error.response?.data?.error || 'Impossible de charger les conversations'}</p>
          </div>
        </div>
      </div>
    )
  }

  // Gérer la réponse paginée ou simple
  const conversations = data?.data || (Array.isArray(data) ? data : [])

  // Séparer les conversations par type
  const matchConversations = conversations.filter(c => c.conversation_type === 'match' || !c.conversation_type)
  const activityConversations = conversations.filter(c => c.conversation_type === 'activity')

  // AUDIT 2025 : Virtualisation pour listes > 20 conversations
  const useVirtualization = conversations.length > 20

  // Déterminer quelle liste afficher selon le mode
  const displayedConversations = viewMode === 'matches' ? matchConversations : activityConversations
  const useVirtualizationForCurrent = displayedConversations.length > 20

  return (
    <div className="chat-page">
      <div className="container">
        <div className="page-header">
        <h1>Messages</h1>
          <div className="page-header-actions">
            <div className="view-toggle">
              <button
                className={viewMode === 'matches' ? 'active' : ''}
                onClick={() => setViewMode('matches')}
              >
                <span className="toggle-icon">🐶</span>
                Matchs {matchConversations.length > 0 && `(${matchConversations.length})`}
              </button>
              <button
                className={viewMode === 'activities' ? 'active' : ''}
                onClick={() => setViewMode('activities')}
              >
                <span className="toggle-icon">🏃</span>
                Activités {activityConversations.length > 0 && `(${activityConversations.length})`}
              </button>
            </div>
          </div>
        </div>

        {conversations.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💬</div>
            <h2>Aucune conversation</h2>
            <p>Commencez à matcher pour discuter avec d'autres propriétaires</p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 CaniMeet est en lancement progressif. Les conversations arrivent au fur et à mesure 
              que vous créez des matches. Votre patience est précieuse !
            </p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : displayedConversations.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">{viewMode === 'matches' ? '🐶' : '🏃'}</div>
            <h2>Aucune conversation {viewMode === 'matches' ? 'de match' : 'd\'activité'}</h2>
            <p>
              {viewMode === 'matches' 
                ? 'Commencez à matcher pour discuter avec d\'autres propriétaires'
                : 'Rejoignez une activité pour discuter avec les participants'
              }
            </p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 CaniMeet est en lancement progressif. Les conversations arrivent au fur et à mesure 
              que la communauté grandit. Votre patience est précieuse !
            </p>
            {viewMode === 'matches' ? (
              <Link to="/matching" className="btn btn-primary">
                Découvrir des profils
              </Link>
            ) : (
              <Link to="/activities" className="btn btn-primary">
                Voir les activités
              </Link>
            )}
          </div>
        ) : (
          <div className="conversations-section">
            {useVirtualizationForCurrent ? (
          // AUDIT 2025 : Liste virtualisée pour performance
          <VirtualizedList
                items={displayedConversations}
                itemHeight={140}
            height={listHeight}
            renderItem={({ item: conversation, style }) => (
              <div style={style} className="conversation-item-wrapper">
                <ConversationItem
                  conversation={conversation}
                  onDelete={handleDelete}
                  onBlock={handleBlock}
                  onReport={handleReport}
                  isDeleting={deleteMutation.isPending}
                  isBlocking={blockMutation.isPending}
                  isReporting={reportMutation.isPending}
                />
              </div>
            )}
          />
        ) : (
          <div className="conversations-list">
                {displayedConversations.map((conversation) => (
              <ConversationItem
                key={conversation.id}
                conversation={conversation}
                onDelete={handleDelete}
                onBlock={handleBlock}
                onReport={handleReport}
                isDeleting={deleteMutation.isPending}
                isBlocking={blockMutation.isPending}
                isReporting={reportMutation.isPending}
              />
            ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

