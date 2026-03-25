import { useState, useRef } from 'react'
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
  const [isVisible, setIsVisible] = useState(() => {
    if (typeof window === 'undefined') return true
    if (!dismissible || !title) return true
    const dismissedKey = `help-dismissed-${title.replace(/\s+/g, '-').toLowerCase()}`
    return localStorage.getItem(dismissedKey) !== 'true'
  })
  const helpRef = useRef(null)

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
        {icon != null && icon !== false && (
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

