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
          Tout ce que Tu devez savoir sur les abonnements INWOOF
        </p>

        <div className="help-content">
          <section className="help-section">
            <h2>Plans disponibles</h2>
            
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
                <h3>Premium</h3>
                <div className="plan-price">€4.99/mois ou €49.99/an</div>
                <ul>
                  <li>✅ Swipes illimités</li>
                  <li>✅ Likes illimités</li>
                  <li>✅ Voir qui Tu a liké</li>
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
            <h2>Comment souscrire ?</h2>
            <ol className="help-steps">
              <li>
                <strong>Choisissez Ton plan</strong>
                <p>Rendez-Tu sur la page <Link to="/subscription">Abonnement</Link> et sélectionnez le plan qui Tu convient.</p>
              </li>
              <li>
                <strong>Paiement sécurisé</strong>
                <p>Tu seras redirige vers Stripe, notre partenaire de paiement securise. Aucune donnee bancaire n'est stockee sur nos serveurs.</p>
              </li>
              <li>
                <strong>Activation immédiate</strong>
                <p>Une fois le paiement confirme, ton abonnement est active immediatement et tu peux profiter de tous les avantages.</p>
              </li>
            </ol>
          </section>

          <section className="help-section">
            <h2>Gestion de l'abonnement</h2>
            
            <div className="help-faq">
              <div className="faq-item">
                <h4>Comment annuler mon abonnement ?</h4>
                <p>Tu peux annuler ton abonnement a tout moment depuis la page <Link to="/subscription">Abonnement</Link>. L'annulation prend effet a la fin de la periode payee.</p>
              </div>

              <div className="faq-item">
                <h4>Que se passe-t-il après l'annulation ?</h4>
                <p>Tu conserves l'acces Premium jusqu'a la fin de la periode payee. Ensuite, ton compte repasse en mode Gratuit avec les limitations correspondantes.</p>
              </div>

              <div className="faq-item">
                <h4>Puis-je changer de plan ?</h4>
                <p>Oui, tu peux passer d'un plan a un autre a tout moment. Le nouveau plan prend effet immediatement et un ajustement sera effectue sur ta facture.</p>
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
            <h2>Remboursements</h2>
            <p>Conformément à la législation européenne, Tu disposez d'un <strong>droit de rétractation de 14 jours</strong> à compter de la souscription.</p>
            <p>Pour demander un remboursement, contactez-nous via la page <Link to="/contact">Contact</Link> ou utilisez la fonctionnalité Feedback dans l'application.</p>
          </section>

          <section className="help-section">
            <h2>❓ Besoin d'Aide ?</h2>
            <p>Si Tu avez des questions ou rencontrez un problème :</p>
            <ul>
              <li>📧 Contactez-nous via <Link to="/contact">Contact</Link></li>
              <li>💬 Utilisez la fonctionnalité Feedback dans l'application</li>
              <li>📖 Consultez notre <Link to="/help/subscription-faq">FAQ</Link></li>
            </ul>
          </section>

          {isPremium && (
            <section className="help-section help-section-success">
              <h2>✅ Ton Statut Actuel</h2>
              <p>Tu êtes actuellement abonné au plan <strong>Premium</strong>.</p>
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


