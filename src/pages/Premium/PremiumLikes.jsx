import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { likeApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { useActivePetStore } from '@/store/activePetStore'
import './PremiumPages.scss'

export default function PremiumLikes() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const { activePetId } = useActivePetStore()
  
  const { data, isLoading } = useQuery({
    queryKey: ['premium-likes', activePetId],
    queryFn: () => likeApi.getReceivedLikes(),
    enabled: !!activePetId,
  })
  
  const likes = data?.data || []
  const likesCount = likes.length || 0

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Qui vous a liké ?</h1>
        <p className="page-subtitle">
          {isPremium 
            ? `${likesCount} ${likesCount > 1 ? 'personnes vous ont liké' : 'personne vous a liké'}`
            : 'Découvrez qui vous a liké avec Premium'
          }
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">💎</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Passez Premium pour voir qui vous a liké et augmenter vos chances de match !</p>
              <Link to="/subscription" className="btn btn-primary">
                Découvrir Premium
              </Link>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">Chargement...</div>
        ) : !isPremium && likesCount === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🔒</div>
            <h2>Fonctionnalité Premium</h2>
            <p>Passez Premium pour voir qui vous a liké</p>
            <Link to="/subscription" className="btn btn-primary">
              Découvrir Premium
            </Link>
          </div>
        ) : (
          <div className="premium-likes-grid">
            {likes.map((like) => (
              <PremiumFeatureLock
                key={like.id}
                feature="likes"
                message="Passez Premium pour voir qui vous a liké"
                showBlur={!isPremium}
              >
                <div className="like-card">
                  <div className="like-image">
                    {like.pet_picture && getImageUrl(like.pet_picture) ? (
                      <LazyImage 
                        src={getImageUrl(like.pet_picture)} 
                        alt={like.pet_name || 'Profil'} 
                        placeholder="🐾" 
                      />
                    ) : (
                      <div className="like-placeholder">🐾</div>
                    )}
                    <div className="like-badge">❤️</div>
                  </div>
                  <div className="like-info">
                    <h3>{like.pet_name || 'Sans nom'}</h3>
                    <p className="like-type">
                      {like.type && like.type.charAt(0).toUpperCase() + like.type.slice(1)}
                      {like.breed && ` - ${like.breed}`}
                    </p>
                    {like.age && <p className="like-age">{like.age}</p>}
                    {like.owner_city && (
                      <p className="like-location">📍 {like.owner_city}</p>
                    )}
                  </div>
                </div>
              </PremiumFeatureLock>
            ))}
          </div>
        )}
      </div>
      
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}

