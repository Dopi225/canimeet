import { useQuery } from '@tanstack/react-query'
import { walkSocialApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import './WalkStreak.scss'

/**
 * Composant d'affichage du streak de balades
 * Affiche le nombre de jours consécutifs de balades
 */
export default function WalkStreak() {
  const { activePetId } = useActivePetStore()

  const { data: streakData } = useQuery({
    queryKey: ['walk-streak', activePetId],
    queryFn: async () => {
      if (!activePetId) return { data: { current_streak: 0, longest_streak: 0, total_walks: 0 } }
      return await walkSocialApi.getStreak(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 60000, // 1 minute
    refetchInterval: false,
  })

  const streak = streakData?.data || { current_streak: 0, longest_streak: 0, total_walks: 0 }

  if (streak.current_streak === 0) {
    return null
  }

  return (
    <div className="walk-streak">
      <div className="streak-icon">🔥</div>
      <div className="streak-content">
        <div className="streak-number">{streak.current_streak}</div>
        <div className="streak-label">
          {streak.current_streak === 1 ? 'jour' : 'jours'} consécutifs
        </div>
      </div>
    </div>
  )
}

