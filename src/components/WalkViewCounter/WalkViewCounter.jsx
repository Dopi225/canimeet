import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkSocialApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import './WalkViewCounter.scss'

/**
 * Compteur de vues en temps réel
 * Affiche le nombre de personnes qui ont vu votre profil en balade
 */
export default function WalkViewCounter() {
  const { activePetId } = useActivePetStore()
  const lastCountRef = useRef(0)

  const { data: viewCountData } = useQuery({
    queryKey: ['walk-view-count', activePetId],
    queryFn: async () => {
      if (!activePetId) return { data: { today: 0, this_week: 0, total: 0 } }
      return await walkSocialApi.getViewCount(activePetId) 
    },
    enabled: !!activePetId,
    staleTime: 5000, // 5 secondes
    refetchInterval: 10000, // Refetch toutes les 10 secondes
  })

  const viewCount = viewCountData?.data || { today: 0, this_week: 0, total: 0 }

  // État dérivé : visible si le compteur > 0
  const isVisible = viewCount.today > 0

  // Animation et haptic feedback quand le compteur augmente
  useEffect(() => {
    if (viewCount.today > lastCountRef.current) {
      // Haptic feedback si disponible
      if ('vibrate' in navigator) {
        navigator.vibrate(30)
      }
    }
    lastCountRef.current = viewCount.today
  }, [viewCount.today])

  if (!isVisible || !activePetId) {
    return null
  }

  const [isHidden, setIsHidden] = useState(false)

  if (isHidden) {
    return null
  }

  return (
    <div className="walk-view-counter">
      <button
        onClick={() => setIsHidden(true)}
        className="walk-counter-close-btn"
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
      <div className="view-counter-icon">👁️</div>
      <div className="view-counter-content">
        <div className="view-counter-number">{viewCount.today}</div>
        <div className="view-counter-label">
          {viewCount.today === 1 ? 'personne vous a vu' : 'personnes vous ont vu'}
        </div>
      </div>
    </div>
  )
}

