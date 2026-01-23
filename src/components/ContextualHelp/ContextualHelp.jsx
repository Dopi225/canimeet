import { useState, useRef, useEffect } from 'react'
import './ContextualHelp.scss'

/**
 * 🎨 UX POLISH : Encadré d'aide contextuelle
 * Affiche une aide claire et guidée au moment clé
 * Utilisé pour : rendre chien actif, créer activité, etc.
 */
export default function ContextualHelp({
  title,
  content,
  icon = '💡',
  variant = 'info', // 'info' | 'success' | 'warning' | 'tip'
  dismissible = true,
  onDismiss,
  className = ''
}) {
  const [isVisible, setIsVisible] = useState(true)
  const helpRef = useRef(null)

  useEffect(() => {
    // Vérifier si l'aide a déjà été fermée (localStorage)
    if (dismissible && title) {
      const dismissedKey = `help-dismissed-${title.replace(/\s+/g, '-').toLowerCase()}`
      const wasDismissed = localStorage.getItem(dismissedKey)
      if (wasDismissed === 'true') {
        setIsVisible(false)
      }
    }
  }, [title, dismissible])

  const handleDismiss = () => {
    setIsVisible(false)
    if (dismissible && title) {
      const dismissedKey = `help-dismissed-${title.replace(/\s+/g, '-').toLowerCase()}`
      localStorage.setItem(dismissedKey, 'true')
    }
    if (onDismiss) {
      onDismiss()
    }
  }

  if (!isVisible) {
    return null
  }

  return (
    <div 
      ref={helpRef}
      className={`contextual-help contextual-help--${variant} ${className}`}
      role="alert"
      aria-live="polite"
    >
      <div className="contextual-help-content">
        {icon && (
          <span className="contextual-help-icon" aria-hidden="true">
            {icon}
          </span>
        )}
        <div className="contextual-help-text">
          {title && (
            <h4 className="contextual-help-title">{title}</h4>
          )}
          {content && (
            <p className="contextual-help-description">{content}</p>
          )}
        </div>
      </div>
      {dismissible && (
        <button
          className="contextual-help-close"
          onClick={handleDismiss}
          aria-label="Fermer l'aide"
          title="Ne plus afficher cette aide"
        >
          ✕
        </button>
      )}
    </div>
  )
}

