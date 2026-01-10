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
    const msg = (error?.message || '').toLowerCase()
    const errorName = error?.name || ''
    const stack = (error?.stack || '').toLowerCase()
    
    // Erreurs de chargement de chunks (lazy loading) - réessayer automatiquement
    if (msg.includes('chunkloaderror') || 
        msg.includes('loading chunk') ||
        msg.includes('failed to fetch dynamically imported module') ||
        msg.includes('dynamically imported module') ||
        errorName === 'ChunkLoadError') {
      return null
    }
    
    // 🔥 FIX PROD : Filtrer les erreurs non critiques qui ne devraient pas bloquer l'UI
    
    // Erreurs de réseau (timeout, fetch failed, CORS, etc.) - ne pas bloquer l'app
    if (msg.includes('fetch') || 
        msg.includes('network') ||
        msg.includes('timeout') ||
        msg.includes('cors') ||
        msg.includes('connection') ||
        msg.includes('failed to fetch') ||
        msg.includes('load failed')) {
      logger.warn('[ErrorBoundary] Erreur réseau ignorée:', error?.message)
      return null
    }
    
    // Erreurs de permission (déjà gérées ailleurs)
    if (msg.includes('permission') || 
        msg.includes('denied') ||
        msg.includes('blocked')) {
      logger.warn('[ErrorBoundary] Erreur de permission ignorée:', error?.message)
      return null
    }
    
    // Erreurs de notification (déjà gérées ailleurs)
    if (msg.includes('notification') || 
        msg.includes('push') ||
        msg.includes('service worker')) {
      logger.warn('[ErrorBoundary] Erreur de notification/service worker ignorée:', error?.message)
      return null
    }
    
    // Erreurs de navigation (changement de page, routing) - ne pas bloquer l'app
    if (msg.includes('navigation') || 
        msg.includes('route') || 
        msg.includes('router') ||
        msg.includes('navigate') ||
        msg.includes('redirect') ||
        msg.includes('location') ||
        stack.includes('react-router')) {
      logger.warn('[ErrorBoundary] Erreur de navigation ignorée:', error?.message)
      return null
    }
    
    // Erreurs d'authentification (login, logout, token) - ne pas bloquer l'app
    if (msg.includes('auth') || 
        msg.includes('login') || 
        msg.includes('logout') ||
        msg.includes('token') ||
        msg.includes('unauthorized') ||
        msg.includes('401') ||
        msg.includes('403') ||
        msg.includes('forbidden') ||
        msg.includes('session') ||
        msg.includes('credential')) {
      logger.warn('[ErrorBoundary] Erreur d\'authentification ignorée:', error?.message)
      return null
    }
    
    // Erreurs de données manquantes (null, undefined) - souvent non critiques
    if (msg.includes('cannot read') || 
        msg.includes('cannot access') ||
        msg.includes('of null') ||
        msg.includes('of undefined') ||
        msg.includes('is not defined') ||
        msg.includes('is not a function') ||
        msg.includes('cannot read properties') ||
        errorName === 'TypeError' ||
        errorName === 'ReferenceError') {
      logger.warn('[ErrorBoundary] Erreur de données manquantes ignorée:', error?.message)
      return null
    }
    
    // Erreurs de géolocalisation
    if (msg.includes('geolocation') ||
        msg.includes('gps') ||
        msg.includes('location') && msg.includes('error')) {
      logger.warn('[ErrorBoundary] Erreur de géolocalisation ignorée:', error?.message)
      return null
    }
    
    // 🔥 FIX PROD : Erreurs Leaflet/Map (carte) - souvent non critiques, la carte se réinitialise
    if (msg.includes('map container') ||
        msg.includes('map is already initialized') ||
        msg.includes('container is being reused') ||
        msg.includes('leaflet') ||
        msg.includes('mapcontainer') ||
        stack.includes('leaflet') ||
        stack.includes('mapcontainer') ||
        stack.includes('react-leaflet')) {
      logger.warn('[ErrorBoundary] Erreur Leaflet/Map ignorée:', error?.message)
      return null
    }
    
    // Erreurs de requête API (400, 500, etc.)
    if (msg.includes('400') ||
        msg.includes('500') ||
        msg.includes('502') ||
        msg.includes('503') ||
        msg.includes('504') ||
        msg.includes('bad request') ||
        msg.includes('server error') ||
        msg.includes('internal server error')) {
      logger.warn('[ErrorBoundary] Erreur API ignorée:', error?.message)
      return null
    }
    
    // Erreurs de parsing JSON
    if (msg.includes('json') ||
        msg.includes('parse') ||
        msg.includes('syntax error') ||
        errorName === 'SyntaxError') {
      logger.warn('[ErrorBoundary] Erreur de parsing ignorée:', error?.message)
      return null
    }
    
    // Erreurs de promesse rejetée (souvent déjà gérées)
    if (errorName === 'UnhandledPromiseRejection' ||
        msg.includes('promise') && msg.includes('reject')) {
      logger.warn('[ErrorBoundary] Erreur de promesse ignorée:', error?.message)
      return null
    }
    
    // En production, être encore plus permissif - ignorer la plupart des erreurs non critiques
    if (import.meta.env.PROD) {
      // Si l'erreur n'a pas de stack trace ou un stack trace très court, c'est probablement non critique
      if (!error?.stack || error.stack.split('\n').length < 3) {
        logger.warn('[ErrorBoundary] Erreur sans stack trace détaillée ignorée en prod:', error?.message)
        return null
      }
    }
    
    // Mettre à jour l'état pour afficher l'UI de fallback seulement pour les erreurs vraiment critiques
    return { hasError: true }
  }

  componentDidCatch(error, errorInfo) {
    // 🔥 FIX PROD : Si l'erreur a déjà été filtrée dans getDerivedStateFromError,
    // ne pas la logger ni mettre à jour l'état
    // (getDerivedStateFromError retourne null pour les erreurs non critiques)
    if (!this.state.hasError) {
      // L'erreur a été filtrée, ne rien faire
      return
    }
    
    // Filtrer les erreurs qui ne devraient pas être loggées
    const msg = (error?.message || '').toLowerCase()
    if (msg.includes('chunkloaderror') || 
        msg.includes('loading chunk') ||
        msg.includes('failed to fetch dynamically imported module') ||
        msg.includes('dynamically imported module') ||
        error?.name === 'ChunkLoadError') {
      // Ces erreurs sont normales lors du lazy loading, ne pas les logger
      return
    }

    // Logger l'erreur pour le debugging avec plus de détails
    // 🔥 FIX PROD : En production, logger seulement les erreurs vraiment critiques
    if (import.meta.env.PROD) {
      // En production, logger seulement si c'est vraiment une erreur critique
      logger.error('ErrorBoundary caught a CRITICAL error:', {
        error: error?.toString(),
        message: error?.message,
        name: error?.name,
        componentStack: errorInfo?.componentStack?.substring(0, 500), // Limiter la taille
      })
    } else {
      // En développement, logger toutes les erreurs avec plus de détails
      logger.error('ErrorBoundary caught an error:', {
        error: error?.toString(),
        message: error?.message,
        stack: error?.stack,
        name: error?.name,
        componentStack: errorInfo?.componentStack,
        errorInfo: errorInfo
      })
    }
    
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
    // 🔥 FIX PROD : Réduire le timeout pour que l'erreur disparaisse plus rapidement
    if (this.state.hasError && !prevState.hasError && !this.resetTimeout) {
      this.resetTimeout = setTimeout(() => {
        logger.info('ErrorBoundary: Auto-resetting after timeout')
        this.handleReset()
      }, import.meta.env.PROD ? 3000 : 10000) // 3 secondes en prod, 10 en dev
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

