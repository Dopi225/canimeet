import { useQuery } from '@tanstack/react-query'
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

  if (history.this_week === 0) {
    return null
  }

  return (
    <div className="social-history">
      <div className="history-icon">👥</div>
      <div className="history-content">
        <div className="history-text">
          Vous avez croisé <strong>{history.this_week}</strong> {history.this_week === 1 ? 'personne' : 'personnes'} cette semaine
        </div>
      </div>
    </div>
  )
}

