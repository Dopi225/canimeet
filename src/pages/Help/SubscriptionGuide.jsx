import { Link } from 'react-router-dom'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import './HelpPages.scss'

export default function SubscriptionGuide() {
  const { isPremium } = useSubscriptionLimits()

  return (
    <div className="help-page">
      <div className="container">
        <h1>Guide des Abonnements</h1>
        <p className="page-subtitle">
          Tout ce que vous devez savoir sur les abonnements CaniMeet
        </p>

        <div className="help-content">
          <section className="help-section">
            <h2>📋 Plans Disponibles</h2>
            
            <div className="plan-comparison">
              <div className="plan-card">
                <h3>🆓 Gratuit</h3>
                <ul>
                  <li>✅ 10 swipes par jour</li>
                  <li>✅ 10 likes par jour</li>
                  <li>✅ Messages illimités</li>
                  <li>✅ Jusqu’à 2 animaux</li>
                  <li>✅ 3 photos par animal</li>
                  <li>✅ Découverte standard des profils (tri optimisé)</li>
                  <li>✅ 1 activité par mois</li>
                </ul>
              </div>

              <div className="plan-card plan-card-premium">
                <h3>💎 Premium</h3>
                <div className="plan-price">€4.99/mois ou €49.99/an</div>
                <ul>
                  <li>✅ Swipes illimités</li>
                  <li>✅ Likes illimités</li>
                  <li>✅ Voir qui vous a liké</li>
                  <li>✅ Filtres avancés</li>
                  <li>✅ Plus de contrôle et de pertinence</li>
                  <li>✅ Jusqu'à 10 photos par animal</li>
                  <li>✅ Jusqu'à 4 animaux</li>
                  <li>✅ 5 activités par mois</li>
                  <li>✅ 3 rewinds par jour</li>
                  <li>✅ Statistiques détaillées</li>
                </ul>
                {!isPremium && (
                  <Link to="/subscription" className="btn btn-primary">
                    Passer Premium
                  </Link>
                )}
              </div>
            </div>
          </section>

          <section className="help-section">
            <h2>💳 Comment Souscrire ?</h2>
            <ol className="help-steps">
              <li>
                <strong>Choisissez votre plan</strong>
                <p>Rendez-vous sur la page <Link to="/subscription">Abonnement</Link> et sélectionnez le plan qui vous convient.</p>
              </li>
              <li>
                <strong>Paiement sécurisé</strong>
                <p>Vous serez redirigé vers Stripe, notre partenaire de paiement sécurisé. Aucune donnée bancaire n'est stockée sur nos serveurs.</p>
              </li>
              <li>
                <strong>Activation immédiate</strong>
                <p>Une fois le paiement confirmé, votre abonnement est activé immédiatement et vous pouvez profiter de tous les avantages.</p>
              </li>
            </ol>
          </section>

          <section className="help-section">
            <h2>🔄 Gestion de l'Abonnement</h2>
            
            <div className="help-faq">
              <div className="faq-item">
                <h4>Comment annuler mon abonnement ?</h4>
                <p>Vous pouvez annuler votre abonnement à tout moment depuis la page <Link to="/subscription">Abonnement</Link>. L'annulation prend effet à la fin de la période payée.</p>
              </div>

              <div className="faq-item">
                <h4>Que se passe-t-il après l'annulation ?</h4>
                <p>Vous conservez l'accès Premium jusqu'à la fin de la période payée. Ensuite, votre compte repasse en mode Gratuit avec les limitations correspondantes.</p>
              </div>

              <div className="faq-item">
                <h4>Puis-je changer de plan ?</h4>
                <p>Oui, vous pouvez passer d'un plan à un autre à tout moment. Le nouveau plan prend effet immédiatement et un ajustement sera effectué sur votre facture.</p>
              </div>

              <div className="faq-item">
                <h4>Y a-t-il un essai gratuit ?</h4>
                <p>
                  Selon l’offre et la configuration de paiement en cours, un essai gratuit peut être proposé avant activation de la
                  facturation.
                </p>
              </div>
            </div>
          </section>

          <section className="help-section">
            <h2>💰 Remboursements</h2>
            <p>Conformément à la législation européenne, vous disposez d'un <strong>droit de rétractation de 14 jours</strong> à compter de la souscription.</p>
            <p>Pour demander un remboursement, contactez-nous via la page <Link to="/contact">Contact</Link> ou utilisez la fonctionnalité Feedback dans l'application.</p>
          </section>

          <section className="help-section">
            <h2>❓ Besoin d'Aide ?</h2>
            <p>Si vous avez des questions ou rencontrez un problème :</p>
            <ul>
              <li>📧 Contactez-nous via <Link to="/contact">Contact</Link></li>
              <li>💬 Utilisez la fonctionnalité Feedback dans l'application</li>
              <li>📖 Consultez notre <Link to="/help/subscription-faq">FAQ</Link></li>
            </ul>
          </section>

          {isPremium && (
            <section className="help-section help-section-success">
              <h2>✅ Votre Statut Actuel</h2>
              <p>Vous êtes actuellement abonné au plan <strong>Premium</strong>.</p>
              <Link to="/subscription" className="btn btn-outline">
                Gérer mon abonnement
              </Link>
            </section>
          )}
        </div>
      </div>
    </div>
  )
}

