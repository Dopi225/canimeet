import { useState } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi, userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import toast from 'react-hot-toast'
import { getImageUrl } from '@/lib/imageUtils'
import './Activities.scss'

export default function ActivityDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [selectedPetId, setSelectedPetId] = useState(null)

  const { data: activityData, isLoading } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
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

  const joinMutation = useMutation({
    mutationFn: ({ id, petId }) => activityApi.join(id, { pet_id: petId }),
    onSuccess: (response) => {
      toast.success('Participation enregistrée avec succès !')
      
      // Invalider et refetch immédiatement
      queryClient.invalidateQueries({ queryKey: ['activity', id] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activity', id] })
      queryClient.refetchQueries({ queryKey: ['activities'] })
      
      // Si une conversation a été créée, invalider les conversations
      if (response.data?.conversation_id) {
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.refetchQueries({ queryKey: ['conversations'] })
        
        // Proposer d'ouvrir la conversation
        toast.success('Une conversation a été créée !', {
          duration: 3000,
          action: {
            label: 'Ouvrir',
            onClick: () => navigate(`/chat/${response.data.conversation_id}?type=activity`)
          }
        })
      }
      
      setSelectedPetId(null)
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || 'Erreur lors de la participation'
      toast.error(errorMessage)
    },
  })

  const leaveMutation = useMutation({
    mutationFn: ({ id, petId }) => activityApi.leave(id, { pet_id: petId }),
    onSuccess: () => {
      toast.success('Participation annulée')
      queryClient.invalidateQueries({ queryKey: ['activity', id] })
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activity', id] })
      queryClient.refetchQueries({ queryKey: ['activities'] })
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || 'Erreur lors de l\'annulation'
      toast.error(errorMessage)
    },
  })

  const deleteMutation = useMutation({
    mutationFn: (id) => activityApi.delete(id),
    onSuccess: () => {
      toast.success('Activité supprimée')
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activities'] })
      navigate('/activities')
    },
    onError: (error) => {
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
    
    joinMutation.mutate({ id, petId: selectedPetId })
  }

  const handleLeave = () => {
    const participant = participants.find(p => p.user_id === user?.id && p.status === 'accepted')
    if (!participant) {
      toast.error('Vous ne participez pas à cette activité')
      return
    }
    
    leaveMutation.mutate({ id, petId: participant.pet_id })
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
                style={{ height: '300px', width: '100%' }}
                scrollWheelZoom={false}
              >
                <TileLayer
                  attribution='&copy; OpenStreetMap contributors'
                  url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                />
                <Marker
                  position={[activity.location_latitude, activity.location_longitude]}
                  icon={L.icon({
                    iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                  })}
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
                  <p>✅ Vous participez déjà à cette activité</p>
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
                      className="btn btn-ghost"
                      disabled={leaveMutation.isPending}
                    >
                      {leaveMutation.isPending ? 'Annulation...' : 'Annuler ma participation'}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="join-section">
                  <h3>Participer à cette activité</h3>
                  {myPets.length > 0 ? (
                    <>
                      <select
                        value={selectedPetId || ''}
                        onChange={(e) => setSelectedPetId(Number(e.target.value))}
                        className="pet-select"
                      >
                        <option value="">Sélectionner un animal</option>
                        {myPets.map((pet) => (
                          <option key={pet.id} value={pet.id}>
                            {pet.name}
                          </option>
                        ))}
                      </select>
                      <button
                        onClick={handleJoin}
                        className="btn btn-primary"
                        disabled={joinMutation.isPending || !selectedPetId || acceptedParticipants.length >= activity.max_participants}
                      >
                        {joinMutation.isPending
                          ? 'Participation...'
                          : acceptedParticipants.length >= activity.max_participants
                          ? 'Activité complète'
                          : 'Je participe'}
                      </button>
                    </>
                  ) : (
                    <div className="no-pets-message">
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

