import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { likeApi, petApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useEffect, useRef } from 'react'
import logger from '@/lib/logger'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import './Likes.scss'

export default function Likes() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { activePetId, setActivePet, getActivePetSafe } = useActivePetStore()
   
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
      const petToActivate = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
      if (petToActivate) {
        logger.debug('[Likes] Définition du chien actif:', petToActivate.id)
        setActivePet(petToActivate.id, petToActivate)
      }
    }
  }, [activePetId, isPetsFetched, petsData, setActivePet])
  
  // 🔥 AFFICHAGE CHIEN ACTIF : Utiliser getActivePetSafe() pour garantir des données non-null
  // IMPORTANT : Ce hook doit être appelé AVANT les early returns pour respecter les règles des hooks
  // Note: getActivePetSafe() est appelé pour garantir que le store est initialisé
  getActivePetSafe() // Initialiser le store si nécessaire
  
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['likedPets', activePetId], // Inclure activePetId dans la queryKey pour forcer le refetch
    queryFn: () => likeApi.getSentLikes(),
    enabled: !!activePetId && !!user?.id, // Attendre qu'un chien actif soit défini
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: (failureCount, error) => {
      // Ne pas retry si c'est une erreur de changement d'animal actif (404, 400, etc.)
      // ou si la requête a été annulée
      if (error?.response?.status === 404 || 
          error?.response?.status === 400 || 
          error?.name === 'CanceledError' ||
          error?.message?.includes('canceled')) {
        return false
      }
      // Retry une seule fois pour les autres erreurs
      return failureCount < 1
    },
    gcTime: 2 * 60 * 1000,
    // Gérer les erreurs silencieusement pendant les changements d'animal actif
    throwOnError: false,
  })
  
  // 🔥 INSTANTANÉ : Annuler les requêtes en cours et invalider quand le chien actif change
  // Cela évite les erreurs et force un refetch immédiat avec le nouveau chien actif
  const previousActivePetIdRef = useRef(activePetId)
  useEffect(() => {
    // Seulement si activePetId a vraiment changé (pas au premier render)
    if (activePetId && previousActivePetIdRef.current !== activePetId) {
      // Annuler TOUTES les requêtes likedPets en cours pour éviter les conflits
      queryClient.cancelQueries({ queryKey: ['likedPets'], exact: false })
      
      // Supprimer les données obsolètes du cache pour éviter les erreurs
      queryClient.removeQueries({ queryKey: ['likedPets', previousActivePetIdRef.current] })
      
      // Invalider toutes les variantes de likedPets pour forcer le refetch avec le nouveau chien actif
      queryClient.invalidateQueries({ queryKey: ['likedPets'], exact: false })
      
      // Mettre à jour la référence
      previousActivePetIdRef.current = activePetId
    } else if (!activePetId && previousActivePetIdRef.current) {
      // Si activePetId devient null, nettoyer le cache
      queryClient.cancelQueries({ queryKey: ['likedPets'], exact: false })
      queryClient.removeQueries({ queryKey: ['likedPets', previousActivePetIdRef.current] })
      previousActivePetIdRef.current = null
    } else if (!previousActivePetIdRef.current && activePetId) {
      // Premier render avec activePetId
      previousActivePetIdRef.current = activePetId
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

  // Gestion d'erreur (ignorer les erreurs de changement d'animal actif)
  // Si l'erreur est due à un changement d'animal actif (404, 400, ou requête annulée), afficher un état vide
  const isErrorFromActivePetChange = error && (
    error?.response?.status === 404 || 
    error?.response?.status === 400 || 
    error?.name === 'CanceledError' ||
    error?.message?.includes('canceled')
  )
  
  if (error && !isErrorFromActivePetChange) {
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
  
  // Si l'erreur est due à un changement d'animal actif, afficher un état de chargement
  // (la requête sera automatiquement relancée avec le nouveau activePetId)
  if (isErrorFromActivePetChange && isLoading) {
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
        <ActivePetBadge variant="banner" className="likes-active-pet-badge" />
        <p className="page-subtitle">
          Les chiens que vous avez likés pour votre chien actif
        </p>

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

