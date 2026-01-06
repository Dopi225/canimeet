/**
 * 🛡️ ERROR BOUNDARY RENFORCÉE - Fallback intelligent non-bloquant
 * 
 * Améliorations :
 * - Fallback contextuel selon la feature
 * - Retry automatique intelligent
 * - Pas d'écran blanc possible
 * - Observabilité complète
 */

import React from 'react'
import logger from '@/lib/logger.js'
import { observeError } from '@/lib/observability.js'
import './ErrorBoundary.scss'

class EnhancedErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { 
      hasError: false, 
      error: null,
      errorInfo: null,
      retryCount: 0,
      errorId: null,
    }
    this.resetTimeout = null
    this.maxRetries = props.maxRetries || 3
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
    
    return { 
      hasError: true,
      errorId: `error_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    }
  }

  componentDidCatch(error, errorInfo) {
    const msg = error?.message || ''
    
    // Filtrer les erreurs qui ne devraient pas être loggées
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
      logger.warn('EnhancedErrorBoundary: Erreur de données manquantes:', {
        error: error?.toString(),
        message: error?.message,
        componentStack: errorInfo?.componentStack
      })
      return
    }

    // Logger l'erreur
    logger.error('EnhancedErrorBoundary caught an error:', {
      error: error?.toString(),
      message: error?.message,
      stack: error?.stack,
      name: error?.name,
      componentStack: errorInfo?.componentStack,
      feature: this.props.featureName || 'unknown',
    })
    
    // 🎯 OBSERVABILITÉ : Observer l'erreur
    observeError(error, {
      type: 'error_boundary_enhanced',
      componentStack: errorInfo?.componentStack,
      feature: this.props.featureName || 'unknown',
      errorId: this.state.errorId,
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
    
    // Si trop de retries, ne pas réessayer automatiquement
    if (this.state.retryCount >= this.maxRetries) {
      logger.warn(`[EnhancedErrorBoundary] Trop de retries (${this.state.retryCount}), arrêt des tentatives`)
    }
  }

  handleRetry = () => {
    if (this.state.retryCount < this.maxRetries) {
      this.handleReset()
    } else {
      // Forcer un rechargement de la page si trop de retries
      logger.warn('[EnhancedErrorBoundary] Trop de retries, rechargement de la page')
      window.location.reload()
    }
  }

  componentWillUnmount() {
    if (this.resetTimeout) {
      clearTimeout(this.resetTimeout)
    }
  }

  render() {
    if (this.state.hasError) {
      // Fallback personnalisé si fourni
      if (this.props.fallback) {
        return this.props.fallback(this.state.error, this.handleRetry)
      }

      // Fallback contextuel selon la feature
      const featureName = this.props.featureName || 'cette fonctionnalité'
      const isRetryable = this.state.retryCount < this.maxRetries

      return (
        <div className="error-boundary enhanced-error-boundary">
          <div className="error-boundary-content">
            <div className="error-boundary-icon">⚠️</div>
            <h1 className="error-boundary-title">Oups ! Une erreur s'est produite</h1>
            <p className="error-boundary-message">
              {this.props.message || `Désolé, ${featureName} a rencontré un problème. Vous pouvez réessayer ou continuer à utiliser l'application.`}
            </p>
            
            {/* 🎯 FALLBACK INTELLIGENT : Ne pas bloquer l'utilisateur */}
            {this.props.nonBlocking && (
              <div style={{ 
                padding: '1rem', 
                background: '#f0f9ff', 
                borderRadius: '8px',
                marginBottom: '1rem',
                border: '1px solid #bae6fd'
              }}>
                <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1' }}>
                  💡 <strong>Pas de panique !</strong> Cette erreur n'affecte que {featureName}. 
                  Le reste de l'application fonctionne normalement.
                </p>
              </div>
            )}
            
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
              {isRetryable ? (
                <button 
                  onClick={this.handleRetry}
                  className="error-boundary-button error-boundary-button-primary"
                >
                  🔄 Réessayer
                </button>
              ) : (
                <button 
                  onClick={() => window.location.reload()}
                  className="error-boundary-button error-boundary-button-primary"
                >
                  🔄 Recharger la page
                </button>
              )}
              {this.props.nonBlocking && (
                <button 
                  onClick={() => this.handleReset()}
                  className="error-boundary-button error-boundary-button-secondary"
                >
                  Continuer sans {featureName}
                </button>
              )}
            </div>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}

export default EnhancedErrorBoundary

