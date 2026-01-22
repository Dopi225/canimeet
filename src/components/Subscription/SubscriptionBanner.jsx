import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { subscriptionApi } from '@/services/api'
import logger from '@/lib/logger'
import './SubscriptionBanner.scss'

export default function SubscriptionBanner({ limitType, showAlways = false }) {
  const navigate = useNavigate()
  
  // 🔥 FIX AUDIT: Gestion d'erreurs complète avec fallback
  const { 
    data: limits, 
    isLoading: isLoadingLimits,
    error: limitsError 
  } = useQuery({
    queryKey: ['subscription-limits'],
    queryFn: () => subscriptionApi.getLimits(),
    enabled: !showAlways,
    retry: 1, // Retry une seule fois en cas d'erreur
    staleTime: 2 * 60 * 1000, // 2 minutes
    onError: (error) => {
      // Logger l'erreur mais ne pas bloquer l'UI
      logger.warn('[SubscriptionBanner] Erreur chargement limites:', error)
    },
  })
  
  const { 
    data: subscription, 
    isLoading: isLoadingSubscription,
    error: subscriptionError 
  } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
    retry: 1,
    staleTime: 2 * 60 * 1000, // 2 minutes
    onError: (error) => {
      // Logger l'erreur mais ne pas bloquer l'UI
      logger.warn('[SubscriptionBanner] Erreur chargement subscription:', error)
    },
  })
  
  // 🔥 FIX AUDIT: Gestion robuste des cas undefined/null
  // Si erreur ou chargement, ne pas afficher le banner (évite UI cassée)
  if (isLoadingLimits || isLoadingSubscription) {
    return null
  }
  
  // 🔥 FIX AUDIT: Si erreur critique, ne pas afficher (évite confusion)
  // Les erreurs sont loggées mais on continue silencieusement
  if (limitsError || subscriptionError) {
    return null
  }
  
  // 🔥 FIX AUDIT: Vérification robuste avec fallback
  const isPremium = subscription?.data?.subscription?.plan_type === 'premium'
  
  // Ne pas afficher si premium ou si showAlways est false et pas de limite atteinte
  if (isPremium) {
    return null
  }
  
  // 🔥 FIX AUDIT: Vérification robuste avec fallback pour limits
  if (!showAlways) {
    // Si pas de données limits, ne pas afficher (évite erreur)
    if (!limits?.data) {
      return null
    }
    
    const currentCount = limits.data.current?.daily?.[limitType] || 0
    const maxLimit = limits.data.limits?.[limitType] || 0
    
    // Si limite illimitée (-1) ou pas encore atteinte, ne pas afficher
    if (maxLimit === -1 || currentCount < maxLimit) {
      return null
    }
  }
  
  const messages = {
    swipes: {
      title: 'Limite atteinte pour aujourd\'hui',
      message: 'Premium supprime cette limite et ajoute des options de confort (filtres, visibilité, "Qui m\'a marqué son intérêt ?").',
    },
    likes: {
      title: 'Limite d\'intérêts atteinte',
      message: 'Premium supprime cette limite et te donne plus de marge pour découvrir.',
    },
    messages: {
      title: 'Messagerie toujours disponible',
      message: 'Les messages restent accessibles. Premium améliore surtout ta visibilité et tes rencontres.',
    },
  }
  
  const message = messages[limitType] || messages.swipes
  
  return (
    <div className="subscription-banner" role="alert" aria-live="polite">
      <div className="banner-content">
        <div className="banner-icon" aria-hidden="true">⭐</div>
        <div className="banner-text">
          <h3>{message.title}</h3>
          <p>{message.message}</p>
        </div>
        <button 
          className="btn btn-primary"
          onClick={() => navigate('/subscription')}
          aria-label={`${message.title} - Découvrir Premium`}
        >
          Découvrir Premium
        </button>
      </div>
    </div>
  )
}

