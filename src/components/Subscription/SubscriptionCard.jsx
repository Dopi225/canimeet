import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { subscriptionApi } from '@/services/api'
import './SubscriptionCard.scss'

export default function SubscriptionCard() {
  const { data: subscription, isLoading } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
  })
  
  if (isLoading) {
    return (
      <div className="subscription-card loading">
        <div className="skeleton">Chargement...</div>
      </div>
    )
  }
  
  const planType = subscription?.data?.subscription?.plan_type || 'free'
  const status = subscription?.data?.subscription?.status || 'active'
  const expiresAt = subscription?.data?.subscription?.expires_at
  
  const plans = {
    free: {
      name: 'Gratuit',
      badge: null,
      color: '#666',
    },
    premium: {
      name: 'Premium',
      badge: '⭐ Premium',
      color: '#FFD700',
    },
  }
  
  const plan = plans[planType] || plans.free
  
  return (
    <div className="subscription-card">
      <div className="card-header">
        <h3>Votre abonnement</h3>
        {plan.badge && (
          <span className="plan-badge" style={{ color: plan.color }}>
            {plan.badge}
          </span>
        )}
      </div>
      
      <div className="card-body">
        <div className="plan-info">
          <p className="plan-name">{plan.name}</p>
          {expiresAt && (
            <p className="expires-at">
              Expire le {new Date(expiresAt).toLocaleDateString('fr-FR', {
                day: 'numeric',
                month: 'long',
                year: 'numeric'
              })}
            </p>
          )}
        </div>
        
        {planType === 'free' && (
          <Link to="/subscription" className="btn btn-primary">
            Passer Premium
          </Link>
        )}
        
        {planType !== 'free' && (
          <Link to="/subscription" className="btn btn-outline">
            Gérer mon abonnement
          </Link>
        )}
      </div>
    </div>
  )
}

