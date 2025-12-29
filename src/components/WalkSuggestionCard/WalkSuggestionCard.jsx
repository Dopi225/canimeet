import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { walkHistoryApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import './WalkSuggestionCard.scss'

/**
 * Carte de suggestion intelligente de balade
 * 
 * Justification produit : Réduire la friction cognitive avec suggestions basées sur habitudes
 * Analyse les heures de balade habituelles et suggère des moments optimaux
 */
export default function WalkSuggestionCard() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const navigate = useNavigate()

  // Query pour l'historique récent (30 derniers jours) pour analyser les habitudes
  const { data: historyData } = useQuery({
    queryKey: ['walk-history', 'recent', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkHistoryApi.getHistory({ pet_id: activePetId, limit: 50 })
    },
    enabled: !!user && !!activePetId,
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000,
  })

  const walks = useMemo(() => {
    return historyData?.data?.data || []
  }, [historyData])

  // Analyser les habitudes de balade
  const suggestion = useMemo(() => {
    if (!walks || walks.length < 3) {
      return null // Pas assez de données pour une suggestion
    }

    // Extraire les heures de balade
    const walkHours = walks
      .filter(w => w.start_time)
      .map(w => {
        const date = new Date(w.start_time)
        return date.getHours()
      })

    if (walkHours.length < 3) {
      return null
    }

    // Calculer l'heure moyenne de balade
    const avgHour = Math.round(
      walkHours.reduce((sum, h) => sum + h, 0) / walkHours.length
    )

    // Déterminer le moment de la journée
    let timeOfDay = ''
    let suggestionTime = ''
    let emoji = ''

    if (avgHour >= 6 && avgHour < 12) {
      timeOfDay = 'matin'
      suggestionTime = `${avgHour}h`
      emoji = '🌅'
    } else if (avgHour >= 12 && avgHour < 18) {
      timeOfDay = 'après-midi'
      suggestionTime = `${avgHour}h`
      emoji = '☀️'
    } else {
      timeOfDay = 'soir'
      suggestionTime = `${avgHour}h`
      emoji = '🌆'
    }

    // Vérifier si l'utilisateur sort généralement à cette heure aujourd'hui
    const now = new Date()
    const currentHour = now.getHours()
    const hoursUntilSuggested = avgHour > currentHour ? avgHour - currentHour : (24 - currentHour) + avgHour

    return {
      timeOfDay,
      suggestionTime,
      emoji,
      hoursUntilSuggested,
      avgHour,
      confidence: walkHours.length >= 5 ? 'high' : 'medium'
    }
  }, [walks])

  // Ne pas afficher si pas d'utilisateur ou pas de suggestion
  if (!user || !activePetId || !suggestion) {
    return null
  }

  // Ne suggérer que si c'est dans les 2 prochaines heures ou si c'est l'heure habituelle
  const shouldShow = suggestion.hoursUntilSuggested <= 2 || 
                    Math.abs(suggestion.avgHour - new Date().getHours()) <= 1

  if (!shouldShow) {
    return null
  }

  return (
    <div className="walk-suggestion-card">
      <div className="suggestion-header">
        <div className="suggestion-icon">{suggestion.emoji}</div>
        <div className="suggestion-info">
          <h3>Suggestion de balade</h3>
          <p className="suggestion-text">
            Vous sortez généralement à {suggestion.suggestionTime} le {suggestion.timeOfDay}
          </p>
        </div>
      </div>

      <div className="suggestion-actions">
        <button
          className="btn-suggest-now"
          onClick={() => navigate('/start-walk')}
        >
          🚶 Je sors maintenant
        </button>
        <button
          className="btn-suggest-later"
          onClick={() => {
            // TODO: Ouvrir modal de planification avec heure suggérée
            navigate('/start-walk')
          }}
        >
          📅 Planifier pour {suggestion.suggestionTime}
        </button>
      </div>
    </div>
  )
}

