import { Link } from 'react-router-dom'
import './SubscriptionCancel.scss'

export default function SubscriptionCancel() {
  return (
    <div className="subscription-cancel-page">
      <div className="container">
        <div className="cancel-icon">😔</div>
        <h1>Paiement annulé</h1>
        <p className="cancel-message">
          Votre paiement a été annulé. Aucun montant n'a été débité.
        </p>
        <p className="cancel-hint">
          Si vous souhaitez passer Premium plus tard, vous pouvez toujours le faire depuis la page d'abonnement.
        </p>
        
        <div className="actions">
          <Link to="/subscription" className="btn btn-primary btn-lg">
            Réessayer
          </Link>
          <Link to="/home" className="btn btn-outline">
            Retour à l'accueil
          </Link>
        </div>
      </div>
    </div>
  )
}

