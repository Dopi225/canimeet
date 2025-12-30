import { Link } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { likeApi, petApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useEffect, useRef, useMemo } from 'react'
import logger from '@/lib/logger'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import './Likes.scss'

export default function Likes() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { activePetId, setActivePet, getActivePetSafe } = useActivePetStore()
  const { upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['likedPets', 'likes'])
   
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

  // Gestion d'erreur (ignorer les erreurs de changement d'animal actif)
  // Si l'erreur est due à un changement d'animal actif (404, 400, ou requête annulée), afficher un état vide
  const isErrorFromActivePetChange = error && (
    error?.response?.status === 404 || 
    error?.response?.status === 400 || 
    error?.name === 'CanceledError' ||
    error?.message?.includes('canceled')
  )
  
  const likes = useMemo(() => {
    if (!data?.data) return []
    if (!Array.isArray(data.data)) return []
    return data.data
  }, [data?.data])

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
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de vos animaux...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement avec skeleton
  if (isLoading) {
    return (
      <div className="likes-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de vos likes...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }
  
  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (error && !isErrorFromActivePetChange) {
    return (
      <div className="likes-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
              {error.response?.data?.error || error.message || 'Impossible de charger vos likes'}
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                💡 <strong>Pas de panique !</strong> Vérifiez votre connexion internet et réessayez.
              </p>
            </div>
            <button 
              onClick={() => {
                // 🔥 FEEDBACK INSTANTANÉ : Retry avec feedback visuel
                if ('vibrate' in navigator) {
                  navigator.vibrate(30)
                }
                refetch()
              }}
              className="btn btn-primary"
              aria-label="Réessayer de charger les likes"
            >
              🔄 Réessayer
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
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Mise à jour...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Changement d'animal actif</small>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="likes-page">
      <div className="container">
        <h1>Mes Likes</h1>
        <ActivePetBadge variant="banner" className="likes-active-pet-badge" />
        <p className="page-subtitle">
          Les chiens que vous avez likés pour votre chien actif
        </p>

        {!Array.isArray(likes) || likes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">❤️</div>
            <h2>Votre liste de likes est vide</h2>
            <p>Explorez quelques profils : vos likes apparaîtront ici pour les retrouver facilement.</p>
            <Link to="/matching" className="btn btn-primary">
              Découvrir des profils
            </Link>
          </div>
        ) : (
          <div className="likes-grid">
            {likes.map((like) => {
              if (!like || !like.id) return null
              return (
                <div key={like.id} className="like-card">
                  <Link to={`/pets/${like.pet_id || like.id}`} className="like-card-link">
                    <div className="like-image">
                      {like.pet_picture && getImageUrl(like.pet_picture) ? (
                        <LazyImage 
                          src={getImageUrl(like.pet_picture)} 
                          alt={like.pet_name || 'Profil'} 
                          placeholder="🐾" 
                        />
                      ) : (
                        <div className="like-placeholder">🐾</div>
                      )}
                      <div className="like-badge">❤️</div>
                    </div>
                    <div className="like-info">
                      <h3>{like.pet_name || 'Sans nom'}</h3>
                      <p className="like-type">
                        {like.type && like.type.charAt(0).toUpperCase() + like.type.slice(1)}
                        {like.breed && ` - ${like.breed}`}
                      </p>
                      {like.age && <p className="like-age">{like.age}</p>}
                      {like.owner_city && (
                        <p className="like-location">📍 {like.owner_city}</p>
                      )}
                      {(like.first_name || like.last_name) && (
                        <p className="like-owner">
                          {like.first_name || ''} {like.last_name || ''}
                        </p>
                      )}
                      {like.created_at && (
                        <p className="like-date">
                          Liké le {new Date(like.created_at).toLocaleDateString('fr-FR', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric'
                          })}
                        </p>
                      )}
                    </div>
                  </Link>
                </div>
              )
            })}
          </div>
        )}
      </div>
      
      {/* Modal d'upgrade */}
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}

