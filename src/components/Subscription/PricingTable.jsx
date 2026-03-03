import { useState } from 'react'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import { PAYMENTS_ENABLED } from '@/config/payments'
import './PricingTable.scss'

export default function PricingTable() {
  const [billingCycle, setBillingCycle] = useState('monthly')
  const [isCreatingSession, setIsCreatingSession] = useState(null)

  const handleUpgrade = async (planType, cycle = billingCycle) => {
    if (!PAYMENTS_ENABLED) {
      toast.dismiss()
      toast(
        "Souscription indisponible pour le moment.\nVous pourrez activer ce plan dès que le paiement sera réouvert.",
        { icon: '💳', duration: 5000 }
      )
      return
    }
    setIsCreatingSession(`${planType}-${cycle}`)
    try {
      const result = await subscriptionApi.createCheckoutSession(planType, cycle)
      const url = result?.data?.checkout_url
      if (url) {
        window.location.href = url
      } else {
        toast.error('Erreur de redirection vers le paiement.')
        setIsCreatingSession(null)
      }
    } catch (err) {
      const msg = err?.response?.data?.error || 'Impossible de lancer le paiement.'
      toast.error(msg)
      setIsCreatingSession(null)
    }
  }
  
  const plans = [
    {
      id: 'free',
      name: 'Gratuit',
      price: '0',
      period: '',
      features: [
        '10 swipes/jour',
        '10 likes/jour',
        'Messages illimités',
      'Jusqu\'à 2 animaux',
        '3 photos/animal',
        'Découverte standard des profils (tri optimisé)',
        '1 activité/mois',
      ],
      cta: null,
      popular: false,
    },
    {
      id: 'premium',
      name: 'Premium',
      price: billingCycle === 'monthly' ? '4.99' : '49.99',
      period: billingCycle === 'monthly' ? '/mois' : '/an',
      originalPrice: billingCycle === 'yearly' ? '59.88' : null, // 12 × 4,99 sans réduction
      features: [
        'Swipes illimités',
        'Voir qui vous a liké',
        'Filtres avancés',
        'Plus de contrôle et de pertinence',
        'Jusqu\'à 10 photos/animal',
        'Jusqu\'à 4 animaux',
        '5 activités/mois',
        '3 rewinds/jour',
        'Statistiques détaillées de profil',
        'Badge Premium visible sur votre profil',
        'Mise en avant régulière',
        'Matching prioritaire sur les profils actifs',
      ],
      cta: PAYMENTS_ENABLED ? 'Choisir Premium' : 'Indisponible',
      popular: true,
    },
  ]
  
  return (
    <div className="pricing-table">
      {!PAYMENTS_ENABLED && (
        <div className="pricing-info-banner">
          <strong>Info :</strong> la souscription est indisponible pour le moment.
          Vous pouvez comparer les prix mensuels et annuels.
        </div>
      )}
      <div className="billing-toggle">
        <button
          className={billingCycle === 'monthly' ? 'active' : ''}
          onClick={() => setBillingCycle('monthly')}
        >
          Mensuel
        </button>
        <button
          className={billingCycle === 'yearly' ? 'active' : ''}
          onClick={() => setBillingCycle('yearly')}
        >
          Annuel <span className="badge">1 mois offert</span>
        </button>
      </div>
      
      <div className="plans-grid">
        {plans.map(plan => (
          <div 
            key={plan.id}
            className={`plan-card ${plan.popular ? 'popular' : ''}`}
          >
            {plan.popular && (
              <div className="popular-badge">Le plus populaire</div>
            )}
            
            <div className="plan-header">
              <h3>{plan.name}</h3>
              <div className="plan-price">
                <span className="price">€{plan.price}</span>
                {plan.period && <span className="period">{plan.period}</span>}
              </div>
              {plan.originalPrice && (
                <p className="original-price">€{plan.originalPrice}/an</p>
              )}
              {billingCycle === 'yearly' && plan.id === 'premium' && (
                <p className="savings">1 mois offert</p>
              )}
            </div>
            
            <ul className="plan-features">
              {plan.features.map((feature, index) => (
                <li key={index}>{feature}</li>
              ))}
            </ul>
            
              {plan.cta && (
                <button
                  className="btn btn-primary btn-lg"
                  onClick={() => handleUpgrade(plan.id, billingCycle)}
                  disabled={isCreatingSession === `${plan.id}-${billingCycle}`}
                >
                  {isCreatingSession === `${plan.id}-${billingCycle}`
                    ? 'Redirection...'
                    : plan.cta
                  }
                </button>
              )}
          </div>
        ))}
      </div>
    </div>
  )
}

