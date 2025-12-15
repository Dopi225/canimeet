import { useNavigate } from 'react-router-dom'
import './LimitError.scss'

export default function LimitError({ error, upgradeAction }) {
  const navigate = useNavigate()
  
  if (!error) return null
  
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
            onClick={() => navigate('/subscription')}
          >
            Passer Premium
          </button>
        )}
      </div>
    </div>
  )
}

