import React, { useState, useRef, useEffect, useMemo, memo } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { chatApi, blockApi, reportApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useAdaptivePolling } from '@/hooks/useAdaptivePolling'
import { useRealtimeConnectionStatus } from '@/hooks/useRealtimeConnectionStatus'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import EmptyState from '@/components/EmptyState/EmptyState'
import AppIcon from '@/components/icons/AppIcon'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import ReportModal from '@/components/ReportModal/ReportModal'
import toast from 'react-hot-toast'
import './Chat.scss'

/*
  ConversationItem: composant memoisé pour chaque ligne de conversation.
  - Hooks et side-effects sont au top-level du composant.
  - Props minimales pour permettre une comparaison stable dans memo.
*/
const ConversationItem = memo(function ConversationItem({
  conversation,
  onDelete,
  onBlock,
  onReport,
}) {
  const [swipeOffset, setSwipeOffset] = useState(0)
  const [isSwiping, setIsSwiping] = useState(false)
  const [showReportModal, setShowReportModal] = useState(false)
  const [swipeAction, setSwipeAction] = useState(null) // 'delete' | 'block' | 'report' | null

  const itemRef = useRef(null)
  const startXRef = useRef(0)
  const currentXRef = useRef(0)
  const SWIPE_THRESHOLD = 80

  // Current user info (needed to compute otherUserId / otherPetId when type === 'match')
  const { user } = useAuthStore()
  const currentUserId = user?.id

  // Compute other user / pet ids (stable, pure calculation)
  let otherUserId = null
  let otherPetId = null
  if (conversation?.conversation_type === 'match') {
    if (conversation.other_user_id) otherUserId = conversation.other_user_id
    else if (conversation.user1_id && conversation.user2_id && currentUserId) {
      otherUserId = conversation.user1_id === currentUserId ? conversation.user2_id : conversation.user1_id
    }

    if (conversation.other_pet_id) otherPetId = conversation.other_pet_id
    else if (conversation.pet1_id && conversation.pet2_id && currentUserId) {
      const isUser1 = conversation.user1_id === currentUserId
      otherPetId = isUser1 ? conversation.pet2_id : conversation.pet1_id
    }
  }

  const canBlockOrReport = conversation?.conversation_type === 'match' && Boolean(otherUserId)

  /* Actions */
  const handleDelete = () => {
    if (window.confirm("Es-tu sûr de vouloir supprimer définitivement cette conversation ?\n\nCette action supprimera également le match associé et ne pourra pas être annulée.")) {
      onDelete(conversation.id)
      setSwipeOffset(0)
    }
  }

  const handleBlock = () => {
    if (!canBlockOrReport) return
    if (window.confirm("Êtes-Tu sûr de vouloir bloquer cet utilisateur ?\n\nLa conversation sera supprimée et Tu ne pourrez plus communiquer avec cette personne.")) {
      onBlock(otherUserId, conversation.id)
      setSwipeOffset(0)
    }
  }

  const handleReportOpen = () => setShowReportModal(true)
  const handleReportSubmit = (reportData) => {
    if (!otherUserId) return
    onReport(otherUserId, otherPetId, conversation.id, reportData)
    setSwipeOffset(0)
  }

  /* Touch handlers pour swipe */
  const handleTouchStart = (e) => {
    startXRef.current = e.touches[0].clientX
    currentXRef.current = startXRef.current
    setIsSwiping(true)
  }

  const handleTouchMove = (e) => {
    if (!isSwiping) return
    currentXRef.current = e.touches[0].clientX
    const diff = startXRef.current - currentXRef.current
    if (diff > 0) {
      const offset = Math.min(diff, 420)
      setSwipeOffset(offset)
      if (offset >= 280) setSwipeAction('delete')
      else if (offset >= 140) setSwipeAction('block')
      else if (offset >= 40) setSwipeAction('report')
      else setSwipeAction(null)
    } else {
      setSwipeOffset(0)
      setSwipeAction(null)
    }
  }

  const handleTouchEnd = () => {
    setIsSwiping(false)
    if (swipeOffset >= SWIPE_THRESHOLD) {
      if (swipeAction === 'delete') handleDelete()
      else if (swipeAction === 'block' && canBlockOrReport) handleBlock()
      else if (swipeAction === 'report' && canBlockOrReport) handleReportOpen()
      else {
        setSwipeOffset(0)
        setSwipeAction(null)
      }
    } else {
      setSwipeOffset(0)
      setSwipeAction(null)
    }
  }

  // Close swipe on outside click when opened
  useEffect(() => {
    if (swipeOffset <= 0) return
    const onDocClick = (e) => {
      if (itemRef.current && !itemRef.current.contains(e.target)) {
        setSwipeOffset(0)
        setSwipeAction(null)
      }
    }
    document.addEventListener('click', onDocClick)
    return () => document.removeEventListener('click', onDocClick)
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
          // prevent navigation when interacting with action buttons or during swipe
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
                <div className="avatar-placeholder">{conversation.other_user_first_name?.[0] || '🏃'}</div>
              )}
              <div className="avatar-badge-activity">🏃</div>
            </>
          ) : (
            <>
              {conversation.other_pet_picture ? (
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
                  : `${conversation.other_user_first_name || ''} ${conversation.other_user_last_name || ''}`.trim()
                }
              </h3>
              <div className="conversation-type-badge">
                {conversation.conversation_type === 'activity' ? (
                  <span className="badge badge-activity">🏃 Activité</span>
                ) : (
                  <>
                    <span className="badge badge-match">💝 Intérêt mutuel</span>
                    {/* 🎯 VISION PRODUIT : Badge "Rencontre en balade" si conversation démarrée pendant une balade */}
                    {conversation.started_during_walk && (
                      <span 
                        className="badge badge-walk" 
                        style={{
                          marginLeft: '0.5rem',
                          backgroundColor: 'rgba(16, 185, 129, 0.15)',
                          color: '#047857',
                          fontSize: '0.75rem',
                          padding: '0.25rem 0.5rem',
                          borderRadius: '6px',
                          fontWeight: 600
                        }}
                        title="Conversation démarrée pendant une balade"
                      >
                        🚶 Croisé en balade
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {conversation.last_message_at && (
              <span className="conversation-time">
                {new Date(conversation.last_message_at).toLocaleDateString('fr-FR', {
                  day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
                })}
              </span>
            )}
          </div>

          {conversation.conversation_type === 'match' && (
            <div className="conversation-participant-details">
              {conversation.other_user_first_name && (
                <div className="participant-info-line">
                  <span className="info-label">Avec :</span>
                  <span className="info-value">{conversation.other_user_first_name} {conversation.other_user_last_name}</span>
                </div>
              )}

              {conversation.my_pet_name && conversation.other_pet_name && (
                <div className="conversation-pets-info">
                  <span className="conversation-pets-label">{conversation.my_pet_name} ↔ {conversation.other_pet_name}</span>
                </div>
              )}

              {conversation.other_pet_name && !conversation.my_pet_name && (
                <div className="conversation-pets-info">
                  <span className="conversation-pets-label">Chien concerné : {conversation.other_pet_name}</span>
                </div>
              )}
            </div>
          )}

          {conversation.conversation_type === 'activity' && (
            <div className="conversation-participant-details">
              {conversation.other_user_first_name && (
                <div className="participant-info-line">
                  <span className="info-label">Avec :</span>
                  <span className="info-value">{conversation.other_user_first_name} {conversation.other_user_last_name}</span>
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

          <p className="conversation-preview">{conversation.last_message || 'Aucun message'}</p>
        </div>

        {/* 🔥 FIX : Menu 3 points pour actions rapides */}
        {/* <div className="conversation-menu-wrapper" ref={menuRef}>
          <button
            type="button"
            className="conversation-menu-trigger"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setShowMenu(!showMenu)
            }}
            aria-label="Menu d'actions"
            aria-expanded={showMenu}
          >
            <span className="menu-dots">⋯</span>
          </button>
          
          {showMenu && (
            <div className="conversation-menu-dropdown">
              {canBlockOrReport && (
                <>
                  <button
                    type="button"
                    className="menu-item"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setShowMenu(false)
                      handleReportOpen()
                    }}
                    disabled={isReporting}
                  >
                    <span className="menu-icon">🚨</span>
                    <span className="menu-text">Signaler</span>
                  </button>
                  
                  <button
                    type="button"
                    className="menu-item"
                    onClick={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      setShowMenu(false)
                      handleBlock()
                    }}
                    disabled={isBlocking}
                  >
                    <span className="menu-icon">🚫</span>
                    <span className="menu-text">Bloquer</span>
                  </button>
                </>
              )}
              
              <button
                type="button"
                className="menu-item menu-item-danger"
                onClick={(e) => {
                  e.preventDefault()
                  e.stopPropagation()
                  setShowMenu(false)
                  handleDelete()
                }}
                disabled={isDeleting}
              >
                <span className="menu-icon">🗑️</span>
                <span className="menu-text">Supprimer</span>
              </button>
            </div>
          )}
        </div>

        <div className="conversation-actions-buttons">
          {canBlockOrReport && (
            <>
              <button
                type="button"
                className="report-btn-visible"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleReportOpen() }}
                disabled={isReporting}
                title="Signaler cette conversation"
                aria-label="Signaler cette conversation"
              >🚨</button>

              <button
                type="button"
                className="block-btn-visible"
                onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleBlock() }}
                disabled={isBlocking}
                title="Bloquer cet utilisateur"
                aria-label="Bloquer cet utilisateur"
              >🚫</button>
            </>
          )}

          <button
            type="button"
            className="delete-btn-visible"
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDelete() }}
            disabled={isDeleting}
            title="Supprimer la conversation"
            aria-label="Supprimer la conversation"
          >🗑️</button>
        </div> */}

        {conversation.unread_count > 0 && <div className="unread-badge">{conversation.unread_count}</div>}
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

      {/* Background action zones (révélées par le swipe) */}
      {canBlockOrReport && (
        <>
          <div
            className={`conversation-action-zone conversation-report-action ${swipeAction === 'report' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleReportOpen() }}
          >
            <span className="action-icon">🚨</span>
            <span className="action-text">Signaler</span>
          </div>

          <div
            className={`conversation-action-zone conversation-block-action ${swipeAction === 'block' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleBlock() }}
          >
            <span className="action-icon">🚫</span>
            <span className="action-text">Bloquer</span>
          </div>
        </>
      )}

      <div
        className={`conversation-action-zone conversation-delete-action ${swipeAction === 'delete' ? 'active' : ''}`}
        onClick={(e) => { e.preventDefault(); e.stopPropagation(); handleDelete() }}
      >
        <span className="action-icon">🗑️</span>
        <span className="action-text">Supprimer</span>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // comparaison fine pour éviter re-renders inutiles
  const p = prevProps.conversation
  const n = nextProps.conversation
  return (
    p?.id === n?.id &&
    p?.last_message === n?.last_message &&
    p?.unread_count === n?.unread_count &&
    p?.updated_at === n?.updated_at &&
    prevProps.isDeleting === nextProps.isDeleting &&
    prevProps.isBlocking === nextProps.isBlocking &&
    prevProps.isReporting === nextProps.isReporting
  )
})
ConversationItem.displayName = 'ConversationItem'

/*
  Chat: composant principal
  - Tous les hooks sont au top-level et n'exécutent aucun hook conditionnellement.
  - Les états dépendant des données fetchées sont initialisés de façon défensive et mis à jour via useEffect.
*/
export default function Chat() {
  const queryClient = useQueryClient()
  const location = useLocation()
  
  // 🎨 UX POLISH : Récupérer le chien actif (avant les early returns)
  const { activePetId } = useActivePetStore()
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['conversations', 'matches'])

  // 🔥 INSTANTANÉ SANS SSE : polling rapide de la liste des conversations quand temps réel coupé
  const isActive = typeof document !== 'undefined' && !document.hidden
  const isRealtimeConnected = useRealtimeConnectionStatus()
  const conversationsPollingInterval = useAdaptivePolling(isActive, 2500)
  const conversationsRefetchInterval = isRealtimeConnected ? false : conversationsPollingInterval

  // UI state
  const [viewMode, setViewMode] = useState('matches') // 'matches' | 'activities'
  const [useVirtualizationForCurrent, setUseVirtualizationForCurrent] = useState(false)
  
  // 🔥 FIX P1 : Sauvegarder/restaurer la position de scroll
  const scrollPositionRef = useRef(0)
  const listRef = useRef(null) 

  // Liste height (SSR-safe)
  const listHeight = useMemo(() => {
    if (typeof window === 'undefined') return 600
    return Math.min(window.innerHeight - 200, 800)
  }, [])

  // Data fetching
  const { data, isLoading, error } = useQuery({
    queryKey: ['conversations'],
    queryFn: () => chatApi.getConversations(),
    staleTime: 30 * 1000, // 30s : sync serveur au focus/mount, cache persistant
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchOnMount: true,
    retry: 1,
    refetchInterval: conversationsRefetchInterval, // 🔥 INSTANTANÉ SANS SSE : ~1s quand temps réel coupé
    gcTime: 30 * 60 * 1000, // 30 min : cache conservé pour persistance (reload, liste à jour)
  })
  
  // Sauvegarder la position de scroll avant démontage
  useEffect(() => {
    const currentListRef = listRef.current
    return () => {
      if (currentListRef) {
        scrollPositionRef.current = currentListRef.scrollTop
      }
    }
  }, [])
  
  // Restaurer la position de scroll après chargement
  useEffect(() => {
    if (data && listRef.current && scrollPositionRef.current > 0) {
      // Utiliser setTimeout pour s'assurer que le DOM est rendu
      setTimeout(() => {
        if (listRef.current) {
          listRef.current.scrollTop = scrollPositionRef.current
        }
      }, 0)
    }
  }, [data])

  // Mutations (delete / block / report)
  const deleteMutation = useMutation({
    mutationFn: (conversationId) => chatApi.deleteConversation(conversationId),
    onMutate: async (conversationId) => {
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      const previous = queryClient.getQueryData(['conversations'])
      queryClient.setQueryData(['conversations'], (old) => {
        if (!old) return old
        if (Array.isArray(old)) return old.filter(c => c.id !== conversationId)
        if (old.data) return { ...old, data: old.data.filter(c => c.id !== conversationId) }
        return old
      })
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      return { previous }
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
    },
    onError: (err, vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['conversations'], ctx.previous)
      toast.error(err.response?.data?.error || 'Erreur lors de la suppression')
    }
  })

  const blockMutation = useMutation({
    mutationFn: ({ userId }) => blockApi.create({ blocked_user_id: userId }),
    onMutate: async ({ userId, conversationId }) => {
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      await queryClient.cancelQueries({ queryKey: ['blocks'] })
      await queryClient.cancelQueries({ queryKey: ['matches'] })

      const prevConversations = queryClient.getQueryData(['conversations'])
      const prevBlocks = queryClient.getQueryData(['blocks'])

      queryClient.setQueryData(['conversations'], old => {
        if (!old) return old
        const filterFn = (c) => {
          if (c.id === conversationId) return false
          if (c.other_user_id === userId) return false
          if (c.user1_id === userId || c.user2_id === userId) return false
          return true
        }
        if (Array.isArray(old)) return old.filter(filterFn)
        if (old.data) return { ...old, data: old.data.filter(filterFn) }
        return old
      })

      queryClient.removeQueries({ queryKey: ['messages', conversationId] })

      queryClient.setQueryData(['blocks'], old => {
        if (!old?.data) return old
        const newBlock = { id: Date.now(), blocker_user_id: null, blocked_user_id: userId, created_at: new Date().toISOString() }
        return { ...old, data: [...(old.data || []), newBlock] }
      })

      return { prevConversations, prevBlocks }
    },
    onSuccess: () => {
      toast.success("Utilisateur bloqué. La conversation a été supprimée.")
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['matching'] })
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false })
      
      queryClient.refetchQueries({ queryKey: ['conversations'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['blocks'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['matches'] }).catch(() => {})
      queryClient.invalidateQueries({ refetchType: 'active' })
    },
    onError: (err, vars, ctx) => {
      if (ctx?.prevConversations) queryClient.setQueryData(['conversations'], ctx.prevConversations)
      if (ctx?.prevBlocks) queryClient.setQueryData(['blocks'], ctx.prevBlocks)
      toast.error(err.response?.data?.error || 'Erreur lors du blocage')
    }
  })

  const reportMutation = useMutation({
    mutationFn: ({ userId, petId, reportData }) => reportApi.create({
      type: reportData?.type || 'harassment',
      description: reportData?.description || 'Signalement depuis la liste des conversations',
      reported_user_id: userId,
      reported_pet_id: petId || null,
    }),
    onMutate: async ({ userId, conversationId }) => {
      await queryClient.cancelQueries({ queryKey: ['conversations'] })
      const previous = queryClient.getQueryData(['conversations'])
      queryClient.setQueryData(['conversations'], old => {
        if (!old) return old
        const filterFn = (c) => {
          if (c.id === conversationId) return false
          if (c.other_user_id === userId) return false
          if (c.user1_id === userId || c.user2_id === userId) return false
          return true
        }
        if (Array.isArray(old)) return old.filter(filterFn)
        if (old.data) return { ...old, data: old.data.filter(filterFn) }
        return old
      })
      queryClient.removeQueries({ queryKey: ['messages', conversationId] })
      return { previous }
    },
    onSuccess: () => {
      toast.success('Signalement envoyé. La conversation a été supprimée.')
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['conversations'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['blocks'] })
      queryClient.invalidateQueries({ queryKey: ['messages'], exact: false })
      
      queryClient.refetchQueries({ queryKey: ['conversations'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['matches'] }).catch(() => {})
      queryClient.invalidateQueries({ refetchType: 'active' })
    },
    onError: (err, vars, ctx) => {
      if (ctx?.previous) queryClient.setQueryData(['conversations'], ctx.previous)
      toast.error(err.response?.data?.error || 'Erreur lors du signalement')
    }
  })

  /* --- callbacks exposés aux items --- */
  const handleDelete = (conversationId) => deleteMutation.mutate(conversationId)
  const handleBlock = (userId, conversationId) => blockMutation.mutate({ userId, conversationId })
  const handleReport = (userId, petId, conversationId, reportData) => reportMutation.mutate({ userId, petId, conversationId, reportData })

  /* Defensive data shapes */
  const conversations = data?.data ?? (Array.isArray(data) ? data : [])
  const matchConversations = conversations.filter(c => c.conversation_type === 'match' || !c.conversation_type)
  const activityConversations = conversations.filter(c => c.conversation_type === 'activity')
  
  // 🎯 VISION PRODUIT : Prioriser les conversations démarrées PENDANT une balade
  // Si une conversation a un flag started_during_walk ou une date récente pendant une balade, la mettre en avant
  const prioritizeWalkConversations = useMemo(() => {
    return (convs) => {
      const now = Date.now()
      const oneDayAgo = now - (24 * 60 * 60 * 1000)
      
      return [...convs].sort((a, b) => {
        // Priorité 1 : Conversations démarrées pendant une balade (flag ou date récente)
        const aIsWalkConversation = a.started_during_walk || 
          (a.created_at && new Date(a.created_at).getTime() > oneDayAgo && a.conversation_type === 'match')
        const bIsWalkConversation = b.started_during_walk || 
          (b.created_at && new Date(b.created_at).getTime() > oneDayAgo && b.conversation_type === 'match')
        
        if (aIsWalkConversation && !bIsWalkConversation) return -1
        if (!aIsWalkConversation && bIsWalkConversation) return 1
        
        // Priorité 2 : Messages non lus
        if (a.unread_count > 0 && b.unread_count === 0) return -1
        if (a.unread_count === 0 && b.unread_count > 0) return 1
        
        // Priorité 3 : Date de mise à jour (plus récent en premier)
        const aDate = a.updated_at ? new Date(a.updated_at).getTime() : 0
        const bDate = b.updated_at ? new Date(b.updated_at).getTime() : 0
        return bDate - aDate
      })
    }
  }, [])
  
  const displayedConversations = useMemo(() => {
    return prioritizeWalkConversations(
      viewMode === 'matches' ? matchConversations : activityConversations
    )
  }, [prioritizeWalkConversations, viewMode, matchConversations, activityConversations])

  /* Keep virtualization state in sync with displayed count */
  useEffect(() => { 
    setTimeout(() => {
      setUseVirtualizationForCurrent(displayedConversations.length > 20)
    }, 0)
  }, [displayedConversations.length])

  /* Read URL param once (top-level hook) */
  useEffect(() => {
    const searchParams = new URLSearchParams(location.search || '')
    const requestedType = searchParams.get('type')
    if (requestedType === 'activity') {
      setTimeout(() => {
        setViewMode('activities')
      }, 0)
    } else if (requestedType === 'match') {
      setTimeout(() => {
        setViewMode('matches')
      }, 0)
    }
  }, [location.search])

  /* --- Early UI states (loading / error) --- */
  // ✅ UX POLISH : État de chargement plus rassurant
  if (isLoading) {
    return (
      <div className="chat-page">
        <div className="container">
          <div className="loading-state">
            <LightLoader size="large" text="Chargement…" />
            <p className="chat-page__loading-hint">Ça ne prend que quelques instants.</p>
          </div>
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
            <h2>Problème de chargement</h2>
            <p style={{ marginBottom: '1rem' }}>
              {error.response?.data?.error || 'Une erreur est survenue lors du chargement.'}
            </p>
            <div style={{ 
              marginBottom: '1rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1' }}>
                💡 Vérifie ta connexion internet et réessaye. Si le problème persiste, contacte le support.
              </p>
            </div>
            <button
              onClick={() => {
                // 🔥 FEEDBACK INSTANTANÉ : Retry avec feedback visuel
                if ('vibrate' in navigator) {
                  navigator.vibrate(30)
                }
                queryClient.invalidateQueries({ queryKey: ['conversations'] })
                queryClient.refetchQueries({ queryKey: ['conversations'] })
              }}
              className="btn btn-primary"
              disabled={isLoading}
              aria-label="Réessayer de charger les conversations"
            >
              {isLoading ? '⏳ Chargement...' : 'Réessayer'}
            </button>
          </div>
        </div>
      </div>
    )
  }

  /* --- render main UI --- */
  return (
    <div className="chat-page">
      <div className="container">
        <div className="page-header">
          <h1>Tes conversations</h1>
          <p className="page-subtitle">
            Discute avec les maîtres après un match ou une sortie commune — tout est regroupé ici.
          </p>
          
          {/* 🎨 UX POLISH : Afficher le chien actif */}
          {activePetId && (
            <div className="chat-active-pet-display">
              <ActivePetBadge 
                variant="banner" 
                showLabel={true}
                showGender={true}
                showAge={true}
                showActiveBadge={true}
              />
            </div>
          )}
          
          {/* 🎨 UX POLISH : Encadré d'aide contextuel */}
          {conversations.length === 0 && (
            <ContextualHelp
              title="Comment recevoir des messages ?"
              content="Complète le profil de ton chien et explore les profils du quartier — les conversations arrivent après un match ou une activité commune."
              icon={<AppIcon name="discover" className="app-icon contextual-help-svg-icon" strokeWidth={1.65} />}
              variant="tip"
              dismissible={true}
            />
          )}
          <div className="page-header-actions">
            <div className="view-toggle" aria-label="Filtrer les conversations" role="tablist">
              <button
                className={viewMode === 'matches' ? 'active' : ''}
                onClick={() => setViewMode('matches')}
                role="tab"
                aria-selected={viewMode === 'matches'}
              >
                <AppIcon name="heart" className="app-icon chat-view-toggle-icon" strokeWidth={1.7} aria-hidden="true" />
                Intérêts mutuels {matchConversations.length > 0 && `(${matchConversations.length})`}
              </button>
              <button
                className={viewMode === 'activities' ? 'active' : ''}
                onClick={() => setViewMode('activities')}
                role="tab"
                aria-selected={viewMode === 'activities'}
              >
                <AppIcon name="activities" className="app-icon chat-view-toggle-icon" strokeWidth={1.7} aria-hidden="true" />
                Activités {activityConversations.length > 0 && `(${activityConversations.length})`}
              </button>
            </div>
            <div className="primary-actions">
              <Link to="/matching" className="btn btn-outline btn-sm">
                Explorer les profils
              </Link>
              <Link to="/activities" className="btn btn-ghost btn-sm">
                Voir les activités
              </Link>
            </div>
          </div>
        </div>

        {/* UX AMÉLIORÉ : États vides plus guidants et rassurants */}
        {conversations.length === 0 ? (
          <EmptyState
            className="chat-page__empty-state"
            visual={<AppIcon name="chat" className="app-icon" strokeWidth={1.5} />}
            title="Pas encore de messages"
            description="Les conversations s’ouvrent après un intérêt mutuel ou quand tu participes à une activité avec d’autres maîtres."
            tip={{
              variant: 'success',
              title: 'Pour décrocher ton premier message',
              body: '• Rends le profil de ton chien vivant (photos, description)\n• Passe par Découvrir pour liker des profils du quartier\n• Rejoins une sortie locale pour créer du lien',
            }}
          >
            <Link to="/near-me" className="btn btn-ghost btn-sm">
              Accueil
            </Link>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
            <Link to="/profile" className="btn btn-outline">
              Compléter mon profil
            </Link>
          </EmptyState>
        ) : displayedConversations.length === 0 ? (
          <EmptyState
            className="chat-page__empty-state"
            visual={
              <AppIcon
                name={viewMode === 'matches' ? 'heart' : 'activities'}
                className="app-icon"
                strokeWidth={1.5}
              />
            }
            title={
              viewMode === 'matches'
                ? 'Aucune conversation de match'
                : 'Aucune conversation d’activité'
            }
            description={
              viewMode === 'matches'
                ? 'Quand un like est réciproque, la discussion s’ouvre ici. En attendant, affine ton profil et explore le quartier.'
                : 'Les fils liés aux sorties apparaissent quand tu participes à une activité. Lance-toi : une balade groupée, c’est le meilleur prétexte.'
            }
            tip={{
              variant: 'accent',
              title: viewMode === 'matches' ? 'Astuce' : 'Pour avancer',
              body:
                viewMode === 'matches'
                  ? 'Les profils complets reçoivent plus de likes. Ose liker en premier : ça débloque souvent la glace.'
                  : 'Rejoins une activité près de chez toi ou propose la tienne — c’est le moyen le plus naturel de discuter.',
            }}
          >
            <Link to="/near-me" className="btn btn-ghost btn-sm">
              Accueil
            </Link>
            {viewMode === 'matches' ? (
              <Link to="/activities" className="btn btn-primary">
                <AppIcon name="location" className="app-icon btn-leading-icon" strokeWidth={1.7} />
                Sorties près de moi
              </Link>
            ) : (
              <Link to="/activities" className="btn btn-primary">
                Voir les activités
              </Link>
            )}
          </EmptyState>
        ) : (
          <div className="conversations-section">
            {useVirtualizationForCurrent ? (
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
              <div className="conversations-list" ref={listRef}>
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

