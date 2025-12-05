import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createCaniMeetIcon } from '@/lib/leafletConfig'
import 'leaflet/dist/leaflet.css'
import { useActivityActions } from '@/hooks/useActivityActions'
import toast from 'react-hot-toast'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import './Activities.scss'

export default function ActivityDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [selectedPetId, setSelectedPetId] = useState(null)
  const [_forceUpdate, setForceUpdate] = useState(0)
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()

  const { data: activityData, isLoading, isFetching } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })
  
  // CRITIQUE : Écouter les changements dans le cache pour forcer le re-render
  useEffect(() => {
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.query?.queryKey?.[0] === 'activity' && event?.query?.queryKey?.[1] === id) {
        // Forcer un re-render quand l'activité change dans le cache
        setForceUpdate(prev => prev + 1)
      }
      if (event?.query?.queryKey?.[0] === 'activities') {
        // Forcer un re-render quand les activités changent dans le cache
        setForceUpdate(prev => prev + 1)
      }
    })
    
    return () => unsubscribe()
  }, [id, queryClient])

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Utiliser en priorité les données déjà mises à jour dans la liste des activités
  // (optimistic updates) pour avoir un détail immédiatement à jour après join/leave,
  // même si l'utilisateur vient de la liste avec un filtre (queryKey: ['activities', filter, cityFilter], etc.).
  const activitiesQueries = queryClient.getQueriesData({ queryKey: ['activities'] })
  const activityFromList = (() => {
    for (const [, value] of activitiesQueries) {
      if (!value) continue
      const list =
        (Array.isArray(value.data) && value.data) ||
        (Array.isArray(value.data?.data) && value.data.data) ||
        []
      const found = list.find((a) => String(a.id) === String(id))
      if (found) return found
    }
    return null
  })()

  // CRITIQUE : Vérifier aussi le cache spécifique de l'activité qui peut être mis à jour par useActivityActions
  const cachedActivityDetail = queryClient.getQueryData(['activity', id])
  const activityFromDetailCache = cachedActivityDetail?.data
  
  // Priorité : activityFromList > activityFromDetailCache > activityData (API)
  // Cela garantit qu'on utilise toujours les données optimistes les plus récentes
  const activity = activityFromList || activityFromDetailCache || activityData?.data
  
  // CRITIQUE : Afficher un skeleton pendant le refetch si on a déjà des données
  // pour éviter d'afficher des données obsolètes
  const isRefreshing = isFetching && !isLoading && activity
  
  const myPets = petsData?.data || []
  const isOwner = activity?.user_id === user?.id
  const participants = activity?.participants || []
  const acceptedParticipants = participants.filter(p => p.status === 'accepted')
  
  // Utiliser le store pour une mise à jour instantanée
  const { isParticipating: storeIsParticipating } = useActivityParticipationStore()
  const storeParticipation = storeIsParticipating(Number(id))
  
  // CRITIQUE : Vérifier isParticipating en excluant les participants avec status 'cancelled'
  // pour que l'UI se mette à jour immédiatement après l'annulation
  // Priorité au store (mise à jour instantanée), puis aux données React Query
  const isParticipating = storeParticipation || participants.some(
    p => p.user_id === user?.id && p.status === 'accepted'
  )

  const deleteMutation = useMutation({
    mutationFn: (id) => activityApi.delete(id),
    onMutate: async (activityId) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
      await queryClient.cancelQueries({ queryKey: ['activities'], exact: false })
      
      // Snapshot de toutes les valeurs précédentes (toutes les variantes de queryKey)
      const previousQueries = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
      const previousActivity = queryClient.getQueryData(['activity', activityId])
      
      // CRITIQUE : Mise à jour optimiste : retirer l'activité du cache pour TOUTES les variantes
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.filter(a => a.id !== activityId)
          }
        }
      )
      
      queryClient.removeQueries({ queryKey: ['activity', activityId] })
      
      return { previousQueries, previousActivity }
    },
    onSuccess: () => {
      toast.success('Activité supprimée')
      // Invalider en arrière-plan (sans bloquer l'UI) - seulement pour synchronisation finale
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['activities'], exact: false, refetchType: 'active' })
      }, 500)
      navigate('/activities')
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousQueries) {
        context.previousQueries.forEach(([queryKey, data]) => {
          queryClient.setQueryData(queryKey, data)
        })
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', id], context.previousActivity)
      }
      
      const errorMessage = error.response?.data?.error || 
                          error.response?.data?.message || 
                          error.message || 
                          'Erreur lors de la suppression'
      toast.error(errorMessage, {
        duration: 5000,
      })
    },
  })

  const handleJoin = () => {
    if (!selectedPetId) {
      toast.error('Veuillez sélectionner un animal')
      return
    }
    
    if (acceptedParticipants.length >= activity.max_participants) {
      toast.error('Cette activité est déjà complète')
      return
    }
    
    joinActivity({ activityId: id, petId: selectedPetId })
  }

  const handleLeave = () => {
    const participant = participants.find(p => p.user_id === user?.id && p.status === 'accepted')
    if (!participant) {
      toast.error('Vous ne participez pas à cette activité')
      return
    }
    
    leaveActivity({ activityId: id, petId: participant.pet_id })
  }

  const handleDelete = () => {
    if (window.confirm('Êtes-vous sûr de vouloir supprimer cette activité ?')) {
      deleteMutation.mutate(id)
    }
  }

  const getActivityTypeLabel = (type) => {
    const labels = {
      walk: '🚶 Promenade',
      breeding: '💕 Saillie',
      meetup: '👥 Rencontre',
      other: '📅 Autre',
    }
    return labels[type] || type
  }

  if (isLoading) {
    return (
      <div className="activities-page">
        <div className="container">
          <div className="activity-detail-skeleton">
            <div className="skeleton-header">
              <div className="skeleton-back-button"></div>
            </div>
            <div className="skeleton-title"></div>
            <div className="skeleton-badge"></div>
            <div className="skeleton-description"></div>
            <div className="skeleton-info-grid">
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
              <div className="skeleton-info-item"></div>
            </div>
            <div className="skeleton-map"></div>
            <div className="skeleton-actions">
              <div className="skeleton-button-large"></div>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!activity && !isLoading) {
    return (
      <div className="activities-page">
        <div className="container">
          <div className="empty-state">
            <h2>Activité introuvable</h2>
            <Link to="/activities" className="btn btn-primary">
              Retour aux activités
            </Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="activities-page">
      <div className="container">
        {isRefreshing && (
          <div className="refreshing-indicator">
            <span className="spinner-small"></span>
            <span>Mise à jour...</span>
          </div>
        )}
        <div className="activity-detail-header">
          <button
            onClick={() => navigate('/activities')}
            className="btn btn-ghost"
          >
            ← Retour
          </button>
          {isOwner && (
            <div className="activity-owner-actions">
              <Link
                to={`/activities/${id}/edit`}
                className="btn btn-outline"
              >
                Modifier
              </Link>
              <button
                onClick={handleDelete}
                className="btn btn-danger"
                disabled={deleteMutation.isPending}
              >
                {deleteMutation.isPending ? 'Suppression...' : 'Supprimer'}
              </button>
            </div>
          )}
        </div>

        <div className="activity-detail-card">
          <div className="activity-header">
            <h1>{activity.title}</h1>
            <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
          </div>

          {activity.description && (
            <div className="activity-description-section">
              <h3>Description</h3>
              <p>{activity.description}</p>
            </div>
          )}

          <div className="activity-info-grid">
            <div className="info-item">
              <strong>Date et heure:</strong>
              <span>{new Date(activity.activity_date).toLocaleString('fr-FR')}</span>
            </div>
            {activity.duration_minutes && (
              <div className="info-item">
                <strong>Durée:</strong>
                <span>{activity.duration_minutes} minutes</span>
              </div>
            )}
            {activity.location_name && (
              <div className="info-item">
                <strong>Lieu:</strong>
                <span>{activity.location_name}</span>
              </div>
            )}
            <div className="info-item">
              <strong>Participants:</strong>
              <span>{acceptedParticipants.length} / {activity.max_participants}</span>
            </div>
          </div>

          {activity.location_latitude && activity.location_longitude && (() => {
            const lat = Number(activity.location_latitude)
            const lon = Number(activity.location_longitude)
            // Vérifier que les coordonnées sont valides
            if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
              return null
            }
            return (
              <div className="activity-map-section">
                <h3>Localisation</h3>
                {activity.location_name && (
                  <p className="location-name">{activity.location_name}</p>
                )}
                <MapContainer
                  key={`activity-map-${activity.id}-${lat}-${lon}`}
                  center={[lat, lon]}
                  zoom={13}
                  style={{ height: '300px', width: '100%', borderRadius: '12px' }}
                  {...defaultMapOptions}
                >
                  <TileLayer
                    url={osmTileUrl}
                    {...tileLayerOptions}
                    errorTileUrl="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect fill='%23ddd' width='256' height='256'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999'%3ETuile non disponible%3C/text%3E%3C/svg%3E"
                  />
                  <Marker
                    position={[lat, lon]}
                    icon={createCaniMeetIcon('#FF6B35')}
                  >
                    <Popup>
                      <strong>{activity.title}</strong>
                      {activity.location_name && (
                        <>
                          <br />
                          {activity.location_name}
                        </>
                      )}
                      {activity.location_address && (
                        <>
                          <br />
                          <small>{activity.location_address}</small>
                        </>
                      )}
                    </Popup>
                  </Marker>
                </MapContainer>
              </div>
            )
          })()}

          <div className="activity-owner-section">
            <h3>Organisateur</h3>
            <div className="owner-info">
              {activity.owner_picture && (
                <LazyImage
                  src={getImageUrl(activity.owner_picture)}
                  alt={`${activity.owner_first_name} ${activity.owner_last_name}`}
                  className="owner-avatar"
                  placeholder={`${activity.owner_first_name?.[0] || ''}${activity.owner_last_name?.[0] || ''}`}
                />
              )}
              <div>
                <p className="owner-name">
                  {activity.owner_first_name} {activity.owner_last_name}
                </p>
                {!isOwner && (
                  <Link
                    to={`/users/${activity.user_id}`}
                    className="btn btn-ghost btn-sm"
                  >
                    Voir le profil
                  </Link>
                )}
              </div>
            </div>
          </div>

          {isOwner && acceptedParticipants.length > 0 && (
            <div className="participants-section">
              <h3>Participants ({acceptedParticipants.length})</h3>
              <div className="participants-list">
                {acceptedParticipants.map((participant) => (
                  <div key={participant.id} className="participant-card">
                    <div className="participant-header">
                      {participant.profile_picture_url && (
                        <LazyImage
                          src={getImageUrl(participant.profile_picture_url)}
                          alt={`${participant.first_name} ${participant.last_name}`}
                          className="participant-avatar"
                          placeholder={`${participant.first_name?.[0] || ''}${participant.last_name?.[0] || ''}`}
                        />
                      )}
                      <div className="participant-info"> 
                        <p className="participant-name">
                          {participant.first_name} {participant.last_name}
                        </p>
                        {participant.pet_picture && (
                          <div className="participant-pet">
                            <LazyImage
                              src={getImageUrl(participant.pet_picture)}
                              alt={participant.pet_name}
                              className="pet-avatar-small"
                              placeholder="🐾"
                            />
                            <span>{participant.pet_name}</span>
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="participant-actions">
                      <Link
                        to={`/pets/${participant.pet_id}`}
                        className="btn btn-outline btn-sm"
                      >
                        Voir le chien
                      </Link>
                      {(() => {
                        // Trouver la conversation avec ce participant
                        const conversation = activity?.conversations?.find(
                          c => c.participant_user_id === participant.user_id
                        )
                        return conversation ? (
                          <Link
                            to={`/chat/${conversation.id}?type=activity`}
                            className="btn btn-primary btn-sm"
                          >
                            💬 Discuter
                          </Link>
                        ) : null
                      })()}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {!isOwner && (
            <div className="activity-participation-section">
              {isParticipating ? (
                <div className="already-participating">
                  <div className="participation-status">
                    <div className="status-icon">✅</div>
                    <div className="status-content">
                      <h3>Vous participez à cette activité</h3>
                      <p>Vous êtes inscrit avec {(() => {
                        const myParticipant = participants.find(
                          p => p.user_id === user?.id && p.status === 'accepted'
                        )
                        return myParticipant?.pet_name || 'votre animal'
                      })()}</p>
                    </div>
                  </div>
                  <div className="participation-actions">
                    {activity?.conversation_id && (
                      <Link
                        to={`/chat/${activity.conversation_id}?type=activity`}
                        className="btn btn-primary"
                      >
                        <span className="btn-icon">💬</span>
                        <span>Discuter avec l'organisateur</span>
                      </Link>
                    )}
                    <button
                      onClick={handleLeave}
                      className={`btn btn-outline btn-danger ${isLeaving ? 'processing' : ''}`}
                      disabled={isLeaving}
                    >
                      {isLeaving ? (
                        <>
                          <span className="spinner-small"></span>
                          <span>Annulation...</span>
                        </>
                      ) : (
                        <>
                          <span className="btn-icon">❌</span>
                          <span>Annuler ma participation</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="join-section">
                  <div className="join-header">
                    <h3>Participer à cette activité</h3>
                    <p className="join-subtitle">
                      {acceptedParticipants.length >= activity.max_participants ? (
                        <span className="full-activity">
                          <span className="full-icon">🔒</span>
                          Cette activité est complète
                        </span>
                      ) : (
                        <span className="spots-available">
                          <span className="spots-icon">📍</span>
                          Il reste {activity.max_participants - acceptedParticipants.length} place{activity.max_participants - acceptedParticipants.length > 1 ? 's' : ''}
                        </span>
                      )}
                    </p>
                  </div>
                  {myPets.length > 0 ? (
                    <div className="join-form">
                      <div className="form-group">
                        <label htmlFor="pet-select">
                          <span className="label-icon">🐾</span>
                          Sélectionner un animal
                        </label>
                        <select
                          id="pet-select"
                          value={selectedPetId || ''}
                          onChange={(e) => setSelectedPetId(Number(e.target.value))}
                          className="pet-select"
                          disabled={acceptedParticipants.length >= activity.max_participants || isJoining}
                        >
                          <option value="">Choisir un animal...</option>
                          {myPets.map((pet) => (
                            <option key={pet.id} value={pet.id}>
                              {pet.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        onClick={handleJoin}
                        className={`btn btn-primary btn-large ${isJoining ? 'processing' : ''} ${acceptedParticipants.length >= activity.max_participants ? 'btn-disabled' : ''}`}
                        disabled={isJoining || !selectedPetId || acceptedParticipants.length >= activity.max_participants}
                      >
                        {isJoining ? (
                          <>
                            <span className="spinner-small"></span>
                            <span>Participation en cours...</span>
                          </>
                        ) : acceptedParticipants.length >= activity.max_participants ? (
                          <>
                            <span className="btn-icon">🔒</span>
                            <span>Activité complète</span>
                          </>
                        ) : (
                          <>
                            <span className="btn-icon">✓</span>
                            <span>Je participe</span>
                          </>
                        )}
                      </button>
                    </div>
                  ) : (
                    <div className="no-pets-message">
                      <div className="no-pets-icon">🐾</div>
                      <p>Vous devez avoir au moins un animal pour participer à une activité.</p>
                      <Link to="/pets/new" className="btn btn-primary">
                        Créer un animal
                      </Link>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

