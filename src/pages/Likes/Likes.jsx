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
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import LightLoader from '@/components/LightLoader/LightLoader'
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
  
  const { data, isLoading, isFetching, error, refetch } = useQuery({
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
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement...</p>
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
            <h2>Problème de chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
              {error.response?.data?.error || error.message || 'Impossible de charger tes intérêts'}
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                💡 <strong>Pas de panique !</strong> Vérifie ta connexion internet et réessaye.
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
              aria-label="Réessayer de charger les intérêts"
            >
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
        {isFetching && !isLoading && (
          <div className="refreshing-indicator" aria-live="polite">
            <LightLoader size="small" variant="inline" text="Mise à jour des intérêts..." />
          </div>
        )}
        <h1>Mes intérêts</h1>
        <ActivePetBadge variant="banner" className="likes-active-pet-badge" />
        <p className="page-subtitle">
          Les chiens qui t'intéressent
        </p>

        <ContextualHelp
          title="Contexte de l’action"
          content="Ces intérêts sont liés à ton chien actif. Change-le si tu veux organiser tes rencontres autrement."
          icon="⭐"
          variant="info"
        />
        
        {/* 🔥 NOUVEAU : Explication de la conversion intérêt → match */}
        <div style={{
          marginBottom: '1.5rem',
          padding: '1rem',
          backgroundColor: 'rgba(255, 107, 53, 0.08)',
          borderRadius: '12px',
          border: '1px solid rgba(255, 107, 53, 0.15)',
          fontSize: '0.875rem',
          lineHeight: '1.6'
        }}>
          <div style={{ fontWeight: 600, color: '#1F2937', marginBottom: '0.5rem' }}>
            💡 Comment ça fonctionne ?
          </div>
          <div style={{ color: '#4B5563' }}>
            <p style={{ margin: '0 0 0.5rem 0' }}>
              <strong>💝 Intérêt enregistré</strong> : Tu seras notifié si c'est réciproque.
            </p>
            <p style={{ margin: '0 0 0.5rem 0' }}>
              <strong>❤️ Intérêt en balade</strong> : Si c'est réciproque, vous pourrez échanger tout de suite.
            </p>
            <p style={{ margin: '0 0 0.5rem 0', fontWeight: 600, color: '#FF6B35' }}>
              🚶 Quand tu sors en balade, tes intérêts deviennent actifs automatiquement.
            </p>
            <p style={{ margin: 0, fontSize: '0.8125rem', color: '#6B7280', fontStyle: 'italic', paddingTop: '0.5rem', borderTop: '1px solid rgba(255, 107, 53, 0.1)' }}>
              🌍 <strong>Note importante</strong> : Même si vous êtes de villes différentes, l'intérêt mutuel sera créé ! La distance affecte seulement la compatibilité.
            </p>
          </div>
        </div>

        {!Array.isArray(likes) || likes.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">❤️</div>
            <h2>Pas encore d'intérêt marqué</h2>
            <p>Explore les profils du quartier pour déclencher des intérêts.</p>
            <p className="empty-micro-copy">Ces intérêts sont liés à ton chien actif.</p>
            <Link to="/matching" className="btn btn-primary">
              Explorer les profils
            </Link>
          </div>
        ) : (
          <div className="likes-grid">
            {likes.map((like) => {
              if (!like || !like.id) return null
              return (
                <div key={like.id} className="like-card">
                  <Link
                    to={`/pets/${like.pet_id || like.id}`}
                    className="like-card-link"
                    title="Ouvrir le profil"
                    aria-label={`Ouvrir le profil de ${like.pet_name || 'ce chien'}`}
                  >
                    <div className="like-image">
                      {like.pet_picture && getImageUrl(like.pet_picture) ? (
                        <LazyImage 
                          src={getImageUrl(like.pet_picture)} 
                          alt={like.pet_name || 'Profil'} 
                          aspectRatio="4/3"
                          srcSet={`
                            ${getImageUrl(like.pet_picture)}?w=240 240w,
                            ${getImageUrl(like.pet_picture)}?w=480 480w,
                            ${getImageUrl(like.pet_picture)}?w=800 800w
                          `}
                          sizes="(max-width: 600px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          placeholder="🐾" 
                        />
                      ) : (
                        <div className="like-placeholder" aria-hidden="true">
                          <span className="placeholder-icon">🐾</span>
                          <span className="placeholder-text">Photo manquante</span>
                        </div>
                      )}
                      {/* 🔥 NOUVEAU : Badge selon le type de like */}
                      <div className={`like-badge ${like.like_type === 'deferred' ? 'like-badge-deferred' : 'like-badge-realtime'}`}>
                        {like.like_type === 'deferred' ? '💝' : '❤️'}
                      </div>
                    </div>
                    <div className="like-info">
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                        <h3 style={{ margin: 0 }}>{like.pet_name || 'Sans nom'}</h3>
                        {/* 🔥 NOUVEAU : Badge pour clarifier le type */}
                        {like.like_type === 'deferred' ? (
                          <span style={{
                            fontSize: '0.75rem',
                            padding: '2px 6px',
                            borderRadius: '8px',
                            backgroundColor: '#FEF3C7',
                            color: '#92400E',
                            fontWeight: 600
                          }} title="Intérêt enregistré - Se transformera en intérêt mutuel si l'autre personne a aussi marqué son intérêt et que tu démarres une balade">
                            💝 Intérêt
                          </span>
                        ) : (
                          <span style={{
                            fontSize: '0.75rem',
                            padding: '2px 6px',
                            borderRadius: '8px',
                            backgroundColor: '#D1FAE5',
                            color: '#065F46',
                            fontWeight: 600
                          }} title="Intérêt en balade - Intérêt mutuel instantané si réciproque">
                            ❤️ En balade
                          </span>
                        )}
                      </div>
                      <p className="like-type">
                        {like.type && like.type.charAt(0).toUpperCase() + like.type.slice(1)}
                        {like.breed && ` - ${like.breed}`}
                      </p>
                      {like.age && <p className="like-age">{like.age}</p>}
                      {like.owner_city && (
                        <p className="like-location">
                          📍 {like.owner_city}
                          {/* 🔥 NOUVEAU : Indicateur si ville différente */}
                          {(() => {
                            // Vérifier si l'utilisateur actuel a une ville enregistrée
                            const userCity = user?.city || null
                            if (userCity && like.owner_city && 
                                userCity.toLowerCase().trim() !== like.owner_city.toLowerCase().trim()) {
                              return (
                                <span style={{
                                  marginLeft: '0.5rem',
                                  fontSize: '0.75rem',
                                  color: '#6B7280',
                                  fontStyle: 'italic'
                                }} title="Ville différente - L'intérêt mutuel sera créé quand même, mais la compatibilité sera ajustée selon la distance">
                                  (Ville différente)
                                </span>
                              )
                            }
                            return null
                          })()}
                        </p>
                      )}
                      {(like.first_name || like.last_name) && (
                        <p className="like-owner">
                          {like.first_name || ''} {like.last_name || ''}
                        </p>
                      )}
                      {like.created_at && (
                        <p className="like-date">
                          {like.like_type === 'deferred' ? 'Intérêt enregistré' : 'Intérêt marqué'} le {new Date(like.created_at).toLocaleDateString('fr-FR', {
                            day: 'numeric',
                            month: 'long',
                            year: 'numeric'
                          })}
                        </p>
                      )}
                      {/* 🔥 NOUVEAU : Message explicatif pour les intérêts */}
                      {like.like_type === 'deferred' && (
                        <p style={{
                          fontSize: '0.8125rem',
                          color: '#92400E',
                          marginTop: '0.5rem',
                          fontStyle: 'italic'
                        }}>
                          💡 Démarre une balade pour transformer cet intérêt en intérêt mutuel si c'est réciproque !
                          {(() => {
                            // Afficher un message spécial si ville différente
                            const userCity = user?.city || null
                            if (userCity && like.owner_city && 
                                userCity.toLowerCase().trim() !== like.owner_city.toLowerCase().trim()) {
                              return (
                                <span style={{ display: 'block', marginTop: '0.25rem' }}>
                                  🌍 Même si vous êtes de villes différentes, l'intérêt mutuel sera créé ! La distance affecte seulement la compatibilité.
                                </span>
                              )
                            }
                            return null
                          })()}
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

