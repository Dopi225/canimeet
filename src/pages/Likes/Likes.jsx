import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { likeApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import './Likes.scss'

export default function Likes() {
  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
  const { data, isLoading } = useQuery({
    queryKey: ['sent-likes'],
    queryFn: () => likeApi.getSentLikes(),
    refetchInterval: !isRealtimeConnected ? 15000 : false, // Polling seulement si SSE non connecté
    refetchOnWindowFocus: !isRealtimeConnected, // Rafraîchir au focus seulement si pas SSE
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 60 * 1000, // Garder en cache 1 minute
  })

  if (isLoading) {
    return (
      <div className="likes-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  const likes = data?.data || []

  return (
    <div className="likes-page">
      <div className="container">
        <h1>Mes Likes</h1>
        <p className="page-subtitle">Les chiens que vous avez likés</p>

        {likes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">❤️</div>
            <h2>Aucun like pour le moment</h2>
            <p>Commencez à liker des profils pour les voir apparaître ici</p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : (
          <div className="likes-grid">
            {likes.map((like) => (
              <div key={like.id} className="like-card">
                <Link to={`/pets/${like.pet_id}`} className="like-card-link">
                  <div className="like-image">
                    {getImageUrl(like.pet_picture) ? (
                      <img src={getImageUrl(like.pet_picture)} alt={like.pet_name} />
                    ) : (
                      <div className="like-placeholder">🐾</div>
                    )}
                    <div className="like-badge">❤️</div>
                  </div>
                  <div className="like-info">
                    <h3>{like.pet_name}</h3>
                    <p className="like-type">
                      {like.type && like.type.charAt(0).toUpperCase() + like.type.slice(1)}
                      {like.breed && ` - ${like.breed}`}
                    </p>
                    {like.age && <p className="like-age">{like.age}</p>}
                    {like.owner_city && (
                      <p className="like-location">📍 {like.owner_city}</p>
                    )}
                    <p className="like-owner">
                      {like.first_name} {like.last_name}
                    </p>
                    <p className="like-date">
                      Liké le {new Date(like.created_at).toLocaleDateString('fr-FR', {
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric'
                      })}
                    </p>
                  </div>
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

