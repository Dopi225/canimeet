import { useEffect, useState } from 'react'
import { useSearchParams, Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { subscriptionApi } from '@/services/api'
import './SubscriptionSuccess.scss'

export default function SubscriptionSuccess() {
  const [searchParams] = useSearchParams()
  const queryClient = useQueryClient()
  const planType = searchParams.get('plan_type')
  const [loadingDone, setLoadingDone] = useState(false)

  // Invalider et refetch immédiatement au montage (retour Stripe)
  useEffect(() => {
    queryClient.invalidateQueries({ queryKey: ['subscription'] })
    queryClient.invalidateQueries({ queryKey: ['subscription-limits'] })
    const timer = setTimeout(() => setLoadingDone(true), 2500)
    return () => clearTimeout(timer)
  }, [queryClient])

  const { data: subscription, isFetching } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
    refetchOnMount: 'always',
  })

  const currentPlanType = subscription?.data?.subscription?.plan_type || planType || 'free'
  const isPremium = currentPlanType === 'premium'
  return (
    <div className="subscription-success-page">
      <div className="container">
        {!loadingDone && isFetching ? (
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
                ? 'Félicitations ! Votre abonnement Premium est maintenant actif.'
                : 'Votre paiement a été traité. Votre abonnement sera actif sous quelques instants. Si besoin, rafraîchissez la page ou consultez « Mon abonnement ».'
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

