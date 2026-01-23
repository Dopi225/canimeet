import { memo } from 'react'
import './LightLoader.scss'

/**
 * 🎨 UX POLISH : Loader léger et discret (200-300ms)
 * Utilisé pour toutes les actions pour éviter les doubles clics
 * et rassurer l'utilisateur sans être intrusif
 */
const LightLoader = memo(function LightLoader({ 
  size = 'small', // 'small' | 'medium' | 'large'
  variant = 'default', // 'default' | 'inline' | 'overlay'
  text = null, // Texte optionnel à afficher
  className = ''
}) {
  const sizeClass = `light-loader--${size}`
  const variantClass = `light-loader--${variant}`
  
  return (
    <div className={`light-loader ${sizeClass} ${variantClass} ${className}`} role="status" aria-live="polite">
      <div className="light-loader-spinner" aria-hidden="true">
        <div className="spinner-circle"></div>
      </div>
      {text && (
        <span className="light-loader-text">{text}</span>
      )}
    </div>
  )
})

LightLoader.displayName = 'LightLoader'

export default LightLoader

