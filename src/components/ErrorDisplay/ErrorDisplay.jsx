import { getErrorMessage } from '@/lib/errorMessages'
import './ErrorDisplay.scss'

/**
 * 🔥 PHASE 2.3 : Composant pour afficher les erreurs avec messages contextuels
 */
export default function ErrorDisplay({ error, onRetry, onAction, className = '' }) {
  const errorInfo = getErrorMessage(error)
  
  const handleAction = () => {
    if (errorInfo.retryable && onRetry) {
      onRetry()
    } else if (onAction) {
      onAction()
    }
  }
  
  return (
    <div className={`error-display ${className}`} role="alert" aria-live="polite">
      <div className="error-display__icon">{errorInfo.icon}</div>
      <h3 className="error-display__title">{errorInfo.title}</h3>
      <p className="error-display__message">{errorInfo.message}</p>
      {(errorInfo.retryable || onAction) && (
        <button 
          onClick={handleAction}
          className="error-display__action btn btn-primary"
          aria-label={errorInfo.action}
        >
          {errorInfo.action}
        </button>
      )}
    </div>
  )
}

