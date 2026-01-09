import { useEffect, useState } from 'react'
import './FeedbackMessage.scss'

/**
 * 🎨 UX POLISH : Message de feedback contextualisé
 * Affiche des messages de succès/erreur clairs et informatifs
 * Jamais un simple "erreur" - toujours contextualisé
 */
export default function FeedbackMessage({
  type = 'info', // 'success' | 'error' | 'warning' | 'info'
  title,
  message,
  details,
  onDismiss,
  autoDismiss = true,
  dismissDelay = 5000,
  className = ''
}) {
  const [isVisible, setIsVisible] = useState(true)

  useEffect(() => {
    if (autoDismiss && isVisible) {
      const timer = setTimeout(() => {
        setIsVisible(false)
        if (onDismiss) {
          onDismiss()
        }
      }, dismissDelay)
      return () => clearTimeout(timer)
    }
  }, [autoDismiss, dismissDelay, isVisible, onDismiss])

  if (!isVisible) {
    return null
  }

  const handleDismiss = () => {
    setIsVisible(false)
    if (onDismiss) {
      onDismiss()
    }
  }

  const icons = {
    success: '✅',
    error: '❌',
    warning: '⚠️',
    info: 'ℹ️'
  }

  return (
    <div 
      className={`feedback-message feedback-message--${type} ${className}`}
      role="alert"
      aria-live={type === 'error' ? 'assertive' : 'polite'}
    >
      <div className="feedback-message-content">
        <span className="feedback-message-icon" aria-hidden="true">
          {icons[type]}
        </span>
        <div className="feedback-message-text">
          {title && (
            <h4 className="feedback-message-title">{title}</h4>
          )}
          {message && (
            <p className="feedback-message-description">{message}</p>
          )}
          {details && (
            <p className="feedback-message-details">{details}</p>
          )}
        </div>
      </div>
      {onDismiss && (
        <button
          className="feedback-message-close"
          onClick={handleDismiss}
          aria-label="Fermer le message"
          title="Fermer"
        >
          ✕
        </button>
      )}
    </div>
  )
}

