import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createCaniMeetIcon, createUserIcon } from '@/lib/leafletConfig'
import { useAuthStore } from '@/store/authStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'
import { useActivityActions } from '@/hooks/useActivityActions'
import { debounce } from '@/lib/utils.js'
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
  const [cityFilterInput, setCityFilterInput] = useState('') // État local pour l'input
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()
  
  // Debounce pour la recherche de ville (500ms)
  const debouncedSetCityFilter = useRef(
    debounce((value) => {
      setCityFilter(value)
    }, 500)
  ).current
  
  // Handler pour l'input avec debounce
  const handleCityFilterChange = useCallback((e) => {
    const value = e.target.value.trim() || null
    setCityFilterInput(e.target.value) // Mise à jour immédiate de l'input
    debouncedSetCityFilter(value) // Mise à jour du filtre avec debounce
  }, [debouncedSetCityFilter])
  const { isParticipating: storeIsParticipating } = useActivityParticipationStore()
  
  const { data, isLoading } = useQuery({
    queryKey: ['activities', filter, cityFilter],
    queryFn: () => activityApi.getAll({
      type: filter !== 'all' ? filter : undefined,
      upcoming: 'true',
      city: cityFilter || undefined,
    }),
    staleTime: 5 * 1000, // 5 secondes - activités changent fréquemment
    refetchOnWindowFocus: false, // Géré par realtime SSE
    refetchOnReconnect: true,
    refetchOnMount: false, // Utiliser le cache si disponible (plus rapide)
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 30 * 1000, // 30 secondes - localisation change rarement
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchOnMount: false, // Utiliser le cache si disponible
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', 'my'],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
    staleTime: 10 * 1000, // 10 secondes - pets changent peu
    refetchOnWindowFocus: false, // Géré par realtime
    refetchOnReconnect: true,
    refetchOnMount: false, // Utiliser le cache si disponible
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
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
    
    // Vérifier si l'utilisateur participe déjà
    const isAlreadyParticipating = activity?.participants?.some(
      p => p.user_id === user?.id && p.status === 'accepted'
    )
    if (isAlreadyParticipating) {
      toast.error('Vous participez déjà à cette activité')
      return
    }
    
    joinActivity({ activityId, petId: selectedPetId })
    // Le store Zustand déclenche automatiquement le re-render
    // Ne pas réinitialiser immédiatement pour permettre le feedback visuel
    setTimeout(() => {
      setSelectedPetId(null)
    }, 500)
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
          // Le store Zustand déclenche automatiquement le re-render
          return
        }
      }
      toast.error('Impossible de trouver votre participation')
      return
    }
    
    leaveActivity({ activityId, petId })
    // Le store Zustand déclenche automatiquement le re-render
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
                  value={cityFilterInput}
                  onChange={handleCityFilterChange}
                  placeholder={userLocation?.city || "Entrez une ville"}
                />
                {cityFilterInput && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm city-filter-clear"
                    onClick={() => {
                      setCityFilterInput('')
                      setCityFilter(null)
                    }}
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
          <div className="activities-skeleton">
            {[1, 2, 3].map((i) => (
              <div key={i} className="activity-card-skeleton">
                <div className="skeleton-header">
                  <div className="skeleton-title"></div>
                  <div className="skeleton-badge"></div>
                </div>
                <div className="skeleton-description"></div>
                <div className="skeleton-info">
                  <div className="skeleton-info-item"></div>
                  <div className="skeleton-info-item"></div>
                  <div className="skeleton-info-item"></div>
                </div>
                <div className="skeleton-actions">
                  <div className="skeleton-button"></div>
                  <div className="skeleton-button"></div>
                </div>
              </div>
            ))}
          </div>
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
                  <Link to={`/activities/${activity.id}`} className="btn btn-outline btn-details">
                    <span className="btn-icon">👁️</span>
                    <span>Voir détails</span>
                  </Link>
                  {activity.user_id !== user?.id && (() => {
                    // Utiliser le store pour une mise à jour instantanée
                    const storeParticipation = storeIsParticipating(activity.id)
                    const queryParticipation = activity.participants?.some(
                      p => p.user_id === user?.id && p.status === 'accepted'
                    )
                    // Priorité au store (mise à jour instantanée), puis aux données React Query
                    const isParticipating = storeParticipation || queryParticipation
                    
                    if (isParticipating) {
                      // Afficher le statut de participation avec option d'annulation
                      const participant = activity.participants?.find(
                        p => p.user_id === user?.id && p.status === 'accepted'
                      )
                      // Note: isLeaving est global, donc on l'utilise tel quel
                      return (
                        <div className="participation-status-card">
                          <div className="participation-badge">
                            <span className="badge-icon">✅</span>
                            <span className="badge-text">Vous participez</span>
                            {participant?.pet_name && (
                              <span className="badge-pet-name">avec {participant.pet_name}</span>
                            )}
                          </div>
                          {activity?.conversation_id && (
                            <Link
                              to={`/chat/${activity.conversation_id}?type=activity`}
                              className="btn btn-primary btn-sm btn-chat"
                            >
                              <span className="btn-icon">💬</span>
                              <span>Discuter</span>
                            </Link>
                          )}
                          <button
                            className="btn btn-ghost btn-cancel"
                            onClick={() => handleLeave(activity.id, participant?.pet_id)}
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
                                <span>Annuler</span>
                              </>
                            )}
                          </button>
                        </div>
                      )
                    } else {
                      // Afficher le formulaire pour participer
                      const isFull = activity.participants_count >= activity.max_participants
                      const remainingSpots = activity.max_participants - (activity.participants_count || 0)
                      // Note: isJoining est global, donc on l'utilise tel quel
                      return (
                        <div className="join-section-modern">
                          {!isFull && remainingSpots > 0 && (
                            <div className="spots-remaining">
                              <span className="spots-icon">📍</span>
                              <span className="spots-text">
                                {remainingSpots} place{remainingSpots > 1 ? 's' : ''} disponible{remainingSpots > 1 ? 's' : ''}
                              </span>
                            </div>
                          )}
                          {petsData?.data && petsData.data.length > 0 ? (
                            <>
                              <div className="join-form-wrapper">
                                <label className="join-label">
                                  <span className="label-icon">🐾</span>
                                  <span>Sélectionner votre animal</span>
                                </label>
                                <select
                                  value={selectedPetId || ''}
                                  onChange={(e) => setSelectedPetId(Number(e.target.value))}
                                  className="pet-select-modern"
                                  disabled={isFull || isJoining}
                                >
                                  <option value="">Choisir un animal...</option>
                                  {petsData.data.map((pet) => (
                                    <option key={pet.id} value={pet.id}>
                                      {pet.name}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <button
                                className={`btn btn-primary btn-join ${isFull ? 'btn-disabled' : ''} ${isJoining ? 'processing' : ''}`}
                                onClick={() => handleJoin(activity.id)}
                                disabled={isJoining || !selectedPetId || isFull}
                              >
                                {isJoining ? (
                                  <>
                                    <span className="spinner-small"></span>
                                    <span>Participation...</span>
                                  </>
                                ) : isFull ? (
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
                            </>
                          ) : (
                            <div className="no-pets-notice">
                              <span className="notice-icon">🐾</span>
                              <p>Créez un animal pour participer</p>
                            </div>
                          )}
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

