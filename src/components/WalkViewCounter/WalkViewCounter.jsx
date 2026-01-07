import { useEffect, useRef } from 'react'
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

  return (
    <div className="walk-view-counter">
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

