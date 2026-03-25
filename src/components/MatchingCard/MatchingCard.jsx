import { useState, useCallback, useMemo, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import LazyImage from '@/components/LazyImage/LazyImage'
import PedigreeBadge from '@/components/PedigreeBadge/PedigreeBadge'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import { decodeHtmlEntities } from '@/lib/utils.js'
import { PHASE_1 } from '@/config/phase1'
import './MatchingCard.scss'

/**
 * Carte de matching améliorée avec carrousel, infos complètes et responsive
 */
/* eslint-disable no-unused-vars -- showExactDistance, userCity, userCountry conservés pour API parent */
export default function MatchingCard({ 
  pet, 
  onLike, 
  onPass, 
  onRewind,
  canRewind = false,
  showRewind = false,
  isPending = false,
  getImageUrl,
  showExactDistance = false,
  userCity = null,
  userCountry = null,
}) {
  const { isPremium } = useSubscriptionLimits()
  const [currentImageIndex, setCurrentImageIndex] = useState(0)
  const touchStartX = useRef(0)
  const touchEndX = useRef(0)
  const navigate = useNavigate()
  
  // Récupérer toutes les images disponibles
  const images = useMemo(() => {
    const imgList = []
    if (pet?.profile_picture_url) {
      imgList.push(getImageUrl(pet.profile_picture_url))
    }
    if (pet?.images && Array.isArray(pet.images)) {
      pet.images.forEach(img => {
        if (img?.image_url) {
          const url = getImageUrl(img.image_url)
          if (url && !imgList.includes(url)) {
            imgList.push(url)
          }
        }
      })
    }
    return imgList
  }, [pet, getImageUrl])
  
  const hasMultipleImages = images.length > 1
  const maxImagesToShow = isPremium ? images.length : Math.min(images.length, 3)
  const visibleImages = images.slice(0, maxImagesToShow)
  
  const handlePreviousImage = useCallback((e) => {
    e.stopPropagation()
    setCurrentImageIndex(prev => (prev > 0 ? prev - 1 : visibleImages.length - 1))
  }, [visibleImages.length])
  
  const handleNextImage = useCallback((e) => {
    e.stopPropagation()
    setCurrentImageIndex(prev => (prev < visibleImages.length - 1 ? prev + 1 : 0))
  }, [visibleImages.length])
  
  const handleImageClick = useCallback(() => {
    if (isPending) return
    if (pet?.id) {
      navigate(`/pets/${pet.id}`, { state: { from: 'matching' } })
    }
  }, [isPending, pet, navigate])

  const handleTouchStart = useCallback((e) => {
    touchStartX.current = e.touches[0].clientX
    touchEndX.current = e.touches[0].clientX
  }, [])

  const handleTouchMove = useCallback((e) => {
    touchEndX.current = e.touches[0].clientX
  }, [])

  const handleTouchEnd = useCallback((e) => {
    if (visibleImages.length <= 1) return
    const delta = touchStartX.current - touchEndX.current
    const minSwipe = 50
    if (delta > minSwipe) {
      e.stopPropagation()
      setCurrentImageIndex(prev => (prev < visibleImages.length - 1 ? prev + 1 : 0))
    } else if (delta < -minSwipe) {
      e.stopPropagation()
      setCurrentImageIndex(prev => (prev > 0 ? prev - 1 : visibleImages.length - 1))
    }
  }, [visibleImages.length])
  
  const buildSrcSet = useCallback((url) => {
    if (!url) return undefined
    const delimiter = url.includes('?') ? '&' : '?'
    return `${url}${delimiter}w=320 320w, ${url}${delimiter}w=640 640w, ${url}${delimiter}w=960 960w`
  }, [])

  const imageSizes = '(max-width: 600px) 100vw, (max-width: 1024px) 70vw, 600px'

  // Ville du chien affiché : localisation renseignée par le propriétaire pour le profil (matching)
  const ownerCity = (pet?.owner_city || '').trim()
  const locationDisplayText = ownerCity || 'Ville non renseignée'

  // Tags/tempérament (pedigree affiché via PedigreeBadge au-dessus)
  const tags = []
  if (pet?.is_sterilized) tags.push('Stérilisé')
  if (pet?.has_vaccines) tags.push('Vacciné')
  if (pet?.is_dominant) tags.push('Dominant')
  if (pet?.temperament) {
    const tempMap = {
      'joueur': 'Joueur',
      'calme': 'Calme',
      'sociable': 'Sociable',
      'energique': 'Énergique',
      'reserve': 'Réservé'
    }
    tags.push(tempMap[pet.temperament] || pet.temperament)
  }

  const compatibilityHighlights = []
  if (pet?.compatibility_score) {
    compatibilityHighlights.push(`${pet.compatibility_score}% compatible`)
  }
  if (ownerCity) {
    compatibilityHighlights.push(`Même zone: ${ownerCity}`)
  }
  if (pet?.temperament) {
    compatibilityHighlights.push(`Tempérament: ${tags.find((t) => t === 'Joueur' || t === 'Calme' || t === 'Sociable' || t === 'Énergique' || t === 'Réservé') || pet.temperament}`)
  }
  const compactCompatibility = compatibilityHighlights.slice(0, 3)

  return (
    <div className={`matching-card-enhanced ${isPending ? 'processing' : ''}`}>
      {/* Carrousel d'images */}
      <div className="card-image-carousel">
        {visibleImages.length > 0 ? (
          <div
            className="carousel-container"
            onClick={handleImageClick}
            onTouchStart={handleTouchStart}
            onTouchMove={handleTouchMove}
            onTouchEnd={handleTouchEnd}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                handleImageClick()
              }
            }}
            aria-label="Voir le profil complet"
          >
            <LazyImage
              src={visibleImages[currentImageIndex]}
              alt={pet?.name || 'Profil'}
              className="carousel-image"
              srcSet={buildSrcSet(visibleImages[currentImageIndex])}
              sizes={imageSizes}
              placeholder="🐾"
            />
            
            {/* Indicateurs de navigation */}
            {hasMultipleImages && (
              <>
                <button
                  className="carousel-nav carousel-nav-prev"
                  onClick={handlePreviousImage}
                  aria-label="Image précédente"
                  disabled={isPending}
                >
                  ‹
                </button>
                <button
                  className="carousel-nav carousel-nav-next"
                  onClick={handleNextImage}
                  aria-label="Image suivante"
                  disabled={isPending}
                >
                  ›
                </button>
                
                {/* Indicateurs de position */}
                <div className="carousel-indicators">
                  {visibleImages.map((_, index) => (
                    <button
                      key={index}
                      className={`indicator ${index === currentImageIndex ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setCurrentImageIndex(index)
                      }}
                      aria-label={`Image ${index + 1}`}
                    />
                  ))}
                </div>
                
                {/* Compteur d'images */}
                <div className="image-counter">
                  {currentImageIndex + 1} / {visibleImages.length}
                </div>
              </>
            )}
            
            {/* Badge compatibilité */}
            {pet?.compatibility_score && (!PHASE_1 || isPremium) && (
              <div className="compatibility-badge">
                <span className="compatibility-score">{pet.compatibility_score}%</span>
                <span className="compatibility-label">compatibilité</span>
              </div>
            )}
          </div>
        ) : (
          <div className="carousel-placeholder">
            <span className="placeholder-icon">🐾</span>
            <span className="placeholder-text">Aucune photo</span>
          </div>
        )}
      </div>

      {/* Informations du profil */}
      <div className="card-info">
        <div className="card-header">
          <h2 className="pet-name">{pet?.name || 'Sans nom'}</h2>
          <span className="pet-distance">{locationDisplayText}</span>
        </div>
        {pet?.is_pedigree && (
          <div className="card-pedigree">
            <PedigreeBadge isPedigree={true} />
          </div>
        )}
        {/* La proximité n'est jamais une barrière : pas de teaser "profil proche" bloquant */}
        
        <div className="pet-details">
          <div className="detail-row">
            {pet?.type && (
              <span className="detail-item">
                <span className="detail-label">Type:</span> {pet.type}
              </span>
            )}
            {pet?.breed && (
              <span className="detail-item">
                <span className="detail-label">Race:</span> {pet.breed}
              </span>
            )}
          </div>
          
          <div className="detail-row">
            {pet?.age && (
              <span className="detail-item">
                <span className="detail-label">Âge:</span> {pet.age}
              </span>
            )}
            {pet?.sex && (
              <span className="detail-item">
                <span className="detail-label">Sexe:</span> {pet.sex === 'M' ? 'Mâle' : pet.sex === 'F' ? 'Femelle' : pet.sex}
              </span>
            )}
          </div>
        </div>
        
        {/* Tags / Tempérament */}
        {compactCompatibility.length > 0 && (
          <div className="pet-compatibility-strip">
            {compactCompatibility.map((item) => (
              <span key={item} className="compatibility-pill">{item}</span>
            ))}
          </div>
        )}

        {tags.length > 0 && (
          <div className="pet-tags">
            {tags.map((tag, index) => (
              <span key={index} className="tag">
                {tag}
              </span>
            ))}
          </div>
        )}
        
        {/* Description */}
        {pet?.description && (
          <p className="pet-description">{decodeHtmlEntities(pet.description)}</p>
        )}
        
        {/* Limitation Free */}
        {!isPremium && images.length > 3 && (
          <div className="premium-hint">
            <span className="hint-icon">💎</span>
            <span className="hint-text">
              {images.length - 3} photo{images.length - 3 > 1 ? 's' : ''} supplémentaire{images.length - 3 > 1 ? 's' : ''} avec Premium
            </span>
          </div>
        )}
        
        {/* Bouton Info */}
        <div className="card-actions-secondary">
          <Link
            to={`/pets/${pet?.id}`}
            state={{ from: 'matching' }}
            className="btn btn-outline btn-sm"
          >
            Voir le profil complet
          </Link>
        </div>
      </div>

      {/* Actions principales */}
      <div className="card-actions-primary">
        <button
          onClick={onPass}
          className={`btn btn-pass btn-lg ${isPending ? 'processing' : ''}`}
          disabled={isPending}
          aria-label="Passer ce profil"
          title="Passer ce profil (aucune action envoyée)"
        >
          {isPending ? (
            <>
              <span className="spinner-small"></span>
              <span>Passage...</span>
            </>
          ) : (
            <>✕ Passer</>
          )}
        </button>
        {showRewind && (
          <button
            type="button"
            onClick={onRewind}
            className={`btn btn-outline btn-lg btn-rewind ${isPending ? 'processing' : ''}`}
            disabled={isPending || !canRewind}
            aria-label="Revoir le profil précédent"
            title={canRewind ? 'Revoir le dernier profil passé' : 'Aucun profil à revoir pour le moment'}
          >
            ⏪ Rewind
          </button>
        )}
        <button
          onClick={onLike}
          className={`btn btn-like btn-lg ${isPending ? 'processing' : ''}`}
          disabled={isPending}
          aria-label="Like ce profil"
          title="Marquer votre intérêt pour ce profil"
        >
          {isPending ? (
            <>
              <span className="spinner-small"></span>
              <span>Like...</span>
            </>
          ) : (
            <>❤️ Interessé</>
          )}
        </button>
      </div>
    </div>
  )
}

