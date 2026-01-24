import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import './PremiumFeatureLock.scss'

/**
 * Composant pour verrouiller visuellement une fonctionnalité premium
 * UX douce : blur, badge verrouillé, grisé, sans pop-up agressif
 */
export default function PremiumFeatureLock({ 
  children, 
  feature = 'premium',
  message = 'Fonctionnalité Premium',
  showBlur = true,
  showBadge = true,
  className = '',
  onClick,
  ctaLabel = 'Découvrir Premium'
}) {
  const { isPremium } = useSubscriptionLimits()
  const navigate = useNavigate()
  const PAYMENTS_ENABLED = false

  if (isPremium) {
    return <>{children}</>
  }

  const handleClick = (e) => {
    if (onClick) {
      onClick(e)
    } else if (!PAYMENTS_ENABLED) {
      toast.dismiss()
      toast(
        "Souscription indisponible pour le moment.\nVous pourrez activer ce plan dès que le paiement sera réouvert.",
        { icon: '💳', duration: 5000 }
      )
    } else {
      navigate('/subscription')
    }
  }

  return (
    <div 
      className={`premium-feature-lock ${className} ${showBlur ? 'blurred' : ''}`}
      onClick={handleClick}
    >
      {children}
      {showBlur && (
        <div className="premium-overlay">
          {showBadge && (
            <div className="premium-badge">
              <span className="lock-icon">🔒</span>
              <span className="badge-text">Premium</span>
            </div>
          )}
          <div className="premium-cta">
            <p className="cta-message">{message}</p>
            <button className="btn btn-primary btn-sm" onClick={(e) => { e.stopPropagation(); handleClick(e) }}>
              {ctaLabel}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

