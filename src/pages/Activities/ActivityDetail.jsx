import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createCaniMeetIcon } from '@/lib/leafletConfig'
import { useActivityActions } from '@/hooks/useActivityActions'
import toast from 'react-hot-toast'
import { getImageUrl } from '@/lib/imageUtils'
import './Activities.scss'

export default function ActivityDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [selectedPetId, setSelectedPetId] = useState(null)
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()

  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
  const { data: activityData, isLoading } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
    refetchInterval: !isRealtimeConnected ? 10000 : false, // Polling seulement si SSE non connecté
    refetchOnWindowFocus: !isRealtimeConnected, // Rafraîchir au focus seulement si pas SSE
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 60000, // Garder en cache 60s
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', 'my'],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
  })

  const activity = activityData?.data
  const myPets = petsData?.data || []
  const isOwner = activity?.user_id === user?.id
  const participants = activity?.participants || []
  const acceptedParticipants = participants.filter(p => p.status === 'accepted')
  const isParticipating = participants.some(
    p => p.user_id === user?.id && p.status === 'accepted'
  )

  const deleteMutation = useMutation({
    mutationFn: (id) => activityApi.delete(id),
    onMutate: async (activityId) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activity', activityId] })
      await queryClient.cancelQueries({ queryKey: ['activities'] })
      
      // Snapshot des valeurs précédentes
      const previousActivity = queryClient.getQueryData(['activity', activityId])
      const previousActivities = queryClient.getQueryData(['activities'])
      
      // Mise à jour optimiste : retirer l'activité du cache
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.filter(a => a.id !== activityId)
        }
      })
      
      queryClient.removeQueries({ queryKey: ['activity', activityId] })
      
      return { previousActivity, previousActivities }
    },
    onSuccess: () => {
      toast.success('Activité supprimée')
      // CRITIQUE : Forcer un refetch immédiat pour s'assurer que l'UI est à jour partout
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
      navigate('/activities')
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', id], context.previousActivity)
      }
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      
      const errorMessage = error.response?.data?.error || 'Erreur lors de la suppression'
      toast.error(errorMessage)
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
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  if (!activity) {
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

          {activity.location_latitude && activity.location_longitude && (
            <div className="activity-map-section">
              <h3>Localisation</h3>
              <MapContainer
                center={[activity.location_latitude, activity.location_longitude]}
                zoom={13}
                style={{ height: '300px', width: '100%', borderRadius: '12px' }}
                {...defaultMapOptions}
              >
                <TileLayer
                  url={osmTileUrl}
                  {...tileLayerOptions}
                />
                <Marker
                  position={[activity.location_latitude, activity.location_longitude]}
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
                  </Popup>
                </Marker>
              </MapContainer>
            </div>
          )}

          <div className="activity-owner-section">
            <h3>Organisateur</h3>
            <div className="owner-info">
              {activity.owner_picture && (
                <img
                  src={getImageUrl(activity.owner_picture)}
                  alt={`${activity.owner_first_name} ${activity.owner_last_name}`}
                  className="owner-avatar"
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
                        <img
                          src={getImageUrl(participant.profile_picture_url)}
                          alt={`${participant.first_name} ${participant.last_name}`}
                          className="participant-avatar"
                        />
                      )}
                      <div className="participant-info">
                        <p className="participant-name">
                          {participant.first_name} {participant.last_name}
                        </p>
                        {participant.pet_picture && (
                          <div className="participant-pet">
                            <img
                              src={getImageUrl(participant.pet_picture)}
                              alt={participant.pet_name}
                              className="pet-avatar-small"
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
                        💬 Discuter avec l'organisateur
                      </Link>
                    )}
                    <button
                      onClick={handleLeave}
                      className="btn btn-outline btn-danger"
                      disabled={isLeaving}
                    >
                      {isLeaving ? 'Annulation...' : 'Annuler ma participation'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="join-section">
                  <div className="join-header">
                    <h3>Participer à cette activité</h3>
                    <p className="join-subtitle">
                      {acceptedParticipants.length >= activity.max_participants
                        ? 'Cette activité est complète'
                        : `Il reste ${activity.max_participants - acceptedParticipants.length} place${activity.max_participants - acceptedParticipants.length > 1 ? 's' : ''}`}
                    </p>
                  </div>
                  {myPets.length > 0 ? (
                    <div className="join-form">
                      <div className="form-group">
                        <label htmlFor="pet-select">Sélectionner un animal</label>
                        <select
                          id="pet-select"
                          value={selectedPetId || ''}
                          onChange={(e) => setSelectedPetId(Number(e.target.value))}
                          className="pet-select"
                          disabled={acceptedParticipants.length >= activity.max_participants}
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
                        className="btn btn-primary btn-large"
                        disabled={isJoining || !selectedPetId || acceptedParticipants.length >= activity.max_participants}
                      >
                        {isJoining ? (
                          <>
                            <span className="spinner"></span>
                            Participation en cours...
                          </>
                        ) : acceptedParticipants.length >= activity.max_participants ? (
                          'Activité complète'
                        ) : (
                          <>
                            ✓ Je participe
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

