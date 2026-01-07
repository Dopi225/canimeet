import { useQuery } from '@tanstack/react-query'
import { walkSocialApi } from '@/services/api'
import './SocialStats.scss'

/**
 * Composant d'affichage des statistiques sociales discrètes
 * Affiche le nombre de balades dans la ville aujourd'hui
 */
export default function SocialStats() {
  const { data: statsData } = useQuery({
    queryKey: ['walk-social-stats'],
    queryFn: async () => {
      return await walkSocialApi.getSocialStats()
    },
    staleTime: 60000, // 1 minute
    refetchInterval: 120000, // 2 minutes
  })

  const stats = statsData?.data || { today_walks: 0, this_week_walks: 0, active_now: 0, city: null }

  if (!stats.city || stats.today_walks === 0) {
    return null
  }

  return (
    <div className="social-stats">
      <div className="stats-icon">📊</div>
      <div className="stats-content">
        <div className="stats-number">{stats.today_walks}</div>
        <div className="stats-label">balades aujourd'hui</div>
        {stats.active_now > 0 && (
          <div className="stats-active">{stats.active_now} en cours</div>
        )}
      </div>
    </div>
  )
}

