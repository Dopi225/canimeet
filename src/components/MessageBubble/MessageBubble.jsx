import { memo } from 'react'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import './MessageBubble.scss'

// AUDIT 2025 : Composant mémorisé pour éviter re-renders inutiles
const MessageBubble = memo(function MessageBubble({ 
  message, 
  isOwnMessage,
  senderName,
  senderPicture,
  onImageClick
}) {
  // Date sûre : éviter "Invalid Date" (created_at absent ou format MySQL "YYYY-MM-DD HH:mm:ss")
  const raw = message.created_at
  const normalized = typeof raw === 'string' && raw.includes(' ') && !raw.includes('T') ? raw.replace(' ', 'T') : raw
  const messageDate = raw ? new Date(normalized) : null
  const isValid = messageDate && !isNaN(messageDate.getTime())
  const timeStr = isValid
    ? messageDate.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
    : (message.is_temp ? 'Envoi...' : '')

  return (
    <div className={`message-bubble ${isOwnMessage ? 'own' : 'other'} ${message.is_temp ? 'temp' : ''}`}>
      {!isOwnMessage && (
        <div className="message-avatar">
          {senderPicture ? (
            <LazyImage 
              src={getImageUrl(senderPicture)} 
              alt={senderName || 'Utilisateur'} 
              placeholder="👤"
            />
          ) : (
            <div className="avatar-placeholder">👤</div>
          )}
        </div>
      )}
      <div className="message-content">
        {!isOwnMessage && senderName && (
          <div className="message-sender">{senderName}</div>
        )}
        <div className="message-text">
          {message.message_text}
        </div>
        {(message.image_url || message.media_url) && (
          <div className="message-image">
            <LazyImage 
              src={getImageUrl(message.image_url || message.media_url)} 
              alt="Image du message"
              placeholder="🖼️"
              onClick={() => {
                // Ouvrir l'image en lightbox
                if (onImageClick) {
                  onImageClick(getImageUrl(message.image_url || message.media_url))
                }
              }}
              style={{ cursor: 'pointer' }}
            />
          </div>
        )}
        <div className="message-meta">
          <span className="message-time">{timeStr}</span>
          {isOwnMessage && (
            <span className="message-status-icons" aria-hidden>
              {message.is_temp ? (
                <span className="message-status message-status-sending">Envoi...</span>
              ) : message.is_read ? (
                <span className="message-status message-status-read" title="Lu">✓✓</span>
              ) : (
                <span className="message-status message-status-sent" title="Envoyé">✓</span>
              )}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // AUDIT 2025 : Comparaison personnalisée pour éviter re-renders inutiles
  return (
    prevProps.message.id === nextProps.message.id &&
    prevProps.message.message_text === nextProps.message.message_text &&
    prevProps.message.image_url === nextProps.message.image_url &&
    prevProps.message.created_at === nextProps.message.created_at &&
    prevProps.message.is_read === nextProps.message.is_read &&
    prevProps.message.is_temp === nextProps.message.is_temp &&
    prevProps.isOwnMessage === nextProps.isOwnMessage &&
    prevProps.senderName === nextProps.senderName &&
    prevProps.senderPicture === nextProps.senderPicture &&
    prevProps.onImageClick === nextProps.onImageClick
  )
})

MessageBubble.displayName = 'MessageBubble'

export default MessageBubble

