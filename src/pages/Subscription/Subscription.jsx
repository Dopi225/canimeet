import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { subscriptionApi } from '@/services/api'
import PricingTable from '@/components/Subscription/PricingTable'
import SubscriptionCard from '@/components/Subscription/SubscriptionCard'
import { PHASE_1 } from '@/config/phase1'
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
      toast.success('Votre abonnement a été marqué comme annulé.')
      queryClient.invalidateQueries({ queryKey: ['subscription'] })
      queryClient.invalidateQueries({ queryKey: ['subscription-invoices'] })
    },
    onError: (error) => {
      // Fallback défensif
      const message = error?.response?.data?.error || "Impossible d'annuler l'abonnement pour le moment."
      toast.error(message)
    },
  })

  // NOTE: éviter une memoisation trop fine ici (compat React Compiler)
  const sortedInvoices = useMemo(() => {
    if (!Array.isArray(invoices?.data)) return []
    return [...invoices.data].sort((a, b) => {
      const da = a.created_at ? new Date(a.created_at).getTime() : 0
      const db = b.created_at ? new Date(b.created_at).getTime() : 0
      return db - da
    })
  }, [invoices])
  
  return (
    <div className="subscription-page">
      <div className="container">
        <h1>{isPremium ? 'Mon abonnement' : 'Découvrir Premium'}</h1>
        <p className="page-subtitle">
          Premium est conçu comme un accélérateur : plus de confort, plus de visibilité et plus d’insights.
          Découvrez Premium en toute tranquillité.
        </p>

        {PHASE_1 && (
          <div className="premium-info-banner">
            <div className="info-icon">📍</div>
            <div className="info-content">
              <h3>Premium, en pratique</h3>
              <p>
                Premium est un <strong>accélérateur</strong> (priorité d’affichage) et des <strong>insights</strong>
                (compatibilité, likes reçus, stats simples) pour gagner du temps.
              </p>
            </div>
          </div>
        )}
        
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
                  <p className="subscription-hint">
                    La date de renouvellement peut varier selon votre offre et votre mode de paiement.
                  </p>
                )}

                {isPremium && (
                  <div className="subscription-manage">
                    <h3>Gérer mon abonnement</h3>
                    {(status === 'active' || status === 'trial') ? (
                      <>
                        <p>
                          Vous pouvez demander l’annulation ici. L’abonnement sera marqué comme annulé dans l’application.
                        </p>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          disabled={cancelSubscription.isPending}
                          onClick={() => cancelSubscription.mutate()}
                        >
                          {cancelSubscription.isPending
                            ? 'Annulation en cours...'
                            : 'Annuler mon abonnement'}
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
                    <p className="subscription-note">
                      Besoin d’aide ? Consultez la page <Link to="/help/subscription-faq">FAQ</Link> ou contactez-nous.
                    </p>
                  </div>
                )}
              </div>
            </div>

            <section className="subscription-benefits">
              <h2>Avantages Premium</h2>
              <p className="section-subtitle">
                Vos avantages dépendent de votre plan actuel. En gratuit, vous gardez l’essentiel ; Premium ajoute du confort et des insights.
              </p>
              <div className="benefits-grid">
                <div className={`benefit-card ${isPremium ? 'benefit-card--active' : ''}`}>
                  <h3>Visibilité & matching</h3>
                  <ul>
                    <li>✅ Swipes illimités (Premium)</li>
                    <li>✅ Matching prioritaire sur les profils actifs</li>
                    <li>✅ Mise en avant renforcée (Premium)</li>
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
                    <li>✅ Outils d’analyse simples pour ajuster votre profil</li>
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
              Premium est idéal si vous utilisez l’app régulièrement et souhaitez un maximum de confort et de clarté.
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
                  Vos factures et changements de plan apparaîtront ici lorsque la facturation est activée.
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
                  <p>Essai gratuit (selon offre en cours)</p>
                </div>
                <div className="trust-item">
                  <span className="trust-icon">💰</span>
                  <p>Offres ponctuelles (selon disponibilité)</p>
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
              Oui, directement depuis “Mon abonnement”. L’annulation marque l’abonnement comme annulé dans l’application.
            </p>
          </div>
          <div className="faq-item">
            <h3>Y a-t-il un essai gratuit ?</h3>
            <p>
              Selon l’offre en cours, un essai gratuit peut être proposé avant activation de la facturation.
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

