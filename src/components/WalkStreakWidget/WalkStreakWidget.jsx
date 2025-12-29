import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkHistoryApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import './WalkStreakWidget.scss'

/**
 * Widget de streak (jours consécutifs de balade)
 * 
 * Justification produit : Créer une habitude quotidienne avec récompense visuelle
 * Affiche le nombre de jours consécutifs avec célébrations aux milestones
 */
export default function WalkStreakWidget() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()

  // Query pour les statistiques incluant le streak
  const { data: statsData } = useQuery({
    queryKey: ['walk-history', 'stats', activePetId],
    queryFn: async () => {
      if (!activePetId) return null 
      try {
        const history = await walkHistoryApi.getHistory({ pet_id: activePetId, limit: 1 })
        return history?.meta?.stats || null
      } catch {
        return null
      }
    },
    enabled: !!user && !!activePetId,
    staleTime: 0,
    refetchInterval: 60000, // Refetch toutes les minutes pour streak à jour
  })

  const streakDays = useMemo(() => {
    return statsData?.streak_days || 0
  }, [statsData])

  // Déterminer le milestone atteint
  const milestone = useMemo(() => {
    if (streakDays >= 30) return { level: 'legend', emoji: '🏆', message: 'Légende !' }
    if (streakDays >= 14) return { level: 'expert', emoji: '⭐', message: 'Expert !' }
    if (streakDays >= 7) return { level: 'champion', emoji: '🔥', message: 'Champion !' }
    if (streakDays >= 3) return { level: 'dedicated', emoji: '💪', message: 'Dédié !' }
    return { level: 'starter', emoji: '🌱', message: 'En route !' }
  }, [streakDays])

  // Prochain milestone
  const nextMilestone = useMemo(() => {
    if (streakDays < 3) return { days: 3, label: '3 jours' }
    if (streakDays < 7) return { days: 7, label: '1 semaine' }
    if (streakDays < 14) return { days: 14, label: '2 semaines' }
    if (streakDays < 30) return { days: 30, label: '1 mois' }
    return null
  }, [streakDays])

  // Progression vers le prochain milestone
  const progressToNext = useMemo(() => {
    if (!nextMilestone) return 100
    return Math.min(100, (streakDays / nextMilestone.days) * 100)
  }, [streakDays, nextMilestone])

  // Ne pas afficher si pas d'utilisateur ou pas de streak
  if (!user || !activePetId || streakDays === 0) {
    return null
  }

  return (
    <div className={`walk-streak-widget ${milestone.level}`}>
      <div className="streak-header">
        <div className="streak-icon">{milestone.emoji}</div>
        <div className="streak-info">
          <h3>Série de balades</h3>
          <p className="streak-message">{milestone.message}</p>
        </div>
      </div>

      <div className="streak-display">
        <div className="streak-value">
          <span className="streak-number">{streakDays}</span>
          <span className="streak-label">jour{streakDays > 1 ? 's' : ''} consécutif{streakDays > 1 ? 's' : ''}</span>
        </div>
        
        {nextMilestone && (
          <div className="streak-progress">
            <div className="progress-bar">
              <div 
                className="progress-fill" 
                style={{ width: `${progressToNext}%` }}
              />
            </div>
            <div className="progress-label">
              {nextMilestone.days - streakDays} jour{nextMilestone.days - streakDays > 1 ? 's' : ''} avant {nextMilestone.label}
            </div>
          </div>
        )}

        {!nextMilestone && (
          <div className="streak-complete">
            🎉 Vous avez atteint tous les milestones !
          </div>
        )}
      </div>

      {/* Badge de milestone si atteint aujourd'hui */}
      {[3, 7, 14, 30].includes(streakDays) && (
        <div className="milestone-badge">
          <div className="badge-icon">🎉</div>
          <div className="badge-text">
            Milestone atteint : {streakDays} jour{streakDays > 1 ? 's' : ''} !
          </div>
        </div>
      )}
    </div>
  )
}

