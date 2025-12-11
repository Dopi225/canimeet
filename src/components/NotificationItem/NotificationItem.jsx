import { useState, memo } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import { useActivePetStore } from '@/store/activePetStore'
import './NotificationItem.scss'

// AUDIT 2025 : Mémorisation pour éviter re-renders inutiles
const NotificationItem = memo(function NotificationItem({ 
  notification, 
  onMarkAsRead, 
  onDelete,
  isDeleting 
}) {
  const navigate = useNavigate()
  const location = useLocation()
  const { activePetId } = useActivePetStore()
  const [swipeStart, setSwipeStart] = useState(null)
  const [swipeOffset, setSwipeOffset] = useState(0)
  const [isDeletingLocal, setIsDeletingLocal] = useState(false)
  const [hasError, setHasError] = useState(false)
  
  // 🔥 BUG 2 FIX : Vérifier que la notification est valide
  if (!notification || !notification.id || !notification.title) {
    // Notification invalide, ne pas l'afficher
    return null
  }
  
  const handleTouchStart = (e) => {
    try {
      setSwipeStart(e.touches[0].clientX)
    } catch (error) {
      console.error('Error in handleTouchStart:', error)
      setHasError(true)
    }
  }
  
  const handleTouchMove = (e) => {
    try {
      if (swipeStart === null) return
      const diff = swipeStart - e.touches[0].clientX
      if (diff > 0) {
        setSwipeOffset(Math.min(diff, 100))
      }
    } catch (error) {
      console.error('Error in handleTouchMove:', error)
      setHasError(true)
    }
  }
  
  const handleTouchEnd = () => {
    try {
      if (swipeOffset > 50) {
        setIsDeletingLocal(true)
        onDelete(notification.id, () => {
          setIsDeletingLocal(false)
          setSwipeOffset(0)
          setSwipeStart(null)
        })
      } else {
        setSwipeOffset(0)
        setSwipeStart(null)
      }
    } catch (error) {
      console.error('Error in handleTouchEnd:', error)
      setHasError(true)
    }
  }
  
  const handleClick = (e) => {
    try {
      // Ne pas déclencher la navigation si on swipe ou clique sur le bouton de suppression
      if (swipeOffset > 0 || e.target.closest('.notification-delete-btn')) {
        return
      }
      if (!notification.is_read) {
        onMarkAsRead(notification.id)
      }
      // Rediriger selon le type, en conservant le chien actif courant (pas de reset)
      if (notification.type === 'match' && notification.related_conversation_id) {
        navigate(`/chat/${notification.related_conversation_id}?type=match`, {
          state: { activePetId }
        })
      } else if (notification.type === 'activity' && notification.related_activity_id) {
        navigate(`/activities/${notification.related_activity_id}`, {
          state: { activePetId }
        })
      }
    } catch (error) {
      console.error('Error in handleClick:', error)
      setHasError(true)
    }
  }
  
  // 🔥 BUG 2 FIX : Si erreur, ne pas afficher la notification
  if (hasError) {
    return null
  }
  
  // 🔥 BUG 2 FIX : Isoler le rendu avec try/catch
  try {
    return (
    <div
      className={`notification-item notification-${notification.type} ${!notification.is_read ? 'unread' : ''} ${isDeletingLocal || isDeleting ? 'deleting' : ''}`}
      style={{ transform: `translateX(-${swipeOffset}px)` }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onClick={handleClick}
    >
      <div className={`notification-icon notification-icon-${notification.type}`}>
        {notification.type === 'match' && '🎉'}
        {notification.type === 'message' && '💬'}
        {notification.type === 'like' && '❤️'}
        {notification.type === 'activity' && '📍'}
        {notification.type === 'system' && 'ℹ️'}
      </div>
      <div className="notification-content">
        <div className="notification-title">{notification.title}</div>
        {notification.message && (
          <div className="notification-message">{notification.message}</div>
        )}
        <div className="notification-time">
          {new Date(notification.created_at).toLocaleString('fr-FR', {
            day: 'numeric',
            month: 'short',
            hour: '2-digit',
            minute: '2-digit',
          })}
        </div>
      </div>
      {!notification.is_read && <div className="notification-dot"></div>}
      <button
        className="notification-close-btn"
        onClick={(e) => {
          e.stopPropagation()
          onDelete(notification.id)
        }}
        disabled={isDeleting || isDeletingLocal}
        aria-label="Fermer la notification"
        title="Fermer"
      >
        ❌
      </button>
      <button
        className="notification-delete-btn"
        onClick={(e) => {
          e.stopPropagation()
          onDelete(notification.id)
        }}
        disabled={isDeleting || isDeletingLocal}
        aria-label="Supprimer la notification"
        title="Supprimer"
      >
        ×
      </button>
      {swipeOffset > 0 && (
        <div className="notification-swipe-hint">
          <span>Supprimer</span>
        </div>
      )}
    </div>
    )
  } catch (error) {
    // 🔥 BUG 2 FIX : Si erreur lors du rendu, logger et ne pas afficher
    console.error('Error rendering notification:', error, notification)
    return null
  }
}, (prevProps, nextProps) => {
  // AUDIT 2025 : Comparaison personnalisée pour éviter re-renders inutiles
  const prev = prevProps.notification
  const next = nextProps.notification
  return (
    prev.id === next.id &&
    prev.is_read === next.is_read &&
    prev.title === next.title &&
    prev.message === next.message &&
    prev.created_at === next.created_at &&
    prevProps.isDeleting === nextProps.isDeleting
  )
})

NotificationItem.displayName = 'NotificationItem'

export default NotificationItem