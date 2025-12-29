import { useState, useEffect, useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { walkStatusApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './WalkImminentWidget.scss'

/**
 * Widget "Balade Imminente" - Centre de commande principal
 * Affiche le statut actuel et la prochaine balade planifiée avec actions rapides
 * 
 * Justification produit : L'utilisateur doit voir en <1s s'il a une balade prévue ou en cours
 */
export default function WalkImminentWidget() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [timeUntilWalk, setTimeUntilWalk] = useState(null)

  // Query pour le statut de balade actuel
  const { data: walkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!user && !!activePetId,
    staleTime: 0,
    refetchInterval: 10000, // Refetch toutes les 10 secondes
    refetchOnWindowFocus: true,
  })

  const currentStatus = walkStatusData?.data || null

  // Calculer le temps restant jusqu'à la balade planifiée
  useEffect(() => {
    if (!currentStatus || currentStatus.status !== 'planned' || !currentStatus.planned_walk_time) {
      setTimeUntilWalk(null)
      return
    }

    const updateTimeUntilWalk = () => {
      const now = new Date()
      const plannedTime = new Date(currentStatus.planned_walk_time)
      const diff = plannedTime - now

      if (diff <= 0) {
        setTimeUntilWalk(null)
        return
      }

      const minutes = Math.floor(diff / 60000)
      const hours = Math.floor(minutes / 60)
      const days = Math.floor(hours / 24)

      if (days > 0) {
        setTimeUntilWalk({ days, hours: hours % 24, minutes: minutes % 60 })
      } else if (hours > 0) {
        setTimeUntilWalk({ hours, minutes: minutes % 60 })
      } else {
        setTimeUntilWalk({ minutes })
      }
    }

    updateTimeUntilWalk()
    const interval = setInterval(updateTimeUntilWalk, 60000) // Mise à jour chaque minute

    return () => clearInterval(interval)
  }, [currentStatus])

  // Déterminer si la balade est imminente (<30 min)
  const isImminent = useMemo(() => {
    if (!currentStatus || currentStatus.status !== 'planned' || !currentStatus.planned_walk_time) {
      return false
    }
    const now = new Date()
    const plannedTime = new Date(currentStatus.planned_walk_time)
    const diff = plannedTime - now
    return diff > 0 && diff <= 30 * 60000 // 30 minutes
  }, [currentStatus])

  // Format de l'heure de la balade planifiée
  const plannedTimeFormatted = useMemo(() => {
    if (!currentStatus || !currentStatus.planned_walk_time) return null
    const date = new Date(currentStatus.planned_walk_time)
    return {
      date: date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }),
      time: date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
      full: date.toLocaleString('fr-FR', { 
        day: 'numeric', 
        month: 'short', 
        hour: '2-digit', 
        minute: '2-digit' 
      })
    }
  }, [currentStatus])

  // Format de la durée de la balade en cours
  const walkDuration = useMemo(() => {
    if (!currentStatus || currentStatus.status !== 'walking_now' || !currentStatus.start_time) {
      return null
    }
    const start = new Date(currentStatus.start_time)
    const now = new Date()
    const diffMinutes = Math.floor((now - start) / 60000)
    
    if (diffMinutes < 60) {
      return `${diffMinutes} min`
    }
    const hours = Math.floor(diffMinutes / 60)
    const minutes = diffMinutes % 60
    return `${hours}h${minutes > 0 ? minutes : ''}`
  }, [currentStatus])

  // Ne pas afficher si pas d'utilisateur ou pas de statut
  if (!user || !currentStatus || currentStatus.status === 'offline') {
    return null
  }

  return (
    <div className={`walk-imminent-widget ${isImminent ? 'imminent' : ''} ${currentStatus.status === 'walking_now' ? 'walking' : ''}`}>
      {/* Statut : En balade maintenant */}
      {currentStatus.status === 'walking_now' && (
        <div className="widget-content walking-status">
          <div className="status-header">
            <div className="status-icon">🚶</div>
            <div className="status-info">
              <h3>En balade maintenant</h3>
              {walkDuration && (
                <p className="walk-duration">Depuis {walkDuration}</p>
              )}
            </div>
          </div>
          <div className="widget-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/live-map')}
            >
              Voir la carte
            </button>
          </div>
        </div>
      )}

      {/* Statut : Balade planifiée */}
      {currentStatus.status === 'planned' && (
        <div className="widget-content planned-status">
          <div className="status-header">
            <div className="status-icon">📅</div>
            <div className="status-info">
              <h3>Balade planifiée</h3>
              {plannedTimeFormatted && (
                <p className="planned-time">
                  {plannedTimeFormatted.full}
                  {timeUntilWalk && (
                    <span className="time-until">
                      {timeUntilWalk.days !== undefined && `${timeUntilWalk.days}j `}
                      {timeUntilWalk.hours !== undefined && timeUntilWalk.hours > 0 && `${timeUntilWalk.hours}h `}
                      {timeUntilWalk.minutes !== undefined && `${timeUntilWalk.minutes}min`}
                    </span>
                  )}
                </p>
              )}
              {currentStatus.planned_location_name && (
                <p className="planned-location">📍 {currentStatus.planned_location_name}</p>
              )}
            </div>
          </div>
          {isImminent && (
            <div className="imminent-alert">
              ⏰ Votre balade commence bientôt !
            </div>
          )}
          <div className="widget-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/live-map')}
            >
              Voir la carte
            </button>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                // TODO: Ouvrir modal d'annulation
                toast.info('Fonctionnalité d\'annulation à venir')
              }}
            >
              Modifier
            </button>
          </div>
        </div>
      )}

      {/* Statut : Disponible aujourd'hui */}
      {currentStatus.status === 'available_today' && (
        <div className="widget-content available-status">
          <div className="status-header">
            <div className="status-icon">✅</div>
            <div className="status-info">
              <h3>Disponible aujourd'hui</h3>
              <p>Vous êtes visible sur la carte pour les autres utilisateurs</p>
            </div>
          </div>
          <div className="widget-actions">
            <button
              className="btn btn-primary btn-sm"
              onClick={() => navigate('/live-map')}
            >
              Voir la carte
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

