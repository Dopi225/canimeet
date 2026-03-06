import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { activityApi, petApi, locationApi, walkStatusApi } from '@/services/api'
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createInwoofIcon, createUserIcon, createWalkingNowIcon } from '@/lib/leafletConfig'
import { geocodeCity } from '@/lib/geocoding'
import 'leaflet/dist/leaflet.css'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import ActivityCard from '@/components/ActivityCard/ActivityCard'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useActivityActions } from '@/hooks/useActivityActions'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import { debounce } from '@/lib/utils.js'
import toast from 'react-hot-toast' 
import './Activities.scss'

// Composant pour ajuster automatiquement les bounds de la carte
function MapBounds({ activities, userLocation, activitiesGeocodedCoords }) {
  const map = useMap()
  
  useEffect(() => {
    // CRITIQUE : S'assurer que la carte est initialisée
    if (!map) return
    
    const bounds = []
    
    // Ajouter la position de l'utilisateur si disponible (avec validation des coordonnées)
    if (userLocation?.latitude && userLocation?.longitude) {
      const lat = Number(userLocation.latitude)
      const lon = Number(userLocation.longitude)
      // Vérifier que les coordonnées sont valides
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        bounds.push([lat, lon])
      }
    }
    
    // Ajouter toutes les positions des activités (avec validation)
    activities.forEach(activity => {
      let lat, lon
      
      // PRIORITÉ 1 : Coordonnées GPS directes
      if (activity.location_latitude && activity.location_longitude) {
        lat = Number(activity.location_latitude)
        lon = Number(activity.location_longitude)
      }
      // PRIORITÉ 2 : Coordonnées géocodées (pour activités sans GPS)
      else if (activitiesGeocodedCoords && activitiesGeocodedCoords.has(activity.id)) {
        const geocoded = activitiesGeocodedCoords.get(activity.id)
        lat = Number(geocoded.latitude)
        lon = Number(geocoded.longitude)
      }
      
      // Vérifier que les coordonnées sont valides
      if (lat !== undefined && lon !== undefined && !isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        bounds.push([lat, lon])
      }
    })
    
    if (bounds.length > 0) {
      // Utiliser setTimeout pour s'assurer que la carte est complètement chargée
      setTimeout(() => {
        try {
          // Ajuster la vue pour inclure tous les points avec un padding
          map.fitBounds(bounds, { padding: [50, 50], maxZoom: 13, animate: true })
        } catch {
          // En cas d'erreur, centrer sur le premier point
          if (bounds.length > 0) {
            map.setView(bounds[0], 11, { animate: true })
          }
        }
      }, 100)
    } else if (userLocation?.latitude && userLocation?.longitude) {
      // Si pas d'activités mais position utilisateur, centrer sur l'utilisateur
      const lat = Number(userLocation.latitude)
      const lon = Number(userLocation.longitude)
      if (!isNaN(lat) && !isNaN(lon)) {
        setTimeout(() => {
          map.setView([lat, lon], 11, { animate: true })
        }, 100)
      }
    }
  }, [map, activities, userLocation, activitiesGeocodedCoords])
  
  return null
}

const ACTIVITY_MAX_RADIUS = 200
const ACTIVITY_RADIUS_STEP = 5
const ACTIVITY_SLIDER_TRACK = '#E46A4E'
const ACTIVITY_SLIDER_BG = '#E5E7EB'

const buildActivitySliderStyle = (value) => {
  const clamped = Math.min(Math.max(value, 0), ACTIVITY_MAX_RADIUS)
  const filledPercent = (clamped / ACTIVITY_MAX_RADIUS) * 100
  return {
    background: `linear-gradient(90deg, ${ACTIVITY_SLIDER_TRACK} 0%, ${ACTIVITY_SLIDER_TRACK} ${filledPercent}%, ${ACTIVITY_SLIDER_BG} ${filledPercent}%)`
  }
}

export default function Activities() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const location = useLocation()
  const navigate = useNavigate()
  const { limits, isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['activities', 'activity'])
  
  const [filter, setFilter] = useState('all') // all, walk, breeding, meetup
  const [selectedPetId, setSelectedPetId] = useState(null)
  const [viewMode, setViewMode] = useState('list') // list | map
  const [radiusKm, setRadiusKm] = useState(50)
  const [cityFilter, setCityFilter] = useState(null)
  const [cityFilterInput, setCityFilterInput] = useState('') // État local pour l'input
  const [cityCoordinates, setCityCoordinates] = useState(null) // Coordonnées de la ville de l'utilisateur
  const [activitiesGeocodedCoords, setActivitiesGeocodedCoords] = useState(new Map()) // Cache des coordonnées géocodées pour les activités sans GPS
  const [showWalkingNow, setShowWalkingNow] = useState(true) // Phase 2: Afficher les utilisateurs en balade
  const [pendingAction, setPendingAction] = useState(null)
  const { joinActivity, leaveActivity, isJoining, isLeaving } = useActivityActions()
  
  // 🔥 FIX P2 : Optimiser le debounce de 500ms à 300ms pour meilleure réactivité
  const debouncedSetCityFilter = useRef(
    debounce((value) => {
      setCityFilter(value)
    }, 300)
  ).current

  // Handler pour l'input avec debounce
  const handleCityFilterChange = useCallback((e) => {
    const value = e.target.value.trim() || null
    setCityFilterInput(e.target.value) // Mise à jour immédiate de l'input
    debouncedSetCityFilter(value) // Mise à jour du filtre avec debounce
  }, [debouncedSetCityFilter])

  const sliderMinValue = 0
  const sliderStyle = buildActivitySliderStyle(radiusKm)

  const handleRadiusSliderChange = useCallback((newValue) => {
    const clamped = Math.min(Math.max(newValue, 0), ACTIVITY_MAX_RADIUS)
    setRadiusKm(clamped)
  }, [])
  
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['activities', filter, cityFilter],
    queryFn: () => activityApi.getAll({
      type: filter !== 'all' ? filter : undefined,
      upcoming: 'true',
      city: cityFilter || undefined,
    }),
    // Activités doivent être “instantanées” : en revenant sur la page après une création/suppression,
    // on force un refetch pour éviter d'afficher un cache "encore frais" mais obsolète.
    staleTime: 0,
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre (activités peuvent changer)
    refetchOnReconnect: true,
    refetchOnMount: 'always',
    retry: 2,
    retryDelay: (attemptIndex) => Math.min(1500 * 2 ** attemptIndex, 5000),
    refetchInterval: false,
    gcTime: 5 * 60 * 1000, // Garder en cache 5 minutes
  })

  // Si on arrive depuis une action (delete/cancel/etc.), refetch immédiat une fois,
  // puis on nettoie le state pour éviter les boucles.
  useEffect(() => {
    if (location.state?.forceActivitiesRefetch) {
      refetch().catch(() => {})
      navigate(location.pathname, { replace: true, state: {} })
    }
  }, [location.state, location.pathname, navigate, refetch])

  useEffect(() => {
    if (!isJoining && !isLeaving) {
      setPendingAction(null)
    }
  }, [isJoining, isLeaving])

  const { data: locationData } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 🔥 FIX P2 : 5 minutes (localisation change rarement)
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement
    refetchOnReconnect: false,
    refetchOnMount: false, // Ne pas refetch si déjà en cache
    retry: 1,
    refetchInterval: false,
    gcTime: 10 * 60 * 1000, // Garder en cache 10 minutes
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user,
    staleTime: 2 * 60 * 1000, // 🔥 FIX P2 : 2 minutes (pets changent rarement)
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement
    refetchOnReconnect: false,
    refetchOnMount: false, // Ne pas refetch si déjà en cache
    retry: 1,
    refetchInterval: false,
    gcTime: 5 * 60 * 1000, // Garder en cache 5 minutes
  })

  // Phase 2: Récupérer les statuts "en balade maintenant" pour la carte temps réel
  const { data: walkingNowData } = useQuery({
    queryKey: ['walk-status', 'nearby', { status: 'walking_now', radius: radiusKm }],
    queryFn: () => walkStatusApi.getNearby({ status: 'walking_now', radius: radiusKm, limit: 50 }),
    enabled: !!user && viewMode === 'map' && showWalkingNow,
    staleTime: 0,
    refetchInterval: 30000, // Refetch toutes les 30 secondes pour temps réel
    gcTime: 2 * 60 * 1000,
  })

  const walkingNowStatuses = walkingNowData?.data || []

  const handleJoin = (activityId) => {
    if (!selectedPetId) {
      toast.error('Veuillez sélectionner un animal')
      return
    }
    
    // Vérifier si l'activité est déjà pleine
    const activities = data?.data ?? []
    const activity = activities.find(a => Number(a?.id) === Number(activityId))
    
    // CORRECTION UX : Vérifier qu'on n'est pas le créateur
    if (activity && activity.user_id === user?.id) {
      toast.error('En tant que créateur, vous ne pouvez pas participer à votre propre activité')
      return
    }
    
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
    
    setPendingAction({ type: 'join', activityId })
    joinActivity({ activityId, petId: selectedPetId })
    // Le store Zustand déclenche automatiquement le re-render
    // Ne pas réinitialiser immédiatement pour permettre le feedback visuel
    setTimeout(() => {
      setSelectedPetId(null)
    }, 500)
  }

  const handleLeave = (activityId, petId) => {
    // CORRECTION UX : Vérifier qu'on n'est pas le créateur
    const activities = data?.data ?? []
    const activity = activities.find(a => Number(a?.id) === Number(activityId))
    if (activity && activity.user_id === user?.id) {
      toast.error('En tant que créateur, vous ne pouvez pas vous désinscrire. Supprimez l\'activité si nécessaire.')
      return
    }
    
    if (!petId) {
      // Essayer de trouver le pet depuis les participants
      if (activity) {
        const participant = activity.participants?.find(
          p => p.user_id === user?.id && p.status === 'accepted'
        )
        if (participant) {
          setPendingAction({ type: 'leave', activityId })
          leaveActivity({ activityId, petId: participant.pet_id })
          // Le store Zustand déclenche automatiquement le re-render
          return
        }
      }
      toast.error('Impossible de trouver votre participation')
      return
    }
    
    setPendingAction({ type: 'leave', activityId })
    leaveActivity({ activityId, petId })
    // Le store Zustand déclenche automatiquement le re-render
  }

  const userLocation = locationData?.data
  const myPets = petsData?.data || []
  const hasExactLocation = !!(
    userLocation &&
    userLocation.latitude &&
    userLocation.longitude &&
    userLocation.latitude !== 0 &&
    userLocation.longitude !== 0 &&
    userLocation.address_validated
  )

  const activityCityLabel =
    userLocation?.city?.trim() ||
    userLocation?.region ||
    'Votre secteur'

  const radiusHint = useMemo(() => {
    if (radiusKm <= 15) return 'Très proche : priorité maximale aux activités autour de vous.'
    if (radiusKm <= 50) return 'Équilibré : favorise les activités proches sans exclure les autres.'
    if (radiusKm <= 100) return 'Large : plus d’options, avec une préférence légère pour la proximité.'
    return 'Très large : idéal pour explorer, tout reste visible.'
  }, [radiusKm])

  const filterLabel = useMemo(() => {
    const labels = {
      all: 'toutes les activités',
      walk: 'les promenades',
      breeding: 'les saillies',
      meetup: 'les rencontres',
    }
    return labels[filter] || 'les activités'
  }, [filter])

  // Géocoder la ville de l'utilisateur pour obtenir les coordonnées exactes
  useEffect(() => {
    let cancelled = false

    const fetchCityCoordinates = async () => {
      if (!userLocation) {
        if (!cancelled) setCityCoordinates(null)
        return
      }

      // Si on a déjà les coordonnées GPS de l'utilisateur, les utiliser directement
      if (userLocation.latitude && userLocation.longitude) {
        const lat = Number(userLocation.latitude)
        const lon = Number(userLocation.longitude)
        if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          if (!cancelled) setCityCoordinates({ latitude: lat, longitude: lon })
          return
        }
      }

      // Sinon, si on a la ville mais pas les coordonnées, géocoder la ville
      if (userLocation.city && !userLocation.latitude && !userLocation.longitude) {
        try {
          const coords = await geocodeCity(userLocation.city, userLocation.country || 'FR')
          if (!cancelled) setCityCoordinates({ latitude: coords.latitude, longitude: coords.longitude })
        } catch (error) {
          // En cas d'erreur, ne pas définir de coordonnées (fallback sur Paris)
          const { default: logger } = await import('@/lib/logger')
          logger.warn('Impossible de géocoder la ville:', error)
          if (!cancelled) setCityCoordinates(null)
        }
      } else if (!cancelled) {
        setCityCoordinates(null)
      }
    }

    fetchCityCoordinates()

    return () => {
      cancelled = true
    }
  }, [userLocation])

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
      // Utiliser en priorité la distance fournie par l’API si présente (plus robuste),
      // sinon fallback sur un calcul local (quand GPS activité dispo).
      let distance_km = activity?.distance_km ?? null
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
    let filtered = [...activitiesWithDistance]
    
    // Filtrer par ville si un filtre de ville est défini
    if (cityFilter && cityFilter.trim()) {
      const cityLower = cityFilter.toLowerCase().trim()
      filtered = filtered.filter((a) => {
        // Vérifier si l'activité a une ville dans location_name ou si l'organisateur est dans cette ville
        const locationName = a.location_name?.toLowerCase() || ''
        return locationName.includes(cityLower)
      })
    }

    // Tri par pertinence (distance = signal, jamais barrière)
    const now = Date.now()
    filtered.sort((a, b) => {
      const distA = Number.isFinite(a?.distance_km) ? a.distance_km : null
      const distB = Number.isFinite(b?.distance_km) ? b.distance_km : null

      const withinA = distA !== null ? distA <= radiusKm : false
      const withinB = distB !== null ? distB <= radiusKm : false
      if (withinA !== withinB) return withinA ? -1 : 1

      // Activités à venir d'abord (et plus proches dans le temps)
      const timeA = a?.activity_date ? new Date(a.activity_date).getTime() : null
      const timeB = b?.activity_date ? new Date(b.activity_date).getTime() : null
      const deltaA = timeA ? Math.abs(timeA - now) : Number.POSITIVE_INFINITY
      const deltaB = timeB ? Math.abs(timeB - now) : Number.POSITIVE_INFINITY
      if (deltaA !== deltaB) return deltaA - deltaB

      // Ensuite distance croissante quand dispo
      if (distA === null && distB !== null) return 1
      if (distA !== null && distB === null) return -1
      if (distA !== null && distB !== null && distA !== distB) return distA - distB

      return (a?.id ?? 0) - (b?.id ?? 0)
    })

    return filtered
  }, [activitiesWithDistance, radiusKm, cityFilter])

  // Géocoder les activités sans coordonnées GPS mais avec une ville/adresse
  useEffect(() => {
    const geocodeActivities = async () => {
      const activitiesToGeocode = filteredActivities.filter(activity => {
        // Ne géocoder que les activités sans coordonnées GPS mais avec une ville/adresse
        const hasNoGPS = !activity.location_latitude || !activity.location_longitude
        const hasLocation = activity.location_name || activity.location_address
        const notAlreadyGeocoded = !activitiesGeocodedCoords.has(activity.id)
        return hasNoGPS && hasLocation && notAlreadyGeocoded
      })

      if (activitiesToGeocode.length === 0) return

      // Géocoder chaque activité de manière asynchrone
      const geocodePromises = activitiesToGeocode.map(async (activity) => {
        try {
          // Utiliser location_name en priorité, sinon location_address
          const locationQuery = activity.location_name || activity.location_address
          if (!locationQuery || locationQuery.trim() === '') return null

          const coords = await geocodeCity(locationQuery.trim(), 'FR')
          return {
            activityId: activity.id,
            coordinates: { latitude: coords.latitude, longitude: coords.longitude }
          }
        } catch (error) {
          // En cas d'erreur, ne pas afficher l'activité sur la carte
          const { default: logger } = await import('@/lib/logger')
          logger.warn(`Impossible de géocoder l'activité ${activity.id} (${activity.location_name || activity.location_address}):`, error)
          return null
        }
      })

      const results = await Promise.all(geocodePromises)
      const newCoords = new Map(activitiesGeocodedCoords)
      
      results.forEach(result => {
        if (result) {
          newCoords.set(result.activityId, result.coordinates)
        }
      })

      if (newCoords.size !== activitiesGeocodedCoords.size) {
        setActivitiesGeocodedCoords(newCoords)
      }
    }

    geocodeActivities()
  }, [filteredActivities, activitiesGeocodedCoords])

  const getActivityTypeLabel = (type) => {
    const labels = {
      walk: '🚶 Promenade',
      breeding: '💕 Saillie',
      meetup: '👥 Rencontre',
      other: '📅 Autre',
    }
    return labels[type] || type
  }

  // AUDIT 2025 : Activer la virtualisation pour les grandes listes (> 20 items)
  const useVirtualization = filteredActivities.length > 20
  // Calculer la hauteur de la liste (viewport - header - filters - padding)
  const listHeight = useMemo(() => {
    // Hauteur approximative : viewport height - éléments fixes
    // Header: ~80px, Filters: ~60px, Padding: ~40px
    if (typeof window !== 'undefined') {
      return Math.max(400, window.innerHeight - 180)
    }
    return 600 // Fallback pour SSR
  }, [])

  return (
    <div className="activities-page">
      <div className="container">
        <div className="page-header">
          <div className="page-header-main">
            <h1>Activités</h1>
            <p className="page-subtitle">
              Organisez ou rejoignez des promenades et rencontres près de chez vous.
              Basculez entre la liste et la carte pour repérer les sorties qui vous intéressent.
            </p>
          </div>
          <div className="page-header-actions">
            {activePetId && (
              <Tooltip content="Ce chien est utilisé par défaut pour vos actions (participation, interactions).">
                <div className="active-pet-context">
                  <ActivePetBadge variant="header" showLabel={false} />
                  <span className="active-pet-hint">Chien actif pour vos actions</span>
                </div>
              </Tooltip>
            )}
            <div className="view-toggle">
              <button
                className={viewMode === 'list' ? 'active' : ''}
                onClick={() => setViewMode('list')}
                title="Voir la liste des activités"
              >
                Liste
              </button>
              <button
                className={viewMode === 'map' ? 'active' : ''}
                onClick={() => setViewMode('map')}
                title="Voir les activités sur la carte"
              >
                Carte
              </button>
            </div>
            <span className="view-toggle-hint">Bascule pour comparer en un coup d’œil.</span>
            {!isPremium && limits && (() => {
              const isWeekly = limits.activities_limit_period === 'week'
              const currentCount = isWeekly
                ? (limits.current?.weekly?.activities_created ?? 0)
                : (limits.current?.monthly?.activities_created ?? 0)
              const maxLimit = isWeekly
                ? (limits.limits?.activities_created_per_week ?? 1)
                : (limits.limits?.activities_created_per_month ?? 1)
              const hasReachedLimit = maxLimit !== -1 && currentCount >= maxLimit
              
              if (hasReachedLimit) {
                return (
                  <button
                    className="btn btn-primary"
                    onClick={() => setUpgradeModal({
                      error: {
                        message: isWeekly
                          ? 'Limite hebdomadaire atteinte. Revenez la semaine prochaine pour créer une nouvelle activité.'
                          : 'Limite mensuelle d\'activités atteinte.',
                        upgrade_message: 'Premium augmente cette limite et vous donne plus de liberté pour organiser des sorties.',
                      },
                      upgradeAction: 'upgrade_to_premium',
                    })}
                  >
                    + Créer une activité (Limite atteinte)
                  </button>
                )
              }
              
              const restantes = maxLimit - currentCount
              const periodLabel = isWeekly ? ' cette semaine' : ''
              return (
                <Link to="/activities/new" className="btn btn-primary">
                  + Créer une activité ({restantes} restante{restantes > 1 ? 's' : ''}{periodLabel})
                </Link>
              )
            })()}
            {isPremium && (
              <Link to="/activities/new" className="btn btn-primary">
                + Créer une activité
              </Link>
            )}
          </div>
        </div>

        <ContextualHelp
          title="Chien actif"
          content="Les actions (participation, likes, etc.) utilisent le chien actif. Vérifiez-le avant d’agir."
          icon="⭐"
          variant="tip"
        />

        <div className="activities-status-summary">
          <div className="status-card">
            <span className="status-label">Ville actuelle</span>
            <strong>{activityCityLabel}</strong>
            <span className="status-hint">Utilisée pour mieux classer les activités</span>
          </div>
          {/* <div className="status-card">
            <span className="status-label">Proximité</span>
            <strong>{radiusKm} km</strong>
            <span className="status-hint">
              Préférence de tri : les activités proches remontent en premier.
            </span>
          </div> */}
          <div className="status-card">
            <span className="status-label">Statut</span>
            <span className={`status-pill ${isPremium ? 'status-pill--premium' : 'status-pill--free'}`}>
              {isPremium ? 'Premium' : 'Free'}
            </span>
            <span className="status-hint">
              {isPremium
                ? 'Plus de liberté pour organiser des activités + options avancées'
                : 'Essentiel pour organiser et rejoindre des activités'}
            </span>
          </div>
        </div>

        <div className="filters">
          <span className="filters-label">Filtrer par type d’activité</span>
          <button
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
            title="Afficher toutes les activités"
          >
            Toutes
          </button>
          <button
            className={filter === 'walk' ? 'active' : ''}
            onClick={() => setFilter('walk')}
            title="Afficher les promenades"
          >
            Promenades
          </button>
          <button
            className={filter === 'breeding' ? 'active' : ''}
            onClick={() => setFilter('breeding')}
            title="Afficher les saillies"
          >
            Saillies
          </button>
          <button
            className={filter === 'meetup' ? 'active' : ''}
            onClick={() => setFilter('meetup')}
            title="Afficher les rencontres"
          >
            Rencontres
          </button>
        </div>
        <p className="filters-hint">
          Utilisez ces filtres pour afficher rapidement le bon type de sortie.
        </p>

        <div className="radius-control">
          <div className="radius-control-header">
            <span>Priorité de proximité</span>
            <strong>{radiusKm} km</strong>
          </div>
          <input
            type="range"
            min={sliderMinValue}
            max={ACTIVITY_MAX_RADIUS}
            step={ACTIVITY_RADIUS_STEP}
            value={radiusKm}
            onChange={(e) => handleRadiusSliderChange(Number(e.target.value))}
            style={sliderStyle}
            aria-label="Priorité de proximité"
          />
          <p className="radius-control-hint">
            Ajustez la valeur pour prioriser les activités proches, tout en gardant les autres visibles.
          </p>
          <p className="radius-control-hint radius-control-hint--dynamic">
            {radiusHint}
          </p>
        </div>

        {/* Phase 2: Toggle pour afficher les utilisateurs en balade */}
        {viewMode === 'map' && (
          <div className="walking-now-toggle">
            <label className="toggle-label">
              <input
                type="checkbox"
                checked={showWalkingNow}
                onChange={(e) => setShowWalkingNow(e.target.checked)}
              />
              <span>🚶 Afficher qui est en balade maintenant</span>
            </label>
            {showWalkingNow && walkingNowStatuses.length > 0 && (
              <span className="walking-count">{walkingNowStatuses.length} en balade</span>
            )}
            <span className="walking-now-hint">
              Active les marqueurs en temps réel autour de vous.
            </span>
          </div>
        )}

        {viewMode === 'map' && (
          <div className="map-filters">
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
              <h3>Affinez votre localisation</h3>
              <p>Vous pouvez compléter votre localisation pour améliorer la pertinence et l’affichage sur la carte.</p>
              <Link to="/location" className="btn btn-primary">
                Mettre à jour ma localisation
              </Link>
            </div>
          </div>
        )}

        {viewMode === 'map' && (
          <div className="activities-map">
            <MapContainer
              key={`map-${filteredActivities.length}-${cityCoordinates?.latitude || userLocation?.latitude || 'no-loc'}`}
              center={(() => {
                // PRIORITÉ 1 : Utiliser les coordonnées de la ville géocodée (plus précises)
                if (cityCoordinates?.latitude && cityCoordinates?.longitude) {
                  const lat = Number(cityCoordinates.latitude)
                  const lon = Number(cityCoordinates.longitude)
                  if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
                    return [lat, lon] // Leaflet utilise [latitude, longitude]
                  }
                }
                // PRIORITÉ 2 : Utiliser les coordonnées GPS directes de l'utilisateur
                if (userLocation?.latitude && userLocation?.longitude) {
                  const lat = Number(userLocation.latitude)
                  const lon = Number(userLocation.longitude)
                  if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
                    return [lat, lon] // Leaflet utilise [latitude, longitude]
                  }
                }
                // PRIORITÉ 3 : Utiliser la première activité valide (avec GPS ou géocodée)
                const firstActivity = filteredActivities.find(a => {
                  if (a.location_latitude && a.location_longitude) return true
                  return activitiesGeocodedCoords.has(a.id)
                })
                if (firstActivity) {
                  let lat, lon
                  if (firstActivity.location_latitude && firstActivity.location_longitude) {
                    lat = Number(firstActivity.location_latitude)
                    lon = Number(firstActivity.location_longitude)
                  } else {
                    const geocoded = activitiesGeocodedCoords.get(firstActivity.id)
                    if (geocoded) {
                      lat = Number(geocoded.latitude)
                      lon = Number(geocoded.longitude)
                    }
                  }
                  if (lat !== undefined && lon !== undefined && !isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
                    return [lat, lon] // Leaflet utilise [latitude, longitude]
                  }
                }
                // Fallback : Paris
                return [48.8566, 2.3522] // [latitude, longitude] - Paris, France
              })()}
              zoom={cityCoordinates || userLocation ? 11 : filteredActivities.length > 0 ? 10 : 5}
              style={{ height: '400px', width: '100%', borderRadius: '12px' }}
              {...defaultMapOptions}
            >
              <TileLayer
                url={osmTileUrl}
                {...tileLayerOptions}
                errorTileUrl="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect fill='%23ddd' width='256' height='256'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999'%3ETuile non disponible%3C/text%3E%3C/svg%3E"
              />
              <MapBounds 
                activities={filteredActivities.filter(a => {
                  // Inclure les activités avec coordonnées GPS
                  if (a.location_latitude && a.location_longitude) {
                    const lat = Number(a.location_latitude)
                    const lon = Number(a.location_longitude)
                    return !isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
                  }
                  // Inclure aussi les activités géocodées
                  const geocoded = activitiesGeocodedCoords.get(a.id)
                  if (geocoded) {
                    const lat = Number(geocoded.latitude)
                    const lon = Number(geocoded.longitude)
                    return !isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180
                  }
                  return false
                })} 
                userLocation={cityCoordinates || userLocation}
                activitiesGeocodedCoords={activitiesGeocodedCoords}
              />
              {(() => {
                // Afficher le marqueur utilisateur avec les coordonnées de la ville ou de l'utilisateur
                const userCoords = cityCoordinates || (userLocation?.latitude && userLocation?.longitude ? {
                  latitude: Number(userLocation.latitude),
                  longitude: Number(userLocation.longitude)
                } : null)
                
                if (userCoords) {
                  const lat = Number(userCoords.latitude)
                  const lon = Number(userCoords.longitude)
                  if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
                    return (
                      <Marker
                        position={[lat, lon]} // Leaflet utilise [latitude, longitude]
                        icon={createUserIcon()}
                      >
                        <Popup>
                          <strong>Vous êtes ici</strong>
                          {userLocation?.city && (
                            <>
                              <br />
                              {userLocation.city}
                            </>
                          )}
                        </Popup>
                      </Marker>
                    )
                  }
                }
                return null
              })()}
              {filteredActivities
                .map((activity) => {
                  let lat = null
                  let lon = null
                  
                  // PRIORITÉ 1 : Coordonnées GPS directes
                  if (activity.location_latitude && activity.location_longitude) {
                    lat = Number(activity.location_latitude)
                    lon = Number(activity.location_longitude)
                  }
                  // PRIORITÉ 2 : Coordonnées géocodées (pour activités sans GPS)
                  else {
                    const geocoded = activitiesGeocodedCoords.get(activity.id)
                    if (geocoded) {
                      lat = Number(geocoded.latitude)
                      lon = Number(geocoded.longitude)
                    }
                  }

                  // Validation des coordonnées
                  if (lat === null || lon === null || isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                    return null
                  }

                  return (
                    <Marker
                      key={activity.id}
                      position={[lat, lon]} // Leaflet utilise [latitude, longitude] - NE PAS INVERSER
                      icon={createInwoofIcon('#E46A4E')}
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
                        {activity.location_address && !activity.location_latitude && (
                          <>
                            <small>{activity.location_address}</small>
                            <br />
                          </>
                        )}
                        {!activity.location_latitude && (
                          <small style={{ fontStyle: 'italic', color: '#666' }}>
                            📍 Position approximative (géocodée)
                          </small>
                        )}
                        {hasExactLocation && activity.distance_km !== null && (
                          <>
                            <br />
                            <span>~ {Math.round(activity.distance_km)} km</span>
                          </>
                        )}
                      </Popup>
                    </Marker>
                  )
                })
                .filter(Boolean) // Filtrer les null si validation échoue
              }
              {/* Phase 2: Marqueurs pour les utilisateurs en balade maintenant */}
              {showWalkingNow && walkingNowStatuses.map((status) => {
                let lat = null
                let lon = null
                
                // Utiliser la position GPS du statut si disponible
                if (status.location_latitude && status.location_longitude) {
                  lat = Number(status.location_latitude)
                  lon = Number(status.location_longitude)
                }
                
                // Validation des coordonnées
                if (lat === null || lon === null || isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                  return null
                }

                return (
                  <Marker
                    key={`walking-${status.user_id}-${status.pet_id}`}
                    position={[lat, lon]}
                    icon={createWalkingNowIcon()}
                  >
                    <Popup>
                      <strong>🚶 {status.pet_name}</strong>
                      <br />
                      <small>{status.first_name} {status.last_name}</small>
                      {status.distance_km && (
                        <>
                          <br />
                          <span>~{status.distance_km} km</span>
                        </>
                      )}
                      {status.start_time && (
                        <>
                          <br />
                          <small style={{ color: '#666' }}>
                            En balade depuis {new Date(status.start_time).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </small>
                        </>
                      )}
                    </Popup>
                  </Marker>
                )
              }).filter(Boolean)}
            </MapContainer>
            {!userLocation && (
              <div className="map-hint">
                Activez votre localisation pour mieux classer les activités et les afficher sur la carte.
              </div>
            )}
            {userLocation && !userLocation.address_validated && (
              <div className="map-hint">
                Complétez votre localisation pour améliorer la précision sur la carte.
              </div>
            )}
          </div>
        )}

        {isFetching && !isLoading && (
          <div className="refreshing-indicator">
            <LightLoader size="small" variant="inline" text="Mise à jour des activités..." />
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
            <div className="loading-hint">
              <LightLoader size="small" variant="inline" text="Chargement des activités..." />
            </div>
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
        ) : filteredActivities.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">📍</div>
            <h2>Aucune activité disponible</h2>
            <p>Pour l’instant, aucune activité ne correspond à {filterLabel}.</p>
            {cityFilter && (
              <p className="empty-micro-copy">Filtre ville actif : “{cityFilterInput || cityFilter}”.</p>
            )}
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 Astuce : créer une activité est le moyen le plus simple de lancer une rencontre autour d’une balade.
            </p>
            <Link to="/activities/new" className="btn btn-primary">
              Créer une activité
            </Link>
          </div>
        ) : useVirtualization ? (
          // AUDIT 2025 : Liste virtualisée pour performance
          <VirtualizedList
            items={filteredActivities}
            itemHeight={280}
            height={listHeight}
            renderItem={({ item: activity, style }) => (
              <div style={style} className="activity-card-wrapper">
                <ActivityCard
                  key={activity.id}
                  activity={activity}
                  onJoin={handleJoin}
                  onLeave={handleLeave}
                  isJoining={isJoining}
                  isLeaving={isLeaving}
                  pendingAction={pendingAction}
                  user={user}
                  myPets={petsData?.data || []}
                  getActivityTypeLabel={getActivityTypeLabel}
                  showExactDistance={hasExactLocation}
                />
              </div>
            )}
          />
        ) : (
          <div className="activities-grid">
            {filteredActivities.map((activity) => (
              <ActivityCard
                key={activity.id}
                activity={activity}
                onJoin={handleJoin}
                onLeave={handleLeave}
                isJoining={isJoining}
                isLeaving={isLeaving}
                pendingAction={pendingAction}
                user={user}
                myPets={petsData?.data || []}
                getActivityTypeLabel={getActivityTypeLabel}
                showExactDistance={hasExactLocation}
              />
            ))}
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

