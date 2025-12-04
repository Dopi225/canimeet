import React from 'react'
import logger from '@/lib/logger.js'
import './ErrorBoundary.scss'

/**
 * Composant ErrorBoundary pour capturer les erreurs React
 * Empêche l'application de crasher complètement en cas d'erreur
 */
class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { 
      hasError: false, 
      error: null,
      errorInfo: null
    }
  }

  static getDerivedStateFromError(error) {
    // Mettre à jour l'état pour afficher l'UI de fallback
    return { hasError: true }
  }

  componentDidCatch(error, errorInfo) {
    // Logger l'erreur pour le debugging
    logger.error('ErrorBoundary caught an error:', error, errorInfo)
    
    // En production, on pourrait envoyer à un service de monitoring
    if (import.meta.env.PROD) {
      // Optionnel : envoyer à Sentry ou similaire
      // if (window.Sentry) {
      //   window.Sentry.captureException(error, { contexts: { react: errorInfo } })
      // }
    }
    
    this.setState({
      error,
      errorInfo
    })
  }

  handleReset = () => {
    this.setState({ 
      hasError: false, 
      error: null,
      errorInfo: null 
    })
  }

  render() {
    if (this.state.hasError) {
      // UI de fallback personnalisée
      return (
        <div className="error-boundary">
          <div className="error-boundary-content">
            <div className="error-boundary-icon">⚠️</div>
            <h1 className="error-boundary-title">Oups ! Une erreur s'est produite</h1>
            <p className="error-boundary-message">
              Désolé, quelque chose s'est mal passé. Veuillez réessayer.
            </p>
            
            {import.meta.env.DEV && this.state.error && (
              <details className="error-boundary-details">
                <summary>Détails de l'erreur (développement uniquement)</summary>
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
              <button 
                onClick={() => {
                  // Essayer de réinitialiser l'état d'abord
                  this.handleReset()
                  // Ne pas recharger automatiquement - laisser l'utilisateur décider
                }}
                className="error-boundary-button error-boundary-button-secondary"
              >
                Réinitialiser
              </button>
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default ErrorBoundary

