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
      errorInfo: null,
      errorCount: 0
    }
    this.resetTimeout = null
  }

  static getDerivedStateFromError(error) {
    // Filtrer les erreurs qui ne devraient pas déclencher l'ErrorBoundary
    // Erreurs de chargement de chunks (lazy loading) - réessayer automatiquement
    const msg = error?.message || ''
    if (msg.includes('ChunkLoadError') || 
        msg.includes('Loading chunk') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('dynamically imported module') || // couverture plus large (mobile / navigateurs différents)
        error?.name === 'ChunkLoadError') {
      // Ne pas déclencher l'ErrorBoundary pour ces erreurs
      // Elles seront gérées par le Suspense boundary
      return null
    }
    
    // Mettre à jour l'état pour afficher l'UI de fallback
    return { hasError: true }
  }

  componentDidCatch(error, errorInfo) {
    // Filtrer les erreurs qui ne devraient pas être loggées
    const msg = error?.message || ''
    if (msg.includes('ChunkLoadError') || 
        msg.includes('Loading chunk') ||
        msg.includes('Failed to fetch dynamically imported module') ||
        msg.includes('dynamically imported module') ||
        error?.name === 'ChunkLoadError') {
      // Ces erreurs sont normales lors du lazy loading, ne pas les logger
      return
    }

    // Logger l'erreur pour le debugging avec plus de détails
    logger.error('ErrorBoundary caught an error:', {
      error: error?.toString(),
      message: error?.message,
      stack: error?.stack,
      name: error?.name,
      componentStack: errorInfo?.componentStack,
      errorInfo: errorInfo
    })
    
    // Aussi logger dans console.error pour le debugging dans la console du navigateur
    console.error('ErrorBoundary caught an error:', error, errorInfo)
    
    // En production, on pourrait envoyer à un service de monitoring
    if (import.meta.env.PROD) {
      // Optionnel : envoyer à Sentry ou similaire
      // if (window.Sentry) {
      //   window.Sentry.captureException(error, { contexts: { react: errorInfo } })
      // }
    }
    
    const errorCount = this.state.errorCount + 1
    
    this.setState({
      error,
      errorInfo,
      errorCount
    })
    // Le timer sera créé dans componentDidUpdate après la mise à jour de l'état
  }

  componentDidUpdate(prevProps, prevState) {
    // Si l'erreur vient d'être détectée et qu'on n'a pas encore de timer, en créer un
    if (this.state.hasError && !prevState.hasError && !this.resetTimeout) {
      this.resetTimeout = setTimeout(() => {
        logger.info('ErrorBoundary: Auto-resetting after timeout')
        this.handleReset()
      }, 10000) // 10 secondes
    }
  }

  componentWillUnmount() {
    // Nettoyer le timeout
    if (this.resetTimeout) {
      clearTimeout(this.resetTimeout)
      this.resetTimeout = null
    }
  }

  handleReset = () => {
    if (this.resetTimeout) {
      clearTimeout(this.resetTimeout)
      this.resetTimeout = null
    }
    
    this.setState({ 
      hasError: false, 
      error: null,
      errorInfo: null,
      errorCount: 0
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

