import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import { PAYMENTS_ENABLED } from '@/config/payments'
import './SubscriptionBanner.scss'

export default function SubscriptionBanner({ limitType, showAlways = false }) {
  const navigate = useNavigate()
  
  const { data: limits } = useQuery({
    queryKey: ['subscription-limits'],
    queryFn: () => subscriptionApi.getLimits(),
    enabled: !showAlways,
  })
  
  const { data: subscription } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
  })
  
  const isPremium = subscription?.data?.subscription?.plan_type === 'premium'
  
  // Ne pas afficher si premium ou si showAlways est false et pas de limite atteinte
  if (isPremium) {
    return null
  }
  
  if (!showAlways && limits?.data) {
    const currentCount = limits.data.current?.daily?.[limitType] || 0
    const maxLimit = limits.data.limits?.[limitType] || 0
    
    if (maxLimit === -1 || currentCount < maxLimit) {
      return null
    }
  }
  
  const messages = {
    swipes: {
      title: 'Limite atteinte pour aujourd’hui',
      message: 'Premium supprime cette limite et ajoute des options de confort (filtres, visibilité, “Qui m’a liké ?”).',
    },
    likes: {
      title: 'Limite de likes atteinte',
      message: 'Premium supprime cette limite et vous donne plus de marge pour découvrir et matcher.',
    },
    messages: {
      title: 'Messagerie toujours disponible',
      message: 'Les messages restent accessibles. Premium améliore surtout votre visibilité et vos matches.',
    },
  }
  
  const message = messages[limitType] || messages.swipes

  const handleCtaClick = () => {
    if (!PAYMENTS_ENABLED) {
      toast.dismiss()
      toast(
        "Souscription indisponible pour le moment.\nVous pourrez activer ce plan dès que le paiement sera réouvert.",
        { icon: '💳', duration: 5000 }
      )
      return
    }
    navigate('/subscription')
  }
  
  return (
    <div className="subscription-banner">
      <div className="banner-content">
        <div className="banner-icon">⭐</div>
        <div className="banner-text">
          <h3>{message.title}</h3>
          <p>{message.message}</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={handleCtaClick}
        >
          Découvrir Premium
        </button>
      </div>
    </div>
  )
}

