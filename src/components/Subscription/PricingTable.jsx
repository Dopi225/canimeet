import { useState } from 'react'
import toast from 'react-hot-toast'
import './PricingTable.scss'

// ⚠️ Pour le moment, les paiements sont désactivés en production.
// Quand tu seras prêt à activer Stripe / Payment Links,
// passe ce flag à true (ou remplace par une variable d'environnement).
const PAYMENTS_ENABLED = false

export default function PricingTable() {
  const [billingCycle, setBillingCycle] = useState('monthly')
  const [isCreatingSession, setIsCreatingSession] = useState(null)
  
  const handleUpgrade = (planType, cycle = billingCycle) => {
    if (!PAYMENTS_ENABLED) {
      // Paiements désactivés : expérience bêta cohérente et non bloquante
      toast.dismiss()
      toast(
        "Le paiement est désactivé dans la version bêta.\nVous pouvez néanmoins explorer toutes les fonctionnalités Premium en mode démo.",
        {
          icon: '💳',
          duration: 5000,
        }
      )
      setIsCreatingSession(null)
      return
    }
    setIsCreatingSession(`${planType}-${cycle}`)
    // Ici, quand PAYMENTS_ENABLED passera à true,
    // on pourra réactiver l'appel API vers subscriptionApi.createCheckoutSession(...)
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
        'Rayon 30 km',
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
      originalPrice: billingCycle === 'yearly' ? '59.88' : null,
      features: [
        'Swipes illimités',
        'Voir qui vous a liké',
        'Filtres avancés',
        'Rayon jusqu\'à 200 km',
        'Jusqu\'à 10 photos/animal',
        'Jusqu\'à 4 animaux',
        '5 activités/mois',
        '3 rewinds/jour',
        'Statistiques détaillées de profil',
        'Badge Premium visible sur votre profil',
        'Boost de visibilité régulier',
        'Matching prioritaire sur les profils actifs',
      ],
      cta: PAYMENTS_ENABLED ? 'Passer Premium' : 'Bientôt disponible',
      popular: true,
    },
  ]
  
  return (
    <div className="pricing-table">
      {!PAYMENTS_ENABLED && (
        <div className="pricing-beta-banner">
          <strong>Version bêta :</strong> les paiements sont désactivés. Vous pouvez parcourir
          les offres et fonctionnalités comme si Stripe était connecté, mais aucun débit réel
          n’aura lieu pour le moment.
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
          disabled={!PAYMENTS_ENABLED}
        >
          Annuel <span className="badge">-17%</span>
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
                <p className="savings">Économisez 2 mois</p>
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
                  disabled={!PAYMENTS_ENABLED || isCreatingSession === `${plan.id}-${billingCycle}`}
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

