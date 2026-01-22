import React from 'react'
import logger from '@/lib/logger.js'
import { observeError } from '@/lib/observability.js'
import './ErrorBoundary.scss'

/**
 * 🛡️ ERROR BOUNDARY LOCALE - Pour features spécifiques
 * 
 * Utilisation : Envelopper une feature critique pour isoler les erreurs
 * et afficher un fallback non-bloquant au lieu de casser toute l'app
 * 
 * Exemple :
 * <LocalErrorBoundary fallback={<FeatureUnavailable />}>
 *   <CriticalFeature />
 * </LocalErrorBoundary>
 */
class LocalErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { 
      hasError: false, 
      error: null, 
      errorInfo: null,
      retryCount: 0
    }
  }

  static getDerivedStateFromError(error) {
    const msg = error?.message || ''
    
    // Filtrer les erreurs qui ne devraient pas déclencher l'ErrorBoundary
    if (msg.includes('ChunkLoadError') || 
        msg.includes('Loading chunk') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        error?.name === 'ChunkLoadError') {
      return null
    }
    
    if (msg.includes('Cannot read property') || 
        msg.includes('Cannot read properties') ||
        msg.includes('of null') ||
        msg.includes('of undefined')) {
      return null
    }
    
    return { hasError: true }
  }

  componentDidCatch(error, errorInfo) {
    const msg = error?.message || ''
    
    if (msg.includes('ChunkLoadError') || 
        msg.includes('Loading chunk') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        error?.name === 'ChunkLoadError') {
      return
    }
    
    if (msg.includes('Cannot read property') || 
        msg.includes('Cannot read properties') ||
        msg.includes('of null') ||
        msg.includes('of undefined')) {
      logger.warn('LocalErrorBoundary: Erreur de données manquantes:', {
        error: error?.toString(),
        message: error?.message,
        componentStack: errorInfo?.componentStack
      })
      return
    }

    // Logger l'erreur
    logger.error('LocalErrorBoundary caught an error:', {
      error: error?.toString(),
      message: error?.message,
      stack: error?.stack,
      name: error?.name,
      componentStack: errorInfo?.componentStack,
    })
    
    // 🎯 OBSERVABILITÉ : Observer l'erreur locale
    observeError(error, {
      type: 'error_boundary_local',
      componentStack: errorInfo?.componentStack,
      feature: this.props.featureName || 'unknown',
    })
    
    this.setState({
      error,
      errorInfo
    })
  }

  handleReset = () => {
    this.setState({ 
      hasError: false, 
      error: null,
      errorInfo: null,
      retryCount: this.state.retryCount + 1
    })
  }

  render() {
    if (this.state.hasError) {
      // Utiliser le fallback personnalisé si fourni
      if (this.props.fallback) {
        return this.props.fallback
      }
      
      // Fallback par défaut non-bloquant
      return (
        <div className="error-boundary error-boundary-local">
          <div className="error-boundary-content">
            <div className="error-boundary-icon">⚠️</div>
            <h3 className="error-boundary-title">Cette fonctionnalité est temporairement indisponible</h3>
            <p className="error-boundary-message">
              Une erreur s'est produite. Vous pouvez continuer à utiliser l'application.
            </p>
            
            {import.meta.env.DEV && this.state.error && (
              <details className="error-boundary-details">
                <summary>Détails (dev)</summary>
                <pre className="error-boundary-stack">
                  {this.state.error.toString()}
                  {this.state.errorInfo?.componentStack}
                </pre>
              </details>
            )}
            
            <div className="error-boundary-actions">
              <button 
                onClick={this.handleReset}
                className="error-boundary-button error-boundary-button-primary"
              >
                Réessayer
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default LocalErrorBoundary

