import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { useActivePetStore } from '@/store/activePetStore'
import { useRewindStack } from '@/hooks/useRewindStack'
import { Link } from 'react-router-dom'
import './PremiumPages.scss'

export default function PremiumRewind() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  useActivePetStore() // initialise le store (et garde l’isolation par animal via useRewindStack)
  const rewind = useRewindStack({ maxSize: 20 })
  
  const rewindCount = rewind.stack.length

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Rewind</h1>
        <p className="page-subtitle">
          Revenez rapidement sur un profil que Tu avez passé récemment (session en cours).
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">Rewind</div>
            <div className="info-content">
              <h3>Fonctionnalité Premium</h3>
              <p>Premium permet de “rewind” un profil passé récemment, pour éviter les erreurs de swipe.</p>
            </div>
          </div>
        )}

        <PremiumFeatureLock
          feature="rewind"
          message="Premium permet d’utiliser Rewind"
          showBlur={!isPremium}
        >
          {rewindCount === 0 ? (
            <div className="empty-state">
              <div className="empty-icon">Rewind</div>
              <h2>{isPremium ? 'Rien à revoir pour le moment' : 'Option Premium'}</h2>
              <p>
                {isPremium
                  ? "Quand tu passes un profil, tu peux revenir dessus pendant la session."
                  : 'Premium ajoute un bouton Rewind dans le matching pour revenir sur un profil passé.'}
              </p>
              {!isPremium && (
                <button
                  className="btn btn-primary"
                  onClick={() => setUpgradeModal({
                    error: {
                      message: 'Rewind est une option Premium',
                      upgrade_message: 'Premium permet de revoir un profil passé récemment.',
                    },
                    upgradeAction: 'upgrade_to_premium',
                  })}
                >
                  Voir Premium
                </button>
              )}
            </div>
          ) : (
            <div className="empty-state">
              <div className="empty-icon">Rewind</div>
              <h2>Rewind disponible</h2>
              <p>
                Tu peux revoir {rewindCount} profil{rewindCount > 1 ? 's' : ''} passe{rewindCount > 1 ? 's' : ''} recemment.
              </p>
              <Link to="/matching?rewind=1" className="btn btn-primary">
                Revoir le dernier profil
              </Link>
            </div>
          )}
        </PremiumFeatureLock>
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


