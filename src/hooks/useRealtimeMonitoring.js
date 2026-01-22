import { useEffect, useState, useRef } from 'react'
import { observeEvent, observeLatency, observeAnomaly } from '@/lib/observability'
import logger from '@/lib/logger'
import { useAuthStore } from '@/store/authStore'

/**
 * 🎯 HOOK MONITORING TEMPS RÉEL
 * 
 * Connecte à un endpoint SSE/WebSocket pour recevoir :
 * - Erreurs critiques en temps réel
 * - Alertes automatiques
 * - Métriques de performance
 * - Anomalies détectées
 */
export function useRealtimeMonitoring(options = {}) { 
  const {
    enabled = true,
    onError,
    onAnomaly,
    onAlert,
  } = options

  const { user, isAuthenticated } = useAuthStore()
  const [isConnected, setIsConnected] = useState(false)
  const [lastEvent, setLastEvent] = useState(null)
  const eventSourceRef = useRef(null)
  const reconnectTimeoutRef = useRef(null)
  const unauthorizedRef = useRef(false) // 🔥 FIX : Flag pour arrêter la reconnexion si 401
  // 🔥 FIX CRITIQUE : Stocker les références des event listeners pour cleanup
  const errorHandlerRef = useRef(null)
  const anomalyHandlerRef = useRef(null)
  const alertHandlerRef = useRef(null)
  const latencyHandlerRef = useRef(null)
  const statsHandlerRef = useRef(null)

  useEffect(() => {
    // 🔥 FIX CRITIQUE : Vérifier que l'utilisateur est authentifié et admin avant de se connecter
    if (!enabled || !isAuthenticated || !user || user.role !== 'admin') {
      // Nettoyer la connexion si elle existe
      if (eventSourceRef.current) {
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
      // Utiliser setTimeout pour éviter l'avertissement de linting
      setTimeout(() => setIsConnected(false), 0)
      unauthorizedRef.current = false
      return
    }

    // Réinitialiser le flag d'autorisation si on se reconnecte
    unauthorizedRef.current = false

    // Tentative de connexion SSE
    const connectSSE = () => {
      // 🔥 FIX CRITIQUE : Vérifier à nouveau avant de se connecter
      if (!isAuthenticated || !user || user.role !== 'admin') {
        logger.warn('[RealtimeMonitoring] Utilisateur non admin, connexion annulée')
        return
      }

      // 🔥 FIX CRITIQUE : Ne pas se reconnecter si on a reçu une erreur 401
      if (unauthorizedRef.current) {
        logger.warn('[RealtimeMonitoring] Connexion refusée (401), arrêt des tentatives')
        return
      }

      try {
        // EventSource ne supporte pas les headers personnalisés, mais les cookies sont envoyés automatiquement
        const eventSource = new EventSource('/api/admin/realtime/events')
        eventSourceRef.current = eventSource

        eventSource.onopen = () => {
          setIsConnected(true)
          unauthorizedRef.current = false // Réinitialiser le flag si connexion réussie
          observeEvent('realtime_monitoring', 'connected', {
            timestamp: Date.now(),
          })
        }

        // 🔥 FIX CRITIQUE : Écouter les messages d'erreur du serveur (401/403)
        eventSource.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data)
            // Si le serveur envoie un message d'erreur (401/403), arrêter la reconnexion
            if (data.error) {
              if (data.error.includes('Unauthorized') || data.error.includes('Forbidden') || data.error.includes('Admin')) {
                logger.warn('[RealtimeMonitoring] Accès refusé (401/403), arrêt des tentatives:', data.error)
                unauthorizedRef.current = true
                setIsConnected(false)
                if (eventSourceRef.current) {
                  eventSourceRef.current.close()
                }
                return
              }
            }
          } catch {
            // Ignorer les erreurs de parsing pour les messages normaux
          }
        }

        eventSource.onerror = (error) => {
          setIsConnected(false)
          
          // 🔥 FIX CRITIQUE : Vérifier le statut HTTP de l'erreur
          // EventSource ne donne pas directement le statut, mais on peut le détecter
          // Si la connexion échoue immédiatement, c'est probablement une erreur 401/403
          const eventSource = eventSourceRef.current
          if (eventSource && eventSource.readyState === EventSource.CLOSED) {
            // La connexion a été fermée, probablement à cause d'une erreur 401
            logger.warn('[RealtimeMonitoring] Connexion fermée, probablement non autorisée (401)')
            unauthorizedRef.current = true
            observeEvent('realtime_monitoring', 'unauthorized', {
              timestamp: Date.now(),
            })
            return // Ne pas essayer de se reconnecter
          }
          
          observeEvent('realtime_monitoring', 'error', {
            error: error.message || 'SSE connection error',
          })
          
          // 🔥 FIX CRITIQUE : Ne pas se reconnecter si on a reçu une erreur 401
          if (unauthorizedRef.current) {
            return
          }
          
          // 🔥 FIX CRITIQUE : Nettoyer le timeout précédent si existe
          if (reconnectTimeoutRef.current) {
            clearTimeout(reconnectTimeoutRef.current)
          }
          
          // Reconnexion automatique après 5 secondes seulement si autorisé
          reconnectTimeoutRef.current = setTimeout(() => {
            if (unauthorizedRef.current) {
              return // Ne pas se reconnecter si non autorisé
            }
            if (eventSourceRef.current) {
              eventSourceRef.current.close()
            }
            reconnectTimeoutRef.current = null
            connectSSE()
          }, 5000)
        }

        // 🔥 FIX CRITIQUE : Stocker les handlers pour pouvoir les retirer
        // Note: 'error' est un type d'événement SSE personnalisé, pas l'événement onerror
        errorHandlerRef.current = (event) => {
          try {
            const data = JSON.parse(event.data)
            // Vérifier si c'est une erreur d'autorisation
            if (data.error && (data.error.includes('Unauthorized') || data.error.includes('Forbidden') || data.error.includes('Admin'))) {
              logger.warn('[RealtimeMonitoring] Erreur d\'autorisation détectée dans event, arrêt des tentatives')
              unauthorizedRef.current = true
              setIsConnected(false)
              if (eventSourceRef.current) {
                eventSourceRef.current.close()
              }
              return
            }
            observeEvent('realtime_monitoring', 'error_received', data)
            
            if (onError) {
              onError(data)
            }
          } catch (parseError) {
            logger.warn('[RealtimeMonitoring] Erreur parsing error event:', parseError)
          }
        }
        eventSource.addEventListener('error', errorHandlerRef.current)

        anomalyHandlerRef.current = (event) => {
          try {
            const data = JSON.parse(event.data)
            observeAnomaly(data.type, data.details)
            
            if (onAnomaly) {
              onAnomaly(data)
            }
          } catch (parseError) {
            logger.warn('[RealtimeMonitoring] Erreur parsing anomaly event:', parseError)
          }
        }
        eventSource.addEventListener('anomaly', anomalyHandlerRef.current)

        alertHandlerRef.current = (event) => {
          try {
            const data = JSON.parse(event.data)
            observeEvent('realtime_monitoring', 'alert_received', data)
            
            if (onAlert) {
              onAlert(data)
            }
          } catch (parseError) {
            logger.warn('[RealtimeMonitoring] Erreur parsing alert event:', parseError)
          }
        }
        eventSource.addEventListener('alert', alertHandlerRef.current)

        latencyHandlerRef.current = (event) => {
          try {
            const data = JSON.parse(event.data)
            observeLatency(data.endpoint, data.latency, data)
          } catch (parseError) {
            logger.warn('[RealtimeMonitoring] Erreur parsing latency event:', parseError)
          }
        }
        eventSource.addEventListener('latency', latencyHandlerRef.current)

        statsHandlerRef.current = (event) => {
          try {
            const data = JSON.parse(event.data)
            setLastEvent({ type: 'stats', data, timestamp: Date.now() })
          } catch (parseError) {
            logger.warn('[RealtimeMonitoring] Erreur parsing stats event:', parseError)
          }
        }
        eventSource.addEventListener('stats', statsHandlerRef.current)
      } catch (error) {
        logger.error('[RealtimeMonitoring] Erreur connexion SSE:', error)
        setIsConnected(false)
      } 
    }

    connectSSE()

    return () => {
      // 🔥 FIX CRITIQUE : Nettoyer le timeout de reconnexion
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current)
        reconnectTimeoutRef.current = null
      }
      
      // 🔥 FIX CRITIQUE : Retirer tous les event listeners avant de fermer
      if (eventSourceRef.current) {
        if (errorHandlerRef.current) {
          eventSourceRef.current.removeEventListener('error', errorHandlerRef.current)
          errorHandlerRef.current = null
        }
        if (anomalyHandlerRef.current) {
          eventSourceRef.current.removeEventListener('anomaly', anomalyHandlerRef.current)
          anomalyHandlerRef.current = null
        }
        if (alertHandlerRef.current) {
          eventSourceRef.current.removeEventListener('alert', alertHandlerRef.current)
          alertHandlerRef.current = null
        }
        if (latencyHandlerRef.current) {
          eventSourceRef.current.removeEventListener('latency', latencyHandlerRef.current)
          latencyHandlerRef.current = null
        }
        if (statsHandlerRef.current) {
          eventSourceRef.current.removeEventListener('stats', statsHandlerRef.current)
          statsHandlerRef.current = null
        }
        
        eventSourceRef.current.close()
        eventSourceRef.current = null
      }
      setIsConnected(false)
      unauthorizedRef.current = false
    }
  }, [enabled, isAuthenticated, user, onError, onAnomaly, onAlert])

  return {
    isConnected,
    lastEvent,
  }
}

