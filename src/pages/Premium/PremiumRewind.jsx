import { useQuery } from '@tanstack/react-query'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { matchApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useActivePetStore } from '@/store/activePetStore'
import './PremiumPages.scss'

export default function PremiumRewind() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const { activePetId } = useActivePetStore()
  
  // Note: Cette API n'existe peut-être pas encore, on simule
  const { data, isLoading } = useQuery({
    queryKey: ['rewind-history', activePetId],
    queryFn: () => Promise.resolve({ data: [] }), // À remplacer par l'API réelle
    enabled: !!activePetId && isPremium,
  })
  
  const rewindHistory = data?.data || []

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Rewind</h1>
        <p className="page-subtitle">
          Annulez vos derniers swipes et retrouvez les profils que vous avez passés
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">⏪</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Passez Premium pour annuler vos swipes et retrouver les profils que vous avez passés !</p>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">Chargement...</div>
        ) : (
          <PremiumFeatureLock
            feature="rewind"
            message="Passez Premium pour utiliser Rewind"
            showBlur={!isPremium}
          >
            {rewindHistory.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">⏪</div>
                <h2>{isPremium ? 'Aucun swipe à annuler' : 'Fonctionnalité Premium'}</h2>
                <p>
                  {isPremium 
                    ? 'Vous n\'avez pas encore de swipes à annuler'
                    : 'Passez Premium pour annuler vos derniers swipes'
                  }
                </p>
                {!isPremium && (
                  <button
                    className="btn btn-primary"
                    onClick={() => setUpgradeModal({
                      error: {
                        message: 'Rewind réservé aux Premium',
                        upgrade_message: 'Passez Premium pour annuler vos swipes',
                      },
                      upgradeAction: 'upgrade_to_premium',
                    })}
                  >
                    Passer Premium
                  </button>
                )}
              </div>
            ) : (
              <div className="rewind-list">
                {rewindHistory.map((item) => (
                  <div key={item.id} className="rewind-card">
                    <div className="rewind-image">
                      {item.pet_picture && getImageUrl(item.pet_picture) ? (
                        <LazyImage 
                          src={getImageUrl(item.pet_picture)} 
                          alt={item.pet_name || 'Profil'} 
                          placeholder="🐾" 
                        />
                      ) : (
                        <div className="rewind-placeholder">🐾</div>
                      )}
                    </div>
                    <div className="rewind-info">
                      <h3>{item.pet_name || 'Sans nom'}</h3>
                      <p className="rewind-type">
                        {item.type && item.type.charAt(0).toUpperCase() + item.type.slice(1)}
                        {item.breed && ` - ${item.breed}`}
                      </p>
                      {item.action && (
                        <p className="rewind-action">
                          {item.action === 'pass' ? '✕ Passé' : '❤️ Liké'}
                        </p>
                      )}
                    </div>
                    {isPremium && (
                      <button className="btn btn-outline btn-sm">
                        Revoir
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </PremiumFeatureLock>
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

