import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { walkSocialApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import './SocialHistory.scss'

/**
 * Composant d'affichage de l'historique social
 * Affiche "Vous avez croisé X personnes cette semaine"
 */
export default function SocialHistory() {
  const { activePetId } = useActivePetStore()

  const { data: historyData } = useQuery({
    queryKey: ['walk-social-history', activePetId],
    queryFn: async () => {
      if (!activePetId) return { data: { this_week: 0 } }
      return await walkSocialApi.getSocialHistory(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 300000, // 5 minutes
    refetchInterval: false,
  })

  const history = historyData?.data || { this_week: 0 }
  const [isHidden, setIsHidden] = useState(false)

  if (history.this_week === 0 || isHidden) {
    return null
  }

  return (
    <div className="social-history">
      <button
        onClick={() => setIsHidden(true)}
        className="social-history-close-btn"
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
      <div className="history-icon">👥</div>
      <div className="history-content">
        <div className="history-text">
          Vous avez croisé <strong>{history.this_week}</strong> {history.this_week === 1 ? 'personne' : 'personnes'} cette semaine
        </div>
      </div>
    </div>
  )
}

