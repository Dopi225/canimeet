import { useState, useEffect, useRef } from 'react'
import LazyImage from '@/components/LazyImage/LazyImage'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import { walkSocialApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import './MapUserPopup.scss'

/**
 * Composant popup amélioré pour les utilisateurs sur la carte
 * 
 * Justification UX : Popup épurée avec photo, hiérarchie claire, actions visibles
 */
export default function MapUserPopup({ 
  item, 
  type, // 'walking' | 'available' | 'planned'
  onLike,
  isLiked,
  isDisabled,
  isPending,
  likesRemaining,
  formatDuration
}) {
  const [imageError, setImageError] = useState(false)
  const { activePetId } = useActivePetStore()
  const viewTrackedRef = useRef(false)
  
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
  
  // 🔥 PRIORITÉ 1 : Tracker la vue quand le popup s'ouvre (seulement pour walking)
  useEffect(() => {
    if (!item || !activePetId || type !== 'walking' || viewTrackedRef.current) {
      return
    }

    // Tracker la vue après un court délai (pour éviter les clics accidentels)
    const timeoutId = setTimeout(() => {
      if (item.user_id && item.pet_id) {
        walkSocialApi.trackView({
          viewed_user_id: item.user_id,
          viewed_pet_id: item.pet_id,
          viewer_pet_id: activePetId
        }).catch(() => {
          // Erreur silencieuse, ne pas bloquer l'UX
        })
        viewTrackedRef.current = true
      }
    }, 1000) // 1 seconde de délai

    return () => clearTimeout(timeoutId)
  }, [item, activePetId, type])
  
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
          icon: '🚶',
          color: '#10B981',
          bgColor: 'rgba(16, 185, 129, 0.1)',
          label: 'En balade'
        }
      case 'available':
        return {
          icon: '🐾',
          color: '#F59E0B',
          bgColor: 'rgba(245, 158, 11, 0.1)',
          label: 'Disponible'
        }
      case 'planned':
        return {
          icon: '📅',
          color: '#3B82F6',
          bgColor: 'rgba(59, 130, 246, 0.1)',
          label: 'Prévue'
        }
      default:
        return {
          icon: '🐾',
          color: '#FF6B35',
          bgColor: 'rgba(255, 107, 53, 0.1)',
          label: ''
        }
    }
  }

  const config = getTypeConfig()

  return (
    <div className="map-user-popup">
      {/* Photo */}
      <div className="popup-avatar">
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
        <div className={`status-badge status-${type}`}></div>
      </div>

      {/* Nom */}
      <h3 className="popup-name">{item.pet_name || 'Animal'}</h3>
      
      {/* Propriétaire */}
      <p className="popup-owner">{item.owner_name}</p>

      {/* Informations contextuelles */}
      <div className="popup-info">
        {item.distance_km !== undefined && (() => {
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
          const distanceCategory = getDistanceCategory(item.distance_km)
          return distanceCategory ? (
            <div className="info-item">
              <span className="info-icon">📍</span>
              <span className="info-text">{distanceCategory}</span>
            </div>
          ) : null
        })()}
        
        {type === 'walking' && item.start_time && formatDuration && (
          <div className="info-item">
            <span className="info-icon">⏱️</span>
            <span className="info-text">{formatDuration(item.start_time)}</span>
          </div>
        )}
        
        {type === 'planned' && item.planned_time && (() => {
          // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur
          const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
          const date = new Date(item.planned_time)
          return (
            <div className="info-item">
              <span className="info-icon">⏰</span>
              <span className="info-text">
                {date.toLocaleDateString('fr-FR', {
                  timeZone: userTimezone,
                  day: 'numeric',
                  month: 'short',
                })} à {date.toLocaleTimeString('fr-FR', {
                  timeZone: userTimezone,
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
            </div>
          )
        })()}
      </div>

      {/* 🎨 UX POLISH : Afficher le chien actif qui va liker */}
      {activePetId && onLike && (
        <div className="popup-active-pet-hint">
          <ActivePetBadge 
            variant="compact" 
            showLabel={false}
            showGender={true}
            showAge={true}
            showActiveBadge={true}
          />
          <span className="hint-text">likera ce profil</span>
        </div>
      )}

      {/* Action Like */}
      {onLike && (
        <Tooltip 
          content={
            isLiked 
              ? 'Tu as déjà marqué ton intérêt pour ce profil' 
              : isDisabled 
              ? 'Tu as déjà marqué ton intérêt 2 fois aujourd\'hui' 
              : 'Marquer ton intérêt. Si c\'est réciproque, vous pourrez échanger.'
          }
          position="top"
        >
          <button
            className={`btn-like-popup ${isLiked ? 'liked' : ''} ${isPending ? 'pending' : ''} ${isAnimating && animationType === 'like' ? 'like-action' : ''}`}
            onClick={() => {
              triggerLike()
              onLike()
            }}
            disabled={isDisabled || isPending}
            title={isLiked ? 'Déjà liké' : isDisabled ? 'Limite atteinte' : 'Liker ce profil'}
          >
            {isPending ? (
              <>
                <LightLoader size="small" variant="inline" />
                <span>Envoi...</span>
              </>
            ) : isLiked ? (
              <>
                <span className="like-icon">✓</span>
                <span>Intérêt marqué</span>
              </>
            ) : (
              <>
                <span className="like-icon">💝</span>
                <span>Intéressé</span>
              </>
            )}
          </button>
        </Tooltip>
      )}

      {/* Compteur de likes restants (compact) */}
          {likesRemaining !== undefined && likesRemaining > 0 && likesRemaining < 2 && (
        <p className="likes-remaining">
          {likesRemaining} intérêt{likesRemaining > 1 ? 's' : ''} restant{likesRemaining > 1 ? 's' : ''} aujourd'hui
        </p>
      )}
      
      {/* 🎨 UX POLISH : Hint contextuel si pas de chien actif */}
      {!activePetId && onLike && (
        <p className="popup-hint">
          💡 Activez un chien dans "Mes animaux" pour liker des profils
        </p>
      )}
    </div>
  )
}

