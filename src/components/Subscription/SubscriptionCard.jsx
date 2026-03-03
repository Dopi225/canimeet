import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import { PAYMENTS_ENABLED } from '@/config/payments'
import './SubscriptionCard.scss'

export default function SubscriptionCard({ onUpgradeClick }) {
  const navigate = useNavigate()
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
      color: '#F4A6A0',
    },
  }
  
  const plan = plans[planType] || plans.free

  const handleUpgradeClick = () => {
    if (onUpgradeClick) {
      onUpgradeClick()
      return
    }
    if (!PAYMENTS_ENABLED) {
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
          <button type="button" className="btn btn-primary" onClick={handleUpgradeClick}>
            Passer Premium
          </button>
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

