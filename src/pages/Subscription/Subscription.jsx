import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import PricingTable from '@/components/Subscription/PricingTable'
import SubscriptionCard from '@/components/Subscription/SubscriptionCard'
import './Subscription.scss'

export default function Subscription() {
  const queryClient = useQueryClient()

  const { data: currentSubscription } = useQuery({
    queryKey: ['subscription'],
    queryFn: () => subscriptionApi.getCurrent(),
  })

  const { data: invoices } = useQuery({
    queryKey: ['subscription-invoices'],
    queryFn: () => subscriptionApi.getInvoices(),
  })
  
  const subscription = currentSubscription?.data?.subscription || null
  const planType = subscription?.plan_type || 'free'
  const status = subscription?.status || 'active'

  const isPremium = planType === 'premium'

  const humanStatus = useMemo(() => {
    switch (status) {
      case 'trial':
        return 'Essai gratuit'
      case 'cancelled':
      case 'canceled':
        return 'Annulé'
      case 'expired':
        return 'Expiré'
      case 'active':
      default:
        return isPremium ? 'Actif' : 'Gratuit'
    }
  }, [status, isPremium])

  const humanPlanLabel = useMemo(() => {
    if (planType === 'premium') return 'Premium'
    return 'Gratuit'
  }, [planType])

  const cancelSubscription = useMutation({
    mutationFn: () => subscriptionApi.cancel(),
    onSuccess: () => {
      toast.success('Votre abonnement a été marqué comme annulé (simulation bêta).')
      queryClient.invalidateQueries({ queryKey: ['subscription'] })
      queryClient.invalidateQueries({ queryKey: ['subscription-invoices'] })
    },
    onError: (error) => {
      // Fallback défensif
      const message = error?.response?.data?.error || "Impossible de simuler l'annulation pour le moment."
      toast.error(message)
    },
  })

  const sortedInvoices = useMemo(() => {
    if (!Array.isArray(invoices?.data)) return []
    return [...invoices.data].sort((a, b) => {
      const da = a.created_at ? new Date(a.created_at).getTime() : 0
      const db = b.created_at ? new Date(b.created_at).getTime() : 0
      return db - da
    })
  }, [invoices?.data])
  
  return (
    <div className="subscription-page">
      <div className="container">
        <h1>{isPremium ? 'Mon abonnement' : 'Découvrir Premium'}</h1>
        <p className="page-subtitle">
          Débloquez toutes les fonctionnalités premium et augmentez vos chances de trouver le compagnon parfait pour votre animal.
          Dans cette version bêta, tout le parcours est simulé : aucun paiement réel n’est effectué.
        </p>
        
        <div className="subscription-layout">
          <section className="subscription-main">
            <div className="current-subscription">
              <SubscriptionCard />
              <div className="subscription-status">
                <p>
                  <strong>Statut :</strong> {humanStatus}
                </p>
                <p>
                  <strong>Plan actuel :</strong> {humanPlanLabel}
                </p>
                {subscription?.expires_at && (
                  <p>
                    <strong>Renouvellement prévu le :</strong>{' '}
                    {new Date(subscription.expires_at).toLocaleDateString('fr-FR', {
                      day: 'numeric',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </p>
                )}
                {!subscription?.expires_at && isPremium && (
                  <p className="beta-hint">
                    En bêta, la date de renouvellement est simulée. Aucun prélèvement réel ne sera effectué.
                  </p>
                )}

                {isPremium && (
                  <div className="subscription-manage">
                    <h3>Gérer mon abonnement</h3>
                    {(status === 'active' || status === 'trial') ? (
                      <>
                        <p>
                          Vous pouvez simuler ici l&apos;annulation de votre abonnement, comme si vous passiez par Stripe.
                          Aucune carte bancaire n&apos;est débitée dans cette version bêta.
                        </p>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={cancelSubscription.isPending}
                          onClick={() => cancelSubscription.mutate()}
                        >
                          {cancelSubscription.isPending
                            ? 'Annulation en cours...'
                            : 'Annuler mon abonnement (simulation)'}
                        </button>
                      </>
                    ) : (
                      <>
                        <p>
                          Votre abonnement est marqué comme annulé / expiré dans l&apos;interface. Pour préparer un retour
                          Premium, vous pouvez revoir les offres et le comparatif.
                        </p>
                        <Link to="/tarifs" className="btn btn-primary btn-sm">
                          Découvrir les offres pour reprendre
                        </Link>
                      </>
                    )}
                    <p className="beta-note">
                      En version bêta, cette action met uniquement à jour l&apos;état de votre abonnement dans CaniMeet,
                      sans aucun impact de facturation réelle.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <section className="subscription-benefits">
              <h2>Avantages débloqués</h2>
              <p className="section-subtitle">
                Vos avantages dépendent de votre plan actuel. En mode gratuit, vous voyez exactement ce que vous débloquerez en passant Premium.
              </p>
              <div className="benefits-grid">
                <div className={`benefit-card ${isPremium ? 'benefit-card--active' : ''}`}>
                  <h3>Visibilité & matching</h3>
                  <ul>
                    <li>✅ Swipes illimités (Premium)</li>
                    <li>✅ Matching prioritaire sur les profils actifs</li>
                    <li>✅ Boosts temporaires de visibilité (Premium+)</li>
                    <li>✅ Mise en avant automatique de votre profil</li>
                  </ul>
                </div>
                <div className={`benefit-card ${isPremium ? 'benefit-card--active' : ''}`}>
                  <h3>Contrôle & confort</h3>
                  <ul>
                    <li>✅ Voir qui vous a liké avant de matcher</li>
                    <li>✅ Filtres avancés (race, taille, activités, etc.)</li>
                    <li>✅ Mode invisible pour parcourir discrètement</li>
                  </ul>
                </div>
                <div className={`benefit-card ${isPremium ? 'benefit-card--active' : ''}`}>
                  <h3>Multi-profils & médias</h3>
                  <ul>
                  <li>✅ Jusqu’à 2 animaux en Gratuit, jusqu’à 4 en Premium</li>
                  <li>✅ Jusqu’à 3 photos par animal en Gratuit, 10 en Premium</li>
                    <li>✅ Historique complet de vos likes et matches</li>
                  </ul>
                </div>
                <div className={`benefit-card ${isPremium ? 'benefit-card--active' : ''}`}>
                  <h3>Statistiques & pilotage</h3>
                  <ul>
                    <li>✅ Statistiques détaillées de votre profil</li>
                    <li>✅ Taux de réponses et de matches</li>
                    <li>✅ Accès anticipé aux nouvelles fonctionnalités</li>
                  </ul>
                </div>
              </div>
            </section>

            <section className="subscription-why">
              <h2>Pourquoi passer Premium ?</h2>
              <p>
                CaniMeet reste utilisable gratuitement, mais le mode Premium est pensé pour les utilisateurs qui souhaitent
                optimiser réellement leurs chances de match, suivre la visibilité de leurs profils et gérer plusieurs animaux
                de façon professionnelle.
              </p>
              <ul>
                <li>🔍 Vous gagnez du temps grâce aux filtres avancés et aux suggestions plus pertinentes.</li>
                <li>💬 Vous entrez en contact plus vite grâce à la vue “Qui m’a liké ?” et à une meilleure mise en avant.</li>
                <li>📈 Vous suivez l’impact réel de vos profils (visites, likes, matches) avec des statistiques claires.</li>
                <li>💼 Premium est pensé pour les utilisateurs les plus actifs qui veulent un suivi complet.</li>
              </ul>
            <p className="soft-copy">
              En version bêta, tout est simulé : vous pouvez explorer les écrans, comprendre la logique et préparer votre
              stratégie, sans aucun engagement financier.
            </p>
            </section>
          </section>

          <aside className="subscription-sidebar">
            <section className="subscription-offers">
              <h2>Offres & comparatif</h2>
              <PricingTable />
            </section>

            <section className="subscription-history">
              <h3>Historique & statut</h3>
              {sortedInvoices.length === 0 ? (
                <p className="history-empty">
                  En bêta, aucun paiement réel n’est enregistré. Lorsque la monétisation sera active, vos factures et
                  changements de plan apparaîtront ici comme dans un tableau de bord Stripe.
                </p>
              ) : (
                <table className="history-table">
                  <thead>
                    <tr>
                      <th>Date</th>
                      <th>Montant</th>
                      <th>Statut</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedInvoices.map((invoice) => (
                      <tr key={invoice.id}>
                        <td>
                          {invoice.created_at
                            ? new Date(invoice.created_at).toLocaleDateString('fr-FR', {
                                day: 'numeric',
                                month: 'short',
                                year: 'numeric',
                              })
                            : '-'}
                        </td>
                        <td>{invoice.total_amount != null ? `${invoice.total_amount.toFixed(2)} €` : '-'}</td>
                        <td>{invoice.status || '-'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </section>

            <section className="subscription-trust">
              <h3>Confiance & flexibilité</h3>
              <div className="trust-badges">
                <div className="trust-item">
                  <span className="trust-icon">🔒</span>
                  <p>Paiement sécurisé (Stripe, une fois activé)</p>
                </div>
                <div className="trust-item">
                  <span className="trust-icon">↩️</span>
                  <p>Annulation simple depuis cet écran</p>
                </div>
                <div className="trust-item">
                  <span className="trust-icon">✅</span>
                  <p>Essai gratuit prévu au lancement</p>
                </div>
                <div className="trust-item">
                  <span className="trust-icon">💰</span>
                  <p>Offre spéciale “early users” au démarrage</p>
                </div>
              </div>
            </section>
          </aside>
        </div>

        <div className="faq-section">
          <h2>Questions fréquentes</h2>
          <div className="faq-item">
            <h3>Puis-je annuler mon abonnement ?</h3>
            <p>
              Oui, l’annulation se fera directement depuis “Mon abonnement”. En version bêta, cette action est simulée :
              aucun prélèvement n’est réellement stoppé puisque aucun paiement n’est encore effectué.
            </p>
          </div>
          <div className="faq-item">
            <h3>Y a-t-il un essai gratuit ?</h3>
            <p>
              L’essai gratuit fait partie de la stratégie de lancement. L’interface est déjà prête pour gérer les périodes
              d’essai, les renouvellements et les annulations comme avec Stripe.
            </p>
          </div>
          <div className="faq-item">
            <h3>Quelles données sont envoyées à Stripe ?</h3>
            <p>
              Tant que le paiement est désactivé, aucune donnée n’est transmise. Lorsque Stripe sera activé, seules les
              informations strictement nécessaires au paiement seront envoyées, conformément aux guides de sécurité déjà
              en place.
            </p>
          </div>
          <div className="faq-item">
            <h3>Que voient les autres utilisateurs ?</h3>
            <p>
              Les badges Premium sont déjà gérés : dès qu’un abonnement est actif, votre profil est mis en avant
              de manière visible mais non intrusive dans le matching, les activités et les conversations.
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

