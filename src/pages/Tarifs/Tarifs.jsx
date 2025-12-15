import { Link } from 'react-router-dom'
import PricingTable from '@/components/Subscription/PricingTable'
import './Tarifs.scss'

export default function Tarifs() {
  return (
    <div className="tarifs-page">
      <div className="container">
        <header className="tarifs-hero">
          <h1>Découvrir Premium</h1>
          <p className="page-subtitle">
            Comparez les plans, visualisez tous les avantages et préparez votre stratégie –
            dans cette version bêta, tout le parcours de paiement est simulé, aucun débit réel n’a lieu.
          </p>
          <div className="tarifs-hero-actions">
            <Link to="/subscription" className="btn btn-primary btn-sm">
              Aller sur « Mon abonnement »
            </Link>
            <Link to="/help/subscription-guide" className="btn btn-ghost btn-sm">
              Comprendre le fonctionnement
            </Link>
          </div>
        </header>
        
        <PricingTable />

        <section className="tarifs-why">
          <h2>Pourquoi passer Premium ?</h2>
          <div className="tarifs-why-grid">
            <div className="tarifs-why-card">
              <h3>Plus de rencontres qualifiées</h3>
              <p>
                Swipes et likes illimités, matching prioritaire et visibilité boostée
                pour rencontrer plus rapidement les bons profils pour votre animal.
              </p>
            </div>
            <div className="tarifs-why-card">
              <h3>Contrôle total de vos critères</h3>
              <p>
                Filtres avancés, rayon étendu, historique des likes et statistiques
                détaillées pour comprendre ce qui fonctionne vraiment.
              </p>
            </div>
            <div className="tarifs-why-card">
              <h3>Suivi complet de votre activité</h3>
              <p>
                Statistiques claires, historique des likes et des matches et meilleure
                compréhension de ce qui fonctionne pour votre animal.
              </p>
            </div>
          </div>
          <p className="tarifs-why-note">
            Vous pouvez à tout moment gérer votre abonnement ou revenir au plan gratuit depuis la page{' '}
            <Link to="/subscription">Mon abonnement</Link>. En bêta, toutes ces actions sont purement
            simulées, sans impact de facturation.
          </p>
        </section>

        <section className="tarifs-cta">
          <h2>Prochaine étape</h2>
          <p>
            Lorsque vous serez prêt à passer Premium, tout se passera depuis l’écran{' '}
            <Link to="/subscription">Mon abonnement</Link>. Pour l’instant, explorez tranquillement les
            offres et préparez votre lancement – rien n’est facturé.
          </p>
          <div className="tarifs-cta-actions">
            <Link to="/subscription" className="btn btn-primary">
              Ouvrir « Mon abonnement » (simulation)
            </Link>
          </div>
        </section>

        <div className="trust-badges">
          <div className="trust-item">
            <span className="trust-icon">🔒</span>
            <p>Paiement sécurisé (Stripe) une fois activé</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">↩️</span>
            <p>Annulation simple depuis « Mon abonnement »</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">✅</span>
            <p>Essai gratuit prévu au lancement</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">💰</span>
            <p>Offres spéciales early users au démarrage</p>
          </div>
        </div>
      </div>
    </div>
  )
}

