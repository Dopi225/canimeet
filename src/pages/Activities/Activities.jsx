import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import L from 'leaflet'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import './Activities.scss'

export default function Activities() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [filter, setFilter] = useState('all') // all, walk, breeding, meetup
  const [selectedPetId, setSelectedPetId] = useState(null)
  const [viewMode, setViewMode] = useState('list') // list | map
  const [radiusKm, setRadiusKm] = useState(50)

  const { data, isLoading } = useQuery({
    queryKey: ['activities', filter],
    queryFn: () => activityApi.getAll({ 
      type: filter !== 'all' ? filter : undefined,
      upcoming: 'true'
    }),
  })

  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', 'my'],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
  })

  const joinMutation = useMutation({
    mutationFn: ({ id, petId }) => activityApi.join(id, { pet_id: petId }),
    onSuccess: (response) => {
      toast.success('Participation enregistrée avec succès !')
      
      // Invalider et refetch immédiatement
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.refetchQueries({ queryKey: ['activities'] })
      
      // Si une conversation a été créée, invalider et refetch les conversations
      if (response.data?.conversation_id) {
        queryClient.invalidateQueries({ queryKey: ['conversations'] })
        queryClient.refetchQueries({ queryKey: ['conversations'] })
        
        // Optionnel : proposer d'ouvrir la conversation
        toast.success('Une conversation a été créée !', {
          duration: 3000,
          action: {
            label: 'Ouvrir',
            onClick: () => navigate(`/chat/${response.data.conversation_id}?type=activity`)
          }
        })
      }
      
      setSelectedPetId(null) // Réinitialiser la sélection
    },
    onError: (error) => {
      const errorMessage = error.response?.data?.error || 'Erreur lors de la participation'
      toast.error(errorMessage)
      // Si l'erreur indique qu'on participe déjà, réinitialiser la sélection
      if (errorMessage.includes('Already participating') || errorMessage.includes('déjà')) {
        setSelectedPetId(null)
      }
    },
  })

  const handleJoin = (activityId) => {
    if (!selectedPetId) {
      toast.error('Veuillez sélectionner un animal')
      return
    }
    
    // Vérifier si l'activité est déjà pleine
    const activity = activities.find(a => a.id === activityId)
    if (activity && activity.participants_count >= activity.max_participants) {
      toast.error('Cette activité est déjà complète')
      return
    }
    
    joinMutation.mutate({ id: activityId, petId: selectedPetId })
  }

  const activities = data?.data || []
  const userLocation = locationData?.data
  const myPets = petsData?.data || []

  const haversineKm = (lat1, lon1, lat2, lon2) => {
    const toRad = (v) => (v * Math.PI) / 180
    const R = 6371
    const dLat = toRad(lat2 - lat1)
    const dLon = toRad(lon2 - lon1)
    const a =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2)
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
    return R * c
  }

  const activitiesWithDistance = activities.map((activity) => {
    let distance_km = null
    if (
      userLocation?.latitude &&
      userLocation?.longitude &&
      activity.location_latitude &&
      activity.location_longitude
    ) {
      distance_km = haversineKm(
        Number(userLocation.latitude),
        Number(userLocation.longitude),
        Number(activity.location_latitude),
        Number(activity.location_longitude)
      )
    }
    return { ...activity, distance_km }
  })

  const filteredActivities =
    userLocation && viewMode === 'map'
      ? activitiesWithDistance.filter(
          (a) => a.distance_km === null || a.distance_km <= radiusKm
        )
      : activitiesWithDistance

  const getActivityTypeLabel = (type) => {
    const labels = {
      walk: '🚶 Promenade',
      breeding: '💕 Saillie',
      meetup: '👥 Rencontre',
      other: '📅 Autre',
    }
    return labels[type] || type
  }

  return (
    <div className="activities-page">
      <div className="container">
        <div className="page-header">
          <h1>Activités</h1>
          <div className="page-header-actions">
            <div className="view-toggle">
              <button
                className={viewMode === 'list' ? 'active' : ''}
                onClick={() => setViewMode('list')}
              >
                Liste
              </button>
              <button
                className={viewMode === 'map' ? 'active' : ''}
                onClick={() => setViewMode('map')}
              >
                Carte
              </button>
            </div>
            <Link to="/activities/new" className="btn btn-primary">
              + Créer une activité
            </Link>
          </div>
        </div>

        <div className="filters">
          <button
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
          >
            Toutes
          </button>
          <button
            className={filter === 'walk' ? 'active' : ''}
            onClick={() => setFilter('walk')}
          >
            Promenades
          </button>
          <button
            className={filter === 'breeding' ? 'active' : ''}
            onClick={() => setFilter('breeding')}
          >
            Saillies
          </button>
          <button
            className={filter === 'meetup' ? 'active' : ''}
            onClick={() => setFilter('meetup')}
          >
            Rencontres
          </button>
        </div>


        {viewMode === 'map' && userLocation && (
          <div className="proximity-filter">
            <label>
              Rayon de recherche : {radiusKm} km
              <input
                type="range"
                min="5"
                max="200"
                step="5"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
              />
            </label>
          </div>
        )}

        {viewMode === 'map' && (
          <div className="activities-map">
            <MapContainer
              center={
                userLocation
                  ? [userLocation.latitude, userLocation.longitude]
                  : [48.8566, 2.3522]
              }
              zoom={userLocation ? 11 : 5}
              style={{ height: '400px', width: '100%' }}
              scrollWheelZoom={false}
            >
              <TileLayer
                attribution='&copy; OpenStreetMap contributors'
                url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
              />
              {userLocation && (
                <Marker
                  position={[userLocation.latitude, userLocation.longitude]}
                  icon={L.icon({
                    iconUrl:
                      'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
                    iconSize: [25, 41],
                    iconAnchor: [12, 41],
                  })}
                >
                  <Popup>Vous êtes ici</Popup>
                </Marker>
              )}
              {filteredActivities
                .filter((a) => a.location_latitude && a.location_longitude)
                .map((activity) => (
                  <Marker
                    key={activity.id}
                    position={[
                      activity.location_latitude,
                      activity.location_longitude,
                    ]}
                  >
                    <Popup>
                      <strong>{activity.title}</strong>
                      <br />
                      {getActivityTypeLabel(activity.activity_type)}
                      <br />
                      {activity.location_name && (
                        <>
                          {activity.location_name}
                          <br />
                        </>
                      )}
                      {activity.distance_km !== null && (
                        <span>
                          ~ {Math.round(activity.distance_km)} km
                        </span>
                      )}
                    </Popup>
                  </Marker>
                ))}
            </MapContainer>
            {!userLocation && (
              <div className="map-hint">
                Activez votre localisation pour voir les activités près de chez vous.
              </div>
            )}
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">Chargement...</div>
        ) : !myPets.length ? (
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Ajoutez un animal pour utiliser les activités</h2>
            <p>Vous devez créer au moins un profil animal pour organiser ou rejoindre une activité.</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer mon premier animal
            </Link>
          </div>
        ) : !userLocation ? (
          <div className="empty-state">
            <div className="empty-icon">🧭</div>
            <h2>Configurez votre localisation</h2>
            <p>Les activités sont basées sur la proximité. Enregistrez votre localisation pour voir celles proches de vous.</p>
            <Link to="/location" className="btn btn-primary">
              Configurer ma localisation
            </Link>
          </div>
        ) : filteredActivities.length === 0 ? (
          <div className="empty-state">
            <p>Aucune activité disponible</p>
            <Link to="/activities/new" className="btn btn-primary">
              Créer la première activité
            </Link>
          </div>
        ) : (
          <div className="activities-grid">
            {filteredActivities.map((activity) => (
                <div key={activity.id} className="activity-card">
                <div className="activity-header">
                  <h3>{activity.title}</h3>
                  <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
                </div>

                {activity.description && (
                  <p className="activity-description">{activity.description}</p>
                )}

                <div className="activity-info">
                  <div className="info-item">
                    <strong>Date:</strong>{' '}
                    {new Date(activity.activity_date).toLocaleString('fr-FR')}
                  </div>
                  {activity.duration_minutes && (
                    <div className="info-item">
                      <strong>Durée:</strong> {activity.duration_minutes} minutes
                    </div>
                  )}
                  {activity.location_name && (
                    <div className="info-item">
                      <strong>Lieu:</strong> {activity.location_name}
                    </div>
                  )}
                  <div className="info-item">
                    <strong>Participants:</strong> {activity.participants_count || 0} / {activity.max_participants}
                  </div>
                  {activity.distance_km !== null && (
                    <div className="info-item">
                      <strong>Distance:</strong> ~{Math.round(activity.distance_km)} km
                    </div>
                  )}
                </div>

                <div className="activity-owner">
                  <span>Organisé par {activity.owner_first_name} {activity.owner_last_name}</span>
                </div>

                <div className="activity-actions">
                  <Link to={`/activities/${activity.id}`} className="btn btn-outline">
                    Voir détails
                  </Link>
                  {activity.user_id !== user?.id && (
                    <div className="join-section">
                      {petsData?.data && petsData.data.length > 0 && (
                        <select
                          value={selectedPetId || ''}
                          onChange={(e) => setSelectedPetId(Number(e.target.value))}
                          className="pet-select"
                        >
                          <option value="">Sélectionner un animal</option>
                          {petsData.data.map((pet) => (
                            <option key={pet.id} value={pet.id}>
                              {pet.name}
                            </option>
                          ))}
                        </select>
                      )}
                      <button
                        className="btn btn-primary"
                        onClick={() => handleJoin(activity.id)}
                        disabled={joinMutation.isPending || !selectedPetId}
                      >
                        Participer
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

