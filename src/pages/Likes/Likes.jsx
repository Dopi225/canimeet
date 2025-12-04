import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { likeApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useActivePetStore } from '@/store/activePetStore'
import { useEffect } from 'react'
import './Likes.scss'

export default function Likes() {
  const queryClient = useQueryClient()
  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
  // 🔥 CRITIQUE : Utiliser le chien actif du store pour la queryKey
  // Cela garantit que la query se met à jour instantanément quand le chien actif change
  const { activePetId } = useActivePetStore()
  
  const { data, isLoading } = useQuery({
    queryKey: ['likedPets', activePetId], // Inclure activePetId dans la queryKey
    queryFn: () => likeApi.getSentLikes(),
    enabled: !!activePetId, // Attendre qu'un chien actif soit défini
    staleTime: 5 * 1000, // 5 secondes - likes changent fréquemment
    refetchOnWindowFocus: false, // Géré par realtime SSE
    refetchOnReconnect: true,
    refetchOnMount: false, // Utiliser le cache si disponible (plus rapide)
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })
  
  // 🔥 OPTIMISATION : Invalider instantanément quand le chien actif change
  // Cela force un refetch immédiat avec le nouveau chien actif
  useEffect(() => {
    if (activePetId) {
      // Invalider la query pour forcer le refetch avec le nouveau chien actif
      queryClient.invalidateQueries({ queryKey: ['likedPets', activePetId], refetchType: 'active' })
    }
  }, [activePetId, queryClient])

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
                      <LazyImage src={getImageUrl(like.pet_picture)} alt={like.pet_name} placeholder="🐾" />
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

