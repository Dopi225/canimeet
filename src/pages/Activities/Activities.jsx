import { useState, useEffect, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createCaniMeetIcon, createUserIcon } from '@/lib/leafletConfig'
import { useAuthStore } from '@/store/authStore'
import { useActivityActions } from '@/hooks/useActivityActions'
import toast from 'react-hot-toast'
import './Activities.scss'

// Composant pour ajuster automatiquement les bounds de la carte
function MapBounds({ activities, userLocation }) {
  const map = useMap()
  
  useEffect(() => {
    if (activities.length === 0) return
    
    const bounds = []
    
    // Ajouter la position de l'utilisateur si disponible
    if (userLocation?.latitude && userLocation?.longitude) {
      bounds.push([userLocation.latitude, userLocation.longitude])
    }
    
    // Ajouter toutes les positions des activités
    activities.forEach(activity => {
      if (activity.location_latitude && activity.location_longitude) {
        bounds.push([activity.location_latitude, activity.location_longitude])
      }
    })
    
    if (bounds.length > 0) {
      // Ajuster la vue pour inclure tous les points avec un padding
      map.fitBounds(bounds, { padding: [50, 50], maxZoom: 13 })
    }
  }, [map, activities, userLocation])
  
  return null
}

export default function Activities() {
  const { user } = useAuthStore()
  const [filter, setFilter] = useState('all') // all, walk, breeding, meetup
  const [selectedPetId, setSelectedPetId] = useState(null)
  const [viewMode, setViewMode] = useState('list') // list | map
  const [radiusKm, setRadiusKm] = useState(50)
  const [cityFilter, setCityFilter] = useState(null)
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()

  // Désactiver le polling si SSE est connecté
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  
  const { data, isLoading } = useQuery({
    queryKey: ['activities', filter, cityFilter],
    queryFn: () => activityApi.getAll({ 
      type: filter !== 'all' ? filter : undefined,
      upcoming: 'true',
      city: cityFilter || undefined
    }),
    refetchInterval: !isRealtimeConnected ? 10000 : false, // Polling seulement si SSE non connecté
    refetchOnWindowFocus: !isRealtimeConnected, // Rafraîchir au focus seulement si pas SSE
    refetchOnMount: 'always', // Toujours refetch pour temps réel
    staleTime: 0, // Données immédiatement périmées pour permettre temps réel
    gcTime: 60000, // Garder en cache 60s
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

  const handleJoin = (activityId) => {
    if (!selectedPetId) {
      toast.error('Veuillez sélectionner un animal')
      return
    }
    
    // Vérifier si l'activité est déjà pleine
    const activities = data?.data ?? []
    const activity = activities.find(a => a.id === activityId)
    if (activity && activity.participants_count >= activity.max_participants) {
      toast.error('Cette activité est déjà complète')
      return
    }
    
    joinActivity({ activityId, petId: selectedPetId })
    setSelectedPetId(null) // Réinitialiser la sélection après l'action
  }

  const handleLeave = (activityId, petId) => {
    if (!petId) {
      // Essayer de trouver le pet depuis les participants
      const activities = data?.data ?? []
      const activity = activities.find(a => a.id === activityId)
      if (activity) {
        const participant = activity.participants?.find(
          p => p.user_id === user?.id && p.status === 'accepted'
        )
        if (participant) {
          leaveActivity({ activityId, petId: participant.pet_id })
          return
        }
      }
      toast.error('Impossible de trouver votre participation')
      return
    }
    
    leaveActivity({ activityId, petId })
  }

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

  const activitiesWithDistance = useMemo(() => {
    const activities = data?.data ?? []
    return activities.map((activity) => {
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
  }, [data, userLocation])

  // Filtrer les activités selon les critères
  const filteredActivities = useMemo(() => {
    let filtered = activitiesWithDistance
    
    // Filtrer par distance si l'adresse est validée ET qu'on est en mode carte
    if (userLocation && userLocation.address_validated && viewMode === 'map') {
      filtered = filtered.filter(
        (a) => a.distance_km === null || a.distance_km <= radiusKm
      )
    }
    
    // Filtrer par ville si un filtre de ville est défini
    if (cityFilter && cityFilter.trim()) {
      const cityLower = cityFilter.toLowerCase().trim()
      filtered = filtered.filter((a) => {
        // Vérifier si l'activité a une ville dans location_name ou si l'organisateur est dans cette ville
        const locationName = a.location_name?.toLowerCase() || ''
        return locationName.includes(cityLower)
      })
    }
    
    return filtered
  }, [activitiesWithDistance, userLocation, viewMode, radiusKm, cityFilter])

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


        {viewMode === 'map' && (
          <div className="map-filters">
            {userLocation && userLocation.address_validated && (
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
            <div className="city-filter-section">
              <label className="city-filter-label">Filtrer par ville (optionnel)</label>
              <div className="city-filter-input-group">
                <input
                  type="text"
                  className="city-filter-input"
                  value={cityFilter || ''}
                  onChange={(e) => {
                    const value = e.target.value.trim() || null
                    setCityFilter(value)
                  }}
                  placeholder={userLocation?.city || "Entrez une ville"}
                />
                {cityFilter && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm city-filter-clear"
                    onClick={() => setCityFilter(null)}
                    title="Effacer le filtre"
                  >
                    ×
                  </button>
                )}
              </div>
              <p className="city-filter-hint">
                Laissez vide pour voir toutes les activités, ou entrez une ville pour filtrer
              </p>
            </div>
          </div>
        )}

        {viewMode === 'map' && userLocation && !userLocation.address_validated && (
          <div className="address-validation-warning">
            <div className="warning-icon">📍</div>
            <div className="warning-content">
              <h3>Validez votre adresse pour voir les activités proches</h3>
              <p>Pour afficher les activités filtrées par proximité, veuillez valider votre adresse de localisation.</p>
              <Link to="/location" className="btn btn-primary">
                Valider mon adresse
              </Link>
            </div>
          </div>
        )}

        {viewMode === 'map' && (
          <div className="activities-map">
            <MapContainer
              center={
                userLocation
                  ? [userLocation.latitude, userLocation.longitude]
                  : filteredActivities.length > 0 && filteredActivities[0].location_latitude
                  ? [filteredActivities[0].location_latitude, filteredActivities[0].location_longitude]
                  : [48.8566, 2.3522]
              }
              zoom={userLocation ? 11 : filteredActivities.length > 0 ? 10 : 5}
              style={{ height: '400px', width: '100%', borderRadius: '12px' }}
              {...defaultMapOptions}
            >
              <TileLayer
                url={osmTileUrl}
                {...tileLayerOptions}
              />
              <MapBounds activities={filteredActivities.filter(a => a.location_latitude && a.location_longitude)} userLocation={userLocation} />
              {userLocation && (
                <Marker
                  position={[userLocation.latitude, userLocation.longitude]}
                  icon={createUserIcon()}
                >
                  <Popup>
                    <strong>Vous êtes ici</strong>
                    {userLocation.city && (
                      <>
                        <br />
                        {userLocation.city}
                      </>
                    )}
                  </Popup>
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
                    icon={createCaniMeetIcon('#FF6B35')}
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
            {userLocation && !userLocation.address_validated && (
              <div className="map-hint">
                Validez votre adresse pour filtrer les activités par proximité.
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
        ) : !userLocation.address_validated ? (
          <div className="empty-state">
            <div className="empty-icon">📍</div>
            <h2>Validez votre adresse</h2>
            <p>Pour voir les activités filtrées par proximité, veuillez valider votre adresse de localisation.</p>
            <Link to="/location" className="btn btn-primary">
              Valider mon adresse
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
                  {activity.user_id !== user?.id && (() => {
                    const isParticipating = activity.participants?.some(
                      p => p.user_id === user?.id && p.status === 'accepted'
                    )
                    
                    if (isParticipating) {
                      // Afficher le bouton pour annuler la participation
                      const participant = activity.participants?.find(
                        p => p.user_id === user?.id && p.status === 'accepted'
                      )
                      return (
                        <button
                          className="btn btn-ghost"
                          onClick={() => handleLeave(activity.id, participant?.pet_id)}
                          disabled={isLeaving}
                        >
                          {isLeaving ? 'Annulation...' : 'Annuler participation'}
                        </button>
                      )
                    } else {
                      // Afficher le formulaire pour participer
                      return (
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
                            disabled={isJoining || !selectedPetId || activity.participants_count >= activity.max_participants}
                          >
                            {isJoining ? 'Participation...' : activity.participants_count >= activity.max_participants ? 'Complet' : 'Participer'}
                          </button>
                        </div>
                      )
                    }
                  })()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

