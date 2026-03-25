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
            <p>Activation de ton abonnement...</p>
          </div>
        ) : (
          <>
            <div className="success-icon">OK</div>
            <h1>Abonnement activé avec succès !</h1>
            <p className="success-message">
              {isPremium
                ? 'Felicitations. Ton abonnement Premium est maintenant actif.'
                : 'Ton paiement a ete traite. Ton abonnement sera actif sous quelques instants. Si besoin, rafraichis la page ou consulte « Mon abonnement ».'
              }
            </p>
            
            {isPremium && (
              <div className="premium-benefits">
                <h2>Tu peux maintenant :</h2>
                <ul>
                  <li>Swiper illimite</li>
                  <li>Voir qui t'a like</li>
                  <li>Utiliser les filtres avances</li>
                  <li>Acceder a toutes les fonctionnalites premium</li>
                </ul>
              </div>
            )}
            
            <div className="actions">
              <Link to="/near-me" className="btn btn-primary btn-lg">
                Retour à l’accueil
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

