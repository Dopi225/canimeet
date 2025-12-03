import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { matchApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import './Matches.scss'

export default function Matches() {
  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['matches'],
    queryFn: () => matchApi.getMatches(),
    refetchInterval: !isRealtimeConnected ? 10000 : false, // Polling seulement si SSE non connecté
    refetchOnWindowFocus: !isRealtimeConnected, // Rafraîchir au focus seulement si pas SSE
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 60 * 1000, // Garder en cache 1 minute
  })

  if (isLoading) {
    return (
      <div className="matches-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="matches-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p>{error.response?.data?.error || 'Impossible de charger les matchs'}</p>
            <button onClick={() => refetch()} className="btn btn-primary">
              Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Gérer la réponse paginée ou simple
  const matches = data?.data || (Array.isArray(data) ? data : [])

  return (
    <div className="matches-page">
      <div className="container">
        <h1>Mes Matches</h1>

        {matches.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">💔</div>
            <h2>Aucun match pour le moment</h2>
            <p>Continuez à swiper pour trouver des correspondances !</p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : (
          <div className="matches-grid">
            {matches.map((match) => (
              <Link
                key={match.id}
                to={`/chat/${match.id}`}
                className="match-card"
                state={{ matchId: match.id }}
              >
                <div className="match-pets">
                  <div className="pet-avatar">
                    {getImageUrl(match.pet1_picture) ? (
                      <img src={getImageUrl(match.pet1_picture)} alt={match.pet1_name} />
                    ) : (
                      <div className="avatar-placeholder">🐾</div>
                    )}
                  </div>
                  <div className="match-heart">❤️</div>
                  <div className="pet-avatar">
                    {getImageUrl(match.pet2_picture) ? (
                      <img src={getImageUrl(match.pet2_picture)} alt={match.pet2_name} />
                    ) : (
                      <div className="avatar-placeholder">🐾</div>
                    )}
                  </div>
                </div>
                <div className="match-info">
                  <h3>{match.pet1_name} & {match.pet2_name}</h3>
                  <p className="match-users">
                    {match.user1_first_name} {match.user1_last_name} & {match.user2_first_name} {match.user2_last_name}
                  </p>
                  {match.compatibility_score && (
                    <div className="compatibility-score">
                      {match.compatibility_score}% de compatibilité
                    </div>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

