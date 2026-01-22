import { useState } from 'react'
import { Link } from 'react-router-dom'
import LazyImage from '@/components/LazyImage/LazyImage'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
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
  formatDuration,
  likeType // 'deferred' | 'realtime' - type de like (différé ou temps réel)
}) {
  const [imageError, setImageError] = useState(false)
  
  // 🎨 UX POLISH : Animation de confirmation pour le like
  const [isAnimating, setIsAnimating] = useState(false)
  const [animationType, setAnimationType] = useState(null)
  
  const triggerLike = () => {
    setIsAnimating(true)
    setAnimationType('like')
    setTimeout(() => {
      setIsAnimating(false)
      setAnimationType(null)
    }, 400)
  }
  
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
  
  // 🧭 DISTANCE CATÉGORISÉE : Jamais de distance exacte, uniquement catégories
  const getDistanceCategory = (distanceKm) => {
    if (distanceKm === undefined || distanceKm === null) return null
    if (distanceKm < 0.1) return 'À proximité immédiate'
    if (distanceKm < 0.5) return 'Dans ton quartier'
    if (distanceKm < 1) return 'À ~500 m'
    if (distanceKm < 2) return 'À ~1 km'
    if (distanceKm < 5) return 'À ~3 km'
    return 'Plus loin'
  }
  
  const distanceCategory = item.distance_km !== undefined ? getDistanceCategory(item.distance_km) : null

  // 🔥 PHASE 2.4 : Clarification deferred/realtime - Messages améliorés
  const isDeferred = likeType === 'deferred'
  const likeLabel = isDeferred 
    ? `Marquer ton intérêt pour ${item.pet_name || 'ce chien'}` 
    : `Marquer ton intérêt pour ${item.pet_name || 'ce chien'} maintenant`

  return (
    <div 
      className="map-user-list-item"
      style={{
        backgroundColor: config.bgColor,
        borderLeft: `3px solid ${config.borderColor}`
      }}
      role="listitem"
      aria-label={`${item.pet_name || 'Chien'} - ${item.owner_name || 'Propriétaire'}`}
    >
      {/* Photo - Cliquable pour voir le profil */}
      {item.pet_id ? (
        <Link to={`/pets/${item.pet_id}`} className="item-avatar-link" onClick={(e) => e.stopPropagation()}>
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
        </Link>
      ) : (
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
      )}

      {/* Informations - Cliquable pour voir le profil */}
      {/* 🎯 VISION PRODUIT : Informations MINIMALES - UNE seule raison affichée */}
      <div className="item-info">
        {item.pet_id ? (
          <Link to={`/pets/${item.pet_id}`} className="item-name-link" onClick={(e) => e.stopPropagation()}>
            <div className="item-name">{item.pet_name || 'Animal'}</div>
          </Link>
        ) : (
          <div className="item-name">{item.pet_name || 'Animal'}</div>
        )}
        <div className="item-owner">{item.owner_name}</div>
        <div className="item-details"> 
          {/* 🎯 VISION PRODUIT : UNE seule raison selon le type */}
          {/* 🔥 AUDIT 2025 : Contextualisation améliorée avec distance si disponible */}
          {type === 'walking' && (
            <span className="detail-item" style={{ fontSize: '0.875rem', color: '#059669', fontWeight: 500 }}>
              🚶 En balade maintenant{distanceCategory ? ` • ${distanceCategory}` : ''}
            </span>
          )}
          {type === 'available' && (
            <span className="detail-item" style={{ fontSize: '0.875rem', color: '#D97706', fontWeight: 500 }}>
              ⭐ Récemment actif{distanceCategory ? ` • ${distanceCategory}` : ''}
            </span>
          )}
          {type === 'planned' && item.planned_time && (() => {
            const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
            const date = new Date(item.planned_time)
            const now = new Date()
            const diffMinutes = Math.floor((date - now) / 60000)
            let timeText = ''
            if (diffMinutes < 0) {
              timeText = 'Prévue plus tôt'
            } else if (diffMinutes < 60) {
              timeText = `Dans ${diffMinutes} min`
            } else {
              const hours = Math.floor(diffMinutes / 60)
              timeText = `Dans ${hours}h${diffMinutes % 60 > 0 ? ` ${diffMinutes % 60}min` : ''}`
            }
            return (
              <span className="detail-item" style={{ fontSize: '0.875rem', color: '#3B82F6', fontWeight: 500 }}>
                📅 {timeText}{distanceCategory ? ` • ${distanceCategory}` : ''}
              </span>
            )
          })()}
        </div>
      </div>

      {/* Action Like */}
      {onLike && (
        <div className="item-action">
          {/* 🔥 PHASE 2.4 : Badge pour clarifier deferred/realtime - Amélioré */}
          {!isLiked && !isDisabled && (
            <Tooltip
              content={isDeferred 
                ? '💝 Intérêt enregistré : Tu seras notifié si c\'est réciproque. Démarre une balade pour marquer ton intérêt en temps réel !'
                : '❤️ Intérêt en balade : Si c\'est réciproque, vous pourrez échanger tout de suite.'}
              position="top"
            >
              <span 
                className={`like-badge ${isDeferred ? 'badge-deferred' : 'badge-realtime'}`}
                aria-label={isDeferred ? 'Intérêt enregistré' : 'Intérêt en balade'}
              >
                {isDeferred ? '💝 Intérêt' : '❤️ En balade'}
              </span>
            </Tooltip>
          )}
          <Tooltip 
            content={
              isLiked 
                ? 'Tu as déjà marqué ton intérêt pour ce profil' 
                : isDisabled 
                ? (likeType === 'realtime' 
                    ? 'Tu as déjà marqué ton intérêt 2 fois aujourd\'hui' 
                    : 'Impossible de marquer ton intérêt pour ce profil')
                : (likeType === 'deferred'
                    ? '💝 INTÉRÊT ENREGISTRÉ\n\n• Tu seras notifié si c\'est réciproque\n• Pas d\'intérêt mutuel immédiat\n• Moins pressant, plus passif\n\n💡 Démarre une balade pour marquer ton intérêt en temps réel !'
                    : '❤️ INTÉRÊT EN BALADE\n\n• Intérêt mutuel instantané si c\'est réciproque\n• Vous pourrez échanger immédiatement\n• Plus pressant, plus actif\n\n🚶 Tu es en balade maintenant !')
            }
            position="left"
          >
            <button
              className={`btn-like-item ${isLiked ? 'liked' : ''} ${isPending ? 'pending' : ''} ${isAnimating && animationType === 'like' ? 'like-action' : ''}`}
              onClick={() => {
                triggerLike()
                onLike()
              }}
              disabled={isDisabled || isPending}
              title={isLiked ? 'Déjà liké' : isDisabled ? 'Limite atteinte' : likeLabel}
              aria-label={likeLabel}
              aria-busy={isPending}
              aria-disabled={isDisabled || isPending}
            >
            {isPending ? (
              <LightLoader size="small" variant="inline" />
            ) : isLiked ? (
              <span className="like-icon">✓</span>
            ) : (
              <span className="like-icon">❤️</span>
            )}
          </button>
        </Tooltip>
        </div>
      )}
    </div>
  )
}

