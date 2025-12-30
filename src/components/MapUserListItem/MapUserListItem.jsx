import { useState } from 'react'
import LazyImage from '@/components/LazyImage/LazyImage'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import './MapUserListItem.scss'

/**
 * Composant item de liste amélioré pour les utilisateurs dans le drawer
 * 
 * Justification UX : Liste engageante avec photos, design cohérent, actions claires
 */
export default function MapUserListItem({
  item,
  type, // 'walking' | 'available' | 'planned'
  onLike,
  isLiked,
  isDisabled,
  isPending,
  formatDuration
}) {
  const [imageError, setImageError] = useState(false)
  
  // 🔥 FIX : Vérification de sécurité pour éviter les erreurs
  if (!item) {
    return null
  }
  
  const imageUrl = item?.pet_picture 
    ? getImageUrl(safeImage(item.pet_picture))
    : null

  const getTypeConfig = () => {
    switch (type) {
      case 'walking':
        return {
          bgColor: 'rgba(16, 185, 129, 0.05)',
          borderColor: 'rgba(16, 185, 129, 0.2)',
          icon: '🚶'
        }
      case 'available':
        return {
          bgColor: 'rgba(245, 158, 11, 0.05)',
          borderColor: 'rgba(245, 158, 11, 0.2)',
          icon: '🐾'
        }
      case 'planned':
        return {
          bgColor: 'rgba(59, 130, 246, 0.05)',
          borderColor: 'rgba(59, 130, 246, 0.2)',
          icon: '📅'
        }
      default:
        return {
          bgColor: 'rgba(255, 107, 53, 0.05)',
          borderColor: 'rgba(255, 107, 53, 0.2)',
          icon: '🐾'
        }
    }
  }

  const config = getTypeConfig()

  return (
    <div 
      className="map-user-list-item"
      style={{
        backgroundColor: config.bgColor,
        borderLeft: `3px solid ${config.borderColor}`
      }}
    >
      {/* Photo */}
      <div className="item-avatar">
        {imageUrl && !imageError ? (
          <LazyImage
            src={imageUrl}
            alt={item.pet_name || 'Animal'}
            className="avatar-image"
            placeholder="🐾"
            onError={() => setImageError(true)}
          />
        ) : (
          <div className="avatar-placeholder">{config.icon}</div>
        )}
      </div>

      {/* Informations */}
      <div className="item-info">
        <div className="item-name">{item.pet_name || 'Animal'}</div>
        <div className="item-owner">{item.owner_name}</div>
        <div className="item-details">
          {item.distance_km !== undefined && (
            <span className="detail-item">
              📍 {item.distance_km} km
            </span>
          )}
          {type === 'walking' && item.start_time && formatDuration && (
            <span className="detail-item">
              ⏱️ {formatDuration(item.start_time)}
            </span>
          )}
          {type === 'planned' && item.planned_time && (() => {
            // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur
            const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
            const date = new Date(item.planned_time)
            return (
              <span className="detail-item">
                ⏰ {date.toLocaleTimeString('fr-FR', {
                  timeZone: userTimezone,
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            )
          })()}
        </div>
      </div>

      {/* Action Like */}
      {onLike && (
        <button
          className={`btn-like-item ${isLiked ? 'liked' : ''} ${isPending ? 'pending' : ''}`}
          onClick={onLike}
          disabled={isDisabled || isPending}
          title={isLiked ? 'Déjà liké' : isDisabled ? 'Limite atteinte' : 'Liker'}
          aria-label={isLiked ? 'Déjà liké' : 'Liker ce profil'}
        >
          {isPending ? (
            <span className="spinner-small"></span>
          ) : isLiked ? (
            <span className="like-icon">✓</span>
          ) : (
            <span className="like-icon">❤️</span>
          )}
        </button>
      )}
    </div>
  )
}

