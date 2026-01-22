import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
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
  const [isHidden, setIsHidden] = useState(false)

  if (!stats.city || stats.today_walks === 0 || isHidden) {
    return null
  }

  return (
    <div className="social-stats">
      <button
        onClick={() => setIsHidden(true)}
        className="social-stats-close-btn"
        aria-label="Masquer"
        style={{
          position: 'absolute',
          top: '0.25rem',
          right: '0.25rem',
          background: 'transparent',
          border: 'none',
          color: '#6B7280',
          fontSize: '1.25rem',
          lineHeight: 1,
          cursor: 'pointer',
          padding: '0',
          width: '20px',
          height: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          borderRadius: '50%',
          transition: 'all 0.2s',
          zIndex: 1
        }}
        onMouseEnter={(e) => {
          e.currentTarget.style.backgroundColor = 'rgba(0, 0, 0, 0.05)'
          e.currentTarget.style.color = '#1F2937'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
          e.currentTarget.style.color = '#6B7280'
        }}
      >
        ×
      </button>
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

