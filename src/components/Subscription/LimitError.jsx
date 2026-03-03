import { useNavigate } from 'react-router-dom'
import toast from 'react-hot-toast'
import { PAYMENTS_ENABLED } from '@/config/payments'
import './LimitError.scss'

export default function LimitError({ error, upgradeAction }) {
  const navigate = useNavigate()
  
  if (!error) return null

  const handleUpgradeClick = () => {
    if (!PAYMENTS_ENABLED) {
      toast.dismiss()
      toast(
        "Souscription indisponible pour le moment.\nVous pourrez activer ce plan dès que le paiement sera réouvert.",
        { icon: '💳', duration: 5000 }
      )
      return
    }
    navigate('/subscription')
  }
  
  return (
    <div className="limit-error">
      <div className="error-icon">⚠️</div>
      <div className="error-content">
        <p className="error-message">{error.message}</p>
        {error.upgrade_message && (
          <p className="upgrade-message">{error.upgrade_message}</p>
        )}
        {upgradeAction && (
          <button 
            className="btn btn-primary"
            onClick={handleUpgradeClick}
          >
            Passer Premium
          </button>
        )}
      </div>
    </div>
  )
}

