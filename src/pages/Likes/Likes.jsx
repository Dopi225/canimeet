import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { likeApi, petApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useEffect } from 'react'
import logger from '@/lib/logger'
import './Likes.scss'

export default function Likes() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { activePetId, setActivePet } = useActivePetStore()
   
  // Charger les pets pour définir un actif si nécessaire
  const { data: petsData, isFetched: isPetsFetched } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) {
        throw new Error('User ID not available')
      }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 5 * 60 * 1000,
  })

  // Définir un chien actif si aucun n'est défini et qu'on a des pets
  useEffect(() => {
    if (!activePetId && isPetsFetched && petsData?.data && petsData.data.length > 0) {
      const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
      if (activePet) {
        logger.debug('[Likes] Définition du chien actif:', activePet.id)
        setActivePet(activePet.id, activePet)
      }
    }
  }, [activePetId, isPetsFetched, petsData, setActivePet])
  
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['likedPets', activePetId], // Inclure activePetId dans la queryKey
    queryFn: () => likeApi.getSentLikes(),
    enabled: !!activePetId && !!user?.id, // Attendre qu'un chien actif soit défini
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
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

  // Gérer le cas où aucun chien actif n'est défini
  if (!activePetId && isPetsFetched) {
    if (!petsData?.data || petsData.data.length === 0) {
      return (
        <div className="likes-page">
          <div className="container">
            <div className="empty-state">
              <div className="empty-icon">🐾</div>
              <h2>Aucun animal trouvé</h2>
              <p>Créez d'abord un profil animal pour voir vos likes</p>
              <Link to="/pets/new" className="btn btn-primary">
                Créer un profil animal
              </Link>
            </div>
          </div>
        </div>
      )
    }
    // En attente de définition du chien actif
    return (
      <div className="likes-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  if (isLoading) {
    return (
      <div className="likes-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  // Gestion d'erreur
  if (error) {
    return (
      <div className="likes-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p>{error.response?.data?.error || error.message || 'Impossible de charger vos likes'}</p>
            <button onClick={() => refetch()} className="btn btn-primary">
              Réessayer
            </button>
          </div>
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

