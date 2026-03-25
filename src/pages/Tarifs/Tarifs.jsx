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
            Comparez les plans, visualisez tous les avantages et choisissez l’offre la plus adaptée –
            le paiement peut être momentanément indisponible selon la configuration.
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
                Priorité d’affichage, meilleure visibilité et outils pour gagner du temps
                et rencontrer plus vite les bons profils pour ton animal.
              </p>
            </div>
            <div className="tarifs-why-card">
              <h3>Controle total de tes criteres</h3>
              <p>
                Filtres avancés, préférences affinées, historique des likes et statistiques
                détaillées pour comprendre ce qui fonctionne vraiment.
              </p>
            </div>
            <div className="tarifs-why-card">
              <h3>Suivi complet de ton activite</h3>
              <p>
                Statistiques claires, historique des likes et des matches et meilleure
                comprehension de ce qui fonctionne pour ton animal.
              </p>
            </div>
          </div>
          <p className="tarifs-why-note">
            Tu peux a tout moment gerer ton abonnement ou revenir au plan gratuit depuis la page{' '}
            <Link to="/subscription">Mon abonnement</Link>.
          </p>
        </section>

        <section className="tarifs-cta">
          <h2>Prochaine étape</h2>
          <p>
            Lorsque Tu serez prêt à passer Premium, tout se passera depuis l’écran{' '}
            <Link to="/subscription">Mon abonnement</Link>. Tu peux explorer tranquillement les offres et benefices.
          </p>
          <div className="tarifs-cta-actions">
            <Link to="/subscription" className="btn btn-primary">
              Ouvrir « Mon abonnement »
            </Link>
          </div>
        </section>

        <div className="trust-badges">
          <div className="trust-item">
            <span className="trust-icon">Securise</span>
            <p>Paiement sécurisé (Stripe) une fois activé</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">↩️</span>
            <p>Annulation simple depuis « Mon abonnement »</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">Valide</span>
            <p>Essai gratuit (selon offre en cours)</p>
          </div>
          <div className="trust-item">
            <span className="trust-icon">Offres</span>
            <p>Offres ponctuelles (selon disponibilité)</p>
          </div>
        </div>
      </div>
    </div>
  )
}


