import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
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
  const [isHidden, setIsHidden] = useState(false)

  if (streak.current_streak === 0 || isHidden) {
    return null
  }

  return (
    <div className="walk-streak">
      <button
        onClick={() => setIsHidden(true)}
        className="walk-streak-close-btn"
        aria-label="Masquer"
        style={{
          position: 'absolute',
          top: '0.25rem',
          right: '0.25rem',
          background: 'transparent',
          border: 'none',
          color: 'rgba(255, 255, 255, 0.8)',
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
          e.currentTarget.style.backgroundColor = 'rgba(255, 255, 255, 0.2)'
          e.currentTarget.style.color = 'white'
        }}
        onMouseLeave={(e) => {
          e.currentTarget.style.backgroundColor = 'transparent'
          e.currentTarget.style.color = 'rgba(255, 255, 255, 0.8)'
        }}
      >
        ×
      </button>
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

