import { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { subscriptionApi } from '@/services/api'
import './SubscriptionSuccess.scss'

export default function SubscriptionSuccess() {
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const sessionId = searchParams.get('session_id')
  const userId = searchParams.get('user_id')
  const planType = searchParams.get('plan_type')
  const _billingCycle = searchParams.get('billing_cycle')
  const [isLoading, setIsLoading] = useState(!!(sessionId || userId))
  
  useEffect(() => {
    if (sessionId || userId) {
      // Invalider le cache pour récupérer le nouvel abonnement
      queryClient.invalidateQueries({ queryKey: ['subscription'] })
      queryClient.invalidateQueries({ queryKey: ['subscription-limits'] })
      
      // Attendre un peu pour que le webhook Stripe soit traité
      // (Payment Links peuvent prendre quelques secondes)
      const timer = setTimeout(() => {
        setIsLoading(false)
      }, 3000) // 3 secondes pour Payment Links
      
      return () => clearTimeout(timer)
    }
  }, [sessionId, userId, queryClient])
  
  const { data: subscription } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
    enabled: !isLoading,
  })
  
  const currentPlanType = subscription?.data?.subscription?.plan_type || planType || 'free'
  const isPremium = currentPlanType === 'premium'
  
  return (
    <div className="subscription-success-page">
      <div className="container">
        {isLoading ? (
          <div className="loading-state">
            <div className="spinner"></div>
            <p>Activation de votre abonnement...</p>
          </div>
        ) : (
          <>
            <div className="success-icon">✅</div>
            <h1>Abonnement activé avec succès !</h1>
            <p className="success-message">
              {isPremium 
                ? `Félicitations ! Votre abonnement Premium est maintenant actif.`
                : 'Votre paiement a été traité. Votre abonnement sera activé sous peu.'
              }
            </p>
            
            {isPremium && (
              <div className="premium-benefits">
                <h2>Vous pouvez maintenant :</h2>
                <ul>
                  <li>✅ Swiper illimité</li>
                  <li>✅ Voir qui vous a liké</li>
                  <li>✅ Utiliser les filtres avancés</li>
                  <li>✅ Accéder à toutes les fonctionnalités premium</li>
                </ul>
              </div>
            )}
            
            <div className="actions">
              <Link to="/matching" className="btn btn-primary btn-lg">
                Commencer à matcher
              </Link>
              <Link to="/subscription" className="btn btn-outline">
                Voir mon abonnement
              </Link>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

