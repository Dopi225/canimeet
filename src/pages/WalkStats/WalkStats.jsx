import React from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkHistoryApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import './WalkStats.scss'

/**
 * Page de statistiques hebdomadaires avec gamification
 * 
 * Justification produit : Donner un sentiment de progression et d'accomplissement
 * Affiche les stats de la semaine avec badges, tendances et comparaison
 */
export default function WalkStats() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const { showLoader, startLoading, stopLoading } = useSmartLoader()

  // 🔥 INSTANTANÉ : Synchronisation automatique
  useInstantSync()
  usePageSync(['walk-history'])

  // Query pour les statistiques hebdomadaires
  const { data: statsData, isLoading, error } = useQuery({
    queryKey: ['walk-history', 'weekly-stats', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkHistoryApi.getWeeklyStats({ pet_id: activePetId })
    },
    enabled: !!user && !!activePetId,
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000,
  })

  // Gérer le loader
  React.useEffect(() => {
    if (isLoading) {
      startLoading()
    } else {
      stopLoading()
    }
  }, [isLoading, startLoading, stopLoading])

  const stats = statsData?.data || null
  const currentWeek = stats?.current_week || null
  const lastWeek = stats?.last_week || null
  const trends = stats?.trends || null
  const badges = stats?.badges || []

  if (showLoader && isLoading) {
    return (
      <div className="walk-stats-page">
        <div className="container">
          <div className="loading-state">Chargement des statistiques...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="walk-stats-page">
        <div className="container">
          <div className="error-state">
            <div className="error-icon">Info</div>
            <h2>Erreur lors du chargement</h2>
            <p>Impossible de charger les statistiques. Reessaie plus tard.</p>
          </div>
        </div>
      </div>
    )
  }

  if (!stats || !currentWeek) {
    return (
      <div className="walk-stats-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">Stats</div>
            <h2>Aucune statistique disponible</h2>
            <p>Commence a faire des balades pour voir tes statistiques ici.</p>
          </div>
        </div>
      </div>
    )
  }

  // Formater les dates de la semaine
  const weekRange = currentWeek.start_date && currentWeek.end_date
    ? `${new Date(currentWeek.start_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} - ${new Date(currentWeek.end_date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}`
    : 'Cette semaine'

  return (
    <div className="walk-stats-page">
      <div className="container">
        {/* Header */}
        <div className="stats-header">
          <h1>Statistiques hebdomadaires</h1>
          <p className="week-range">{weekRange}</p>
        </div>

        {/* Métriques principales */}
        <div className="stats-metrics">
          <div className="metric-card primary">
            <div className="metric-icon">Balades</div>
            <div className="metric-value">{currentWeek.total_walks}</div>
            <div className="metric-label">Balades</div>
            {trends && trends.walks_trend !== 0 && (
              <div className={`metric-trend ${trends.direction}`}>
                {trends.direction === 'up' ? 'Hausse' : 'Baisse'} {Math.abs(trends.walks_trend)}%
                {trends.direction === 'up' ? ' vs semaine dernière' : ' vs semaine dernière'}
              </div>
            )}
          </div>

          <div className="metric-card">
            <div className="metric-icon">Matchs</div>
            <div className="metric-value">{currentWeek.total_meetings}</div>
            <div className="metric-label">Rencontres</div>
          </div>

          <div className="metric-card">
            <div className="metric-icon">Duree</div>
            <div className="metric-value">
              {currentWeek.avg_duration_minutes 
                ? `${Math.round(currentWeek.avg_duration_minutes)} min`
                : '—'}
            </div>
            <div className="metric-label">Durée moyenne</div>
          </div>

          {currentWeek.estimated_distance_km > 0 && (
            <div className="metric-card">
              <div className="metric-icon">Carte</div>
              <div className="metric-value">{currentWeek.estimated_distance_km} km</div>
              <div className="metric-label">Distance estimée</div>
            </div>
          )}
        </div>

        {/* Badges de réussite */}
        {badges.length > 0 && (
          <div className="badges-section">
            <h2>Badges obtenus cette semaine</h2>
            <div className="badges-grid">
              {badges.map((badge) => (
                <div key={badge.id} className="badge-card">
                  <div className="badge-emoji">{badge.emoji}</div>
                  <div className="badge-name">{badge.name}</div>
                  <div className="badge-description">{badge.description}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Activité quotidienne */}
        {currentWeek.daily_activity && currentWeek.daily_activity.length > 0 && (
          <div className="daily-activity-section">
            <h2>Activite quotidienne</h2>
            <div className="activity-chart">
              {currentWeek.daily_activity.map((day, index) => {
                const maxWalks = Math.max(...currentWeek.daily_activity.map(d => d.walks_count || 0), 1)
                const height = maxWalks > 0 ? ((day.walks_count || 0) / maxWalks) * 100 : 0
                const dayName = new Date(day.date).toLocaleDateString('fr-FR', { weekday: 'short' })
                
                return (
                  <div key={index} className="activity-day">
                    <div className="day-bar-container">
                      <div 
                        className="day-bar" 
                        style={{ height: `${height}%` }}
                        title={`${day.walks_count} balade${day.walks_count > 1 ? 's' : ''}`}
                      />
                    </div>
                    <div className="day-label">{dayName}</div>
                    <div className="day-value">{day.walks_count || 0}</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* Comparaison avec semaine précédente */}
        {lastWeek && (
          <div className="comparison-section">
            <h2>Comparaison</h2>
            <div className="comparison-grid">
              <div className="comparison-item">
                <div className="comparison-label">Semaine dernière</div>
                <div className="comparison-value">{lastWeek.total_walks} balades</div>
              </div>
              <div className="comparison-item">
                <div className="comparison-label">Cette semaine</div>
                <div className="comparison-value highlight">{currentWeek.total_walks} balades</div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

