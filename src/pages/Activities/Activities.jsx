import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { createPortal } from 'react-dom'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import L from 'leaflet'
import { MapContainer, TileLayer, Marker, Popup, useMap, GeoJSON, Circle, useMapEvents } from 'react-leaflet'
import {
  defaultMapOptions,
  tileLayerOptions,
  osmTileUrl,
  osmTileUrlFallback,
  createInwoofIcon,
  createUserIcon,
} from '@/lib/leafletConfig'
import { geocodeCity } from '@/lib/geocoding'
import { fetchDogSpotsByBbox, SPOTS_MIN_ZOOM, isOverpassInCooldown } from '@/lib/overpassDogSpots'
import { isSlowOrSaveData } from '@/lib/networkUtils'
import { getNetworkQuality } from '@/lib/queryCacheConfigSlowNetwork'
import 'leaflet/dist/leaflet.css'
import VirtualizedList from '@/components/VirtualizedList/VirtualizedList'
import ActivityCard from '@/components/ActivityCard/ActivityCard'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useNetworkStore } from '@/store/networkStore'
import { useActivityActions } from '@/hooks/useActivityActions'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import LocationPrecisionBanner from '@/pages/Activities/components/LocationPrecisionBanner'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import { debounce } from '@/lib/utils.js'
import toast from 'react-hot-toast' 
import './Activities.scss'

// Composant pour ajuster automatiquement les bounds de la carte
function MapBounds({ activities, userLocation, activitiesGeocodedCoords }) {
  const map = useMap()
  const lastViewSignatureRef = useRef(null)

  useEffect(() => {
    if (!map) return

    const bounds = []

    if (userLocation?.latitude && userLocation?.longitude) {
      const lat = Number(userLocation.latitude)
      const lon = Number(userLocation.longitude)
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        bounds.push([lat, lon])
      }
    }

    activities.forEach((activity) => {
      let lat
      let lon

      if (activity.location_latitude && activity.location_longitude) {
        lat = Number(activity.location_latitude)
        lon = Number(activity.location_longitude)
      } else if (activitiesGeocodedCoords && activitiesGeocodedCoords.has(activity.id)) {
        const geocoded = activitiesGeocodedCoords.get(activity.id)
        lat = Number(geocoded.latitude)
        lon = Number(geocoded.longitude)
      }

      if (
        lat !== undefined &&
        lon !== undefined &&
        !isNaN(lat) &&
        !isNaN(lon) &&
        lat >= -90 &&
        lat <= 90 &&
        lon >= -180 &&
        lon <= 180
      ) {
        bounds.push([lat, lon])
      }
    })

    const userLat = Number(userLocation?.latitude)
    const userLon = Number(userLocation?.longitude)
    const hasValidUserCoords =
      !isNaN(userLat) &&
      !isNaN(userLon) &&
      userLat >= -90 &&
      userLat <= 90 &&
      userLon >= -180 &&
      userLon <= 180
    const boundsSignature =
      bounds.length > 0
        ? bounds
            .map(([lat, lon]) => `${Number(lat).toFixed(4)},${Number(lon).toFixed(4)}`)
            .sort()
            .join('|')
        : null
    const nextViewSignature =
      bounds.length > 0
        ? `fit:${boundsSignature}`
        : hasValidUserCoords
          ? `center:${userLat.toFixed(4)},${userLon.toFixed(4)}`
          : null

    let cancelled = false
    const timerId = setTimeout(() => {
      map.whenReady(() => {
        if (cancelled) return
        const el = map.getContainer?.()
        if (!el || !el.isConnected) return
        if (!nextViewSignature) return
        if (lastViewSignatureRef.current === nextViewSignature) return

        const applyView = () => {
          if (cancelled) return
          try {
            if (bounds.length > 0) {
              // animate: false évite _tryAnimatedPan sur panes pas encore prêts (erreur _leaflet_pos)
              map.fitBounds(bounds, { padding: [50, 50], maxZoom: 13, animate: false })
              lastViewSignatureRef.current = nextViewSignature
            } else if (hasValidUserCoords) {
              map.setView([userLat, userLon], 11, { animate: false })
              lastViewSignatureRef.current = nextViewSignature
            }
          } catch {
            try {
              if (bounds.length > 0) {
                map.setView(bounds[0], 11, { animate: false })
                lastViewSignatureRef.current = nextViewSignature
              }
            } catch {
              /* ignore */
            }
          }
        }

        applyView()
        requestAnimationFrame(() => {
          if (cancelled) return
          try {
            map.invalidateSize({ pan: false, animate: false })
          } catch {
            /* ignore */
          }
        })
      })
    }, 150)

    return () => {
      cancelled = true
      clearTimeout(timerId)
    }
  }, [map, activities, userLocation, activitiesGeocodedCoords])

  return null
}

function MapViewportLifecycle() {
  const map = useMap()
  const resizeDebounceRef = useRef(null)

  useEffect(() => {
    if (!map) return

    const refreshMapSize = () => {
      requestAnimationFrame(() => {
        try {
          map.invalidateSize({ pan: false, animate: false })
        } catch {
          /* ignore */
        }
      })
    }

    const scheduleResizeInvalidate = () => {
      if (resizeDebounceRef.current) clearTimeout(resizeDebounceRef.current)
      resizeDebounceRef.current = setTimeout(() => {
        resizeDebounceRef.current = null
        refreshMapSize()
      }, 160)
    }

    const onResize = () => scheduleResizeInvalidate()
    const onPageShow = () => refreshMapSize()
    const onVisibility = () => {
      if (document.visibilityState === 'visible') refreshMapSize()
    }

    window.addEventListener('resize', onResize)
    window.addEventListener('pageshow', onPageShow)
    document.addEventListener('visibilitychange', onVisibility)

    const timerId = setTimeout(refreshMapSize, 120)

    return () => {
      clearTimeout(timerId)
      if (resizeDebounceRef.current) clearTimeout(resizeDebounceRef.current)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pageshow', onPageShow)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [map])

  return null
}

function ResilientTileLayer({ isSlowNetwork }) {
  const [tileUrl, setTileUrl] = useState(osmTileUrl)
  const hasSwitchedRef = useRef(false)

  return (
    <TileLayer
      url={tileUrl}
      {...tileLayerOptions}
      updateWhenIdle={Boolean(isSlowNetwork)}
      eventHandlers={{
        tileerror: () => {
          if (hasSwitchedRef.current) return
          hasSwitchedRef.current = true
          setTileUrl(osmTileUrlFallback)
        },
      }}
      errorTileUrl="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='256' height='256'%3E%3Crect fill='%23ddd' width='256' height='256'/%3E%3Ctext x='50%25' y='50%25' text-anchor='middle' dy='.3em' fill='%23999'%3ETuile non disponible%3C/text%3E%3C/svg%3E"
    />
  )
}

function spotTypeLabel(category) {
  const m = {
    dog_park: 'Espace canin',
    park: 'Parc',
    nature: 'Nature',
    beach: 'Plage',
    trail: 'Chemin',
    spot: 'Lieu',
  }
  return m[category] || 'Lieu'
}

const MAP_SPOT_POPUP_HINT =
  'Repéré sur la carte communautaire — un bon prétexte pour une sortie avec ton compagnon.'

const SPOT_SHEET_MQ = '(max-width: 699px)'

const SPOT_POPUP_LEAFLET_OPTS = {
  maxWidth: 360,
  minWidth: 280,
  autoPan: true,
  autoPanPadding: [24, 24],
  autoPanPaddingTopLeft: [24, 24],
  autoPanPaddingBottomRight: [24, 24],
  keepInView: true,
  className: 'map-spot-popup--leaflet',
}

function useNarrowSpotSheet() {
  const [narrow, setNarrow] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia(SPOT_SHEET_MQ).matches : false
  )
  useEffect(() => {
    const mq = window.matchMedia(SPOT_SHEET_MQ)
    const onChange = () => setNarrow(mq.matches)
    onChange()
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])
  return narrow
}

function MapSpotPopupContent({ name, category, lat, lng, onCreateAtSpot, variant = 'popup' }) {
  const title = name || spotTypeLabel(category)
  const typeLabel = spotTypeLabel(category)
  const rootClass = variant === 'sheet' ? 'map-spot-popup map-spot-popup--sheet' : 'map-spot-popup'
  return (
    <div className={rootClass}>
      <span className="map-spot-popup__badge">{typeLabel}</span>
      <h3
        className="map-spot-popup__title"
        id={variant === 'sheet' ? 'map-spot-sheet-title' : undefined}
      >
        {title}
      </h3>
      <p className="map-spot-popup__hint">{MAP_SPOT_POPUP_HINT}</p>
      {onCreateAtSpot && (
        <button
          type="button"
          className="map-spot-popup__cta"
          onClick={() =>
            onCreateAtSpot({
              lat,
              lng,
              name,
              category,
            })
          }
        >
          Organiser une sortie ici
        </button>
      )}
    </div>
  )
}

/** Popup DOM pour GeoJSON (évite innerHTML avec noms OSM non fiables). */
function bindPolygonSpotPopup(layer, feature, onCreateAtSpot) {
  const category = feature?.properties?.category ?? null
  const name = feature?.properties?.name ?? null

  const root = document.createElement('div')
  root.className = 'map-spot-popup'

  const badgeEl = document.createElement('span')
  badgeEl.className = 'map-spot-popup__badge'
  badgeEl.textContent = spotTypeLabel(category)

  const titleEl = document.createElement('h3')
  titleEl.className = 'map-spot-popup__title'
  titleEl.textContent = name || spotTypeLabel(category)

  const hintEl = document.createElement('p')
  hintEl.className = 'map-spot-popup__hint'
  hintEl.textContent = MAP_SPOT_POPUP_HINT

  root.appendChild(badgeEl)
  root.appendChild(titleEl)
  root.appendChild(hintEl)

  if (onCreateAtSpot) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'map-spot-popup__cta'
    btn.textContent = 'Organiser une sortie ici'
    btn.addEventListener('click', () => {
      let lat
      let lng
      const b = layer.getBounds?.()
      if (b?.getCenter) {
        const c = b.getCenter()
        lat = c.lat
        lng = c.lng
      }
      if (lat == null || lng == null) return
      layer.closePopup?.()
      onCreateAtSpot({ lat, lng, name, category })
    })
    root.appendChild(btn)
  }

  layer.bindPopup(root, SPOT_POPUP_LEAFLET_OPTS)
}

/** Mobile : pas de bindPopup, clic → panneau (géré par React). */
function bindPolygonSpotSheetOnly(layer, feature, openSpotSheet) {
  layer.off('click')
  layer.on('click', (e) => {
    try {
      e?.originalEvent?.stopPropagation?.()
    } catch {
      /* ignore */
    }
    const category = feature?.properties?.category ?? null
    const name = feature?.properties?.name ?? null
    let lat
    let lng
    const b = layer.getBounds?.()
    if (b?.getCenter) {
      const c = b.getCenter()
      lat = c.lat
      lng = c.lng
    }
    if (lat == null || lng == null) return
    openSpotSheet({ lat, lng, name, category })
  })
}

function MapSpotSheetPortal({ spot, onClose, onCreateAtSpot }) {
  useEffect(() => {
    if (!spot) return undefined
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [spot, onClose])

  if (typeof document === 'undefined' || !spot) return null

  return createPortal(
    <div className="map-spot-sheet">
      <button
        type="button"
        className="map-spot-sheet__backdrop"
        aria-label="Fermer la fiche lieu"
        onClick={onClose}
      />
      <div
        className="map-spot-sheet__panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="map-spot-sheet-title"
      >
        <div className="map-spot-sheet__topbar">
          <span className="map-spot-sheet__topbar-spacer" aria-hidden />
          <span className="map-spot-sheet__handle" aria-hidden />
          <div className="map-spot-sheet__topbar-actions">
            <button
              type="button"
              className="map-spot-sheet__close"
              aria-label="Fermer"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>
        <div className="map-spot-sheet__body">
          <MapSpotPopupContent
            variant="sheet"
            name={spot.name}
            category={spot.category}
            lat={spot.lat}
            lng={spot.lng}
            onCreateAtSpot={
              onCreateAtSpot
                ? (payload) => {
                    onCreateAtSpot(payload)
                    onClose()
                  }
                : undefined
            }
          />
        </div>
      </div>
    </div>,
    document.body
  )
}

function getOverpassDebounceMs() {
  if (isSlowOrSaveData()) return 1800
  const quality = getNetworkQuality()
  if (quality === 'slow') return 1800
  if (quality === 'medium') return 1200
  return 900
}

function DogSpotsLayer({ enabled, spotLayers, onDataLoaded, onCreateAtSpot }) {
  const [zones, setZones] = useState(null)
  const [points, setPoints] = useState([])
  const categoryStyleRef = useRef(() => ({}))
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState(null)
  const abortRef = useRef(null)
  const debounceRef = useRef(null)
  const narrowSpotSheet = useNarrowSpotSheet()
  const [spotSheet, setSpotSheet] = useState(null)
  const closeSpotSheet = useCallback(() => setSpotSheet(null), [])

  const loadFromMap = useCallback(
    async (map) => {
      if (!enabled || !map) return
      const bounds = map.getBounds()
      const zoom = map.getZoom()
      const layers = {
        parks: Boolean(spotLayers?.parks),
        dogParks: Boolean(spotLayers?.dogParks),
        nature: Boolean(spotLayers?.nature),
        trails: Boolean(spotLayers?.trails),
      }
      const anySpot = layers.parks || layers.dogParks || layers.nature || layers.trails

      if (!bounds || zoom < SPOTS_MIN_ZOOM || !anySpot) {
        setZones(null)
        setPoints([])
        onDataLoaded?.({ loading: false, error: null, pointsCount: 0 })
        return
      }

      if (isOverpassInCooldown()) {
        onDataLoaded?.({ loading: false, error: 'spots-rate-limited' })
        return
      }

      abortRef.current?.abort()
      const controller = new AbortController()
      abortRef.current = controller
      setLoading(true)
      setError(null)
      onDataLoaded?.({ loading: true, error: null })

      try {
        const data = await fetchDogSpotsByBbox(
          {
            south: bounds.getSouth(),
            west: bounds.getWest(),
            north: bounds.getNorth(),
            east: bounds.getEast(),
          },
          controller.signal,
          { zoom, layers }
        )

        const normalizedPoints = (data.points || []).slice(0, 140)
        setZones(data.zoneGeoJson?.features?.length ? data.zoneGeoJson : null)
        setPoints(normalizedPoints)
        categoryStyleRef.current = data.styleForCategory || (() => ({}))
        onDataLoaded?.({ loading: false, error: null, pointsCount: normalizedPoints.length })
      } catch (e) {
        if (e?.name === 'AbortError') {
          onDataLoaded?.({ loading: false })
          return
        }
        if (
          e?.code === 'OVERPASS_COOLDOWN' ||
          e?.code === 'OVERPASS_429' ||
          e?.code === 'OVERPASS_BUSY'
        ) {
          onDataLoaded?.({ loading: false, error: 'spots-rate-limited' })
          return
        }
        setError('spots-unavailable')
        setZones(null)
        setPoints([])
        onDataLoaded?.({ loading: false, error: 'spots-unavailable', pointsCount: 0 })
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false)
        }
      }
    },
    [enabled, spotLayers, onDataLoaded]
  )

  const scheduleLoad = useCallback(
    (map) => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      debounceRef.current = setTimeout(() => loadFromMap(map), getOverpassDebounceMs())
    },
    [loadFromMap]
  )

  // Ne pas recharger sur fitBounds/setView (MapBounds) : pas d’originalEvent → moins de 429 Overpass.
  const map = useMapEvents({
    moveend: (e) => {
      if (e?.originalEvent) scheduleLoad(map)
    },
    zoomend: (e) => {
      if (e?.originalEvent) scheduleLoad(map)
    },
  })

  const openSpotSheet = useCallback(
    (payload) => {
      if (payload?.lat == null || payload?.lng == null) return
      try {
        map?.closePopup?.()
      } catch {
        /* ignore */
      }
      setSpotSheet({
        lat: payload.lat,
        lng: payload.lng,
        name: payload.name ?? null,
        category: payload.category ?? null,
      })
    },
    [map]
  )

  useEffect(() => {
    scheduleLoad(map)
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current)
      abortRef.current?.abort()
    }
  }, [map, scheduleLoad, spotLayers])

  const pawMarkers = useMemo(() => {
    const paws = points.filter((p) => p.category === 'dog_park' || p.category === 'park')
    return paws.slice(0, 18)
  }, [points])

  const heatPoints = useMemo(
    () => points.filter((p) => p.category !== 'trail').slice(0, 72),
    [points]
  )

  return (
    <>
      <MapSpotSheetPortal spot={spotSheet} onClose={closeSpotSheet} onCreateAtSpot={onCreateAtSpot} />

      {zones && (
        <GeoJSON
          key={narrowSpotSheet ? 'zones-sheet' : 'zones-popup'}
          data={zones}
          style={(feature) =>
            categoryStyleRef.current?.(feature?.properties?.category) || {}
          }
          onEachFeature={(feature, layer) => {
            if (narrowSpotSheet) {
              bindPolygonSpotSheetOnly(layer, feature, openSpotSheet)
            } else {
              bindPolygonSpotPopup(layer, feature, onCreateAtSpot)
            }
          }}
        />
      )}

      {heatPoints.map((point) => (
        <Circle
          key={`heat-${point.id}`}
          center={[point.latitude, point.longitude]}
          radius={160}
          pathOptions={{
            color: '#22c55e',
            fillColor: '#22c55e',
            fillOpacity: 0.06,
            weight: 1,
            interactive: true,
          }}
          eventHandlers={
            narrowSpotSheet
              ? {
                  click: (e) => {
                    const domEv = e?.originalEvent ?? e
                    if (domEv) L.DomEvent.stopPropagation(domEv)
                    openSpotSheet({
                      lat: point.latitude,
                      lng: point.longitude,
                      name: point.name,
                      category: point.category,
                    })
                  },
                }
              : undefined
          }
        >
          {!narrowSpotSheet && (
            <Popup {...SPOT_POPUP_LEAFLET_OPTS}>
              <MapSpotPopupContent
                name={point.name}
                category={point.category}
                lat={point.latitude}
                lng={point.longitude}
                onCreateAtSpot={onCreateAtSpot}
              />
            </Popup>
          )}
        </Circle>
      ))}

      {pawMarkers.map((point) => (
        <Marker
          key={`paw-${point.id}`}
          position={[point.latitude, point.longitude]}
          icon={createInwoofIcon(point.category === 'dog_park' ? '#15803d' : '#16a34a')}
          eventHandlers={
            narrowSpotSheet
              ? {
                  click: (e) => {
                    const domEv = e?.originalEvent ?? e
                    if (domEv) L.DomEvent.stopPropagation(domEv)
                    openSpotSheet({
                      lat: point.latitude,
                      lng: point.longitude,
                      name: point.name,
                      category: point.category,
                    })
                  },
                }
              : undefined
          }
        >
          {!narrowSpotSheet && (
            <Popup {...SPOT_POPUP_LEAFLET_OPTS}>
              <MapSpotPopupContent
                name={point.name}
                category={point.category}
                lat={point.latitude}
                lng={point.longitude}
                onCreateAtSpot={onCreateAtSpot}
              />
            </Popup>
          )}
        </Marker>
      ))}

      {loading && !points.length && (
        <Circle
          center={map.getCenter()}
          radius={110}
          pathOptions={{
            color: '#16a34a',
            fillColor: '#bbf7d0',
            fillOpacity: 0.14,
            weight: 1,
          }}
        />
      )}
      {error && null}
    </>
  )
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
  const networkStoreIsSlow = useNetworkStore((s) => s.isSlow)
  const location = useLocation()
  const navigate = useNavigate()
  const { limits, isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const [networkQuality, setNetworkQuality] = useState(() => getNetworkQuality())
  const isSlowNetwork = networkStoreIsSlow || networkQuality === 'slow'
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['activities', 'activity'])
  
  const [filter, setFilter] = useState('all') // all, walk, breeding, meetup
  const [radiusKm, setRadiusKm] = useState(50)
  const [cityFilter, setCityFilter] = useState(null)
  const [cityFilterInput, setCityFilterInput] = useState('') // État local pour l'input
  const [cityCoordinates, setCityCoordinates] = useState(null) // Coordonnées de la ville de l'utilisateur
  const [activitiesGeocodedCoords, setActivitiesGeocodedCoords] = useState(new Map()) // Cache des coordonnées géocodées pour les activités sans GPS
  /**
   * Carte locale enrichie (OSM / Overpass) : activités = couche principale ;
   * parcs, dog parks, nature, chemins (zoom) = contexte utile — pas de live social sur cette page.
   */
  const [mapLayers, setMapLayers] = useState({
    activities: true,
    parks: true,
    dogParks: true,
    nature: true,
    trails: false,
  })
  const [dogSpotsState, setDogSpotsState] = useState({ loading: false, error: null, pointsCount: 0 })
  const patchDogSpotsState = useCallback((patch) => {
    setDogSpotsState((prev) => ({ ...prev, ...patch }))
  }, [])
  const [filtersOpen, setFiltersOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 960 : true
  )
  const [mapLayersOpen, setMapLayersOpen] = useState(false)

  useEffect(() => {
    let prevWide = typeof window !== 'undefined' && window.innerWidth >= 960
    const onResize = () => {
      const wide = window.innerWidth >= 960
      if (wide && !prevWide) {
        setFiltersOpen(true)
      }
      prevWide = wide
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  useEffect(() => {
    const updateQuality = () => setNetworkQuality(getNetworkQuality())
    const conn =
      typeof navigator !== 'undefined'
        ? navigator.connection || navigator.mozConnection || navigator.webkitConnection
        : null

    if (conn?.addEventListener) {
      conn.addEventListener('change', updateQuality)
    }
    window.addEventListener('online', updateQuality)
    window.addEventListener('offline', updateQuality)

    return () => {
      if (conn?.removeEventListener) {
        conn.removeEventListener('change', updateQuality)
      }
      window.removeEventListener('online', updateQuality)
      window.removeEventListener('offline', updateQuality)
    }
  }, [])

  const toggleMapLayer = useCallback((key) => {
    setMapLayers((prev) => ({ ...prev, [key]: !prev[key] }))
  }, [])

  /** Référence stable : un objet inline ici recréait DogSpotsLayer à chaque render → rafale Overpass en prod. */
  const dogSpotMapLayers = useMemo(
    () => ({
      parks: mapLayers.parks,
      dogParks: mapLayers.dogParks,
      nature: mapLayers.nature,
      trails: mapLayers.trails,
    }),
    [mapLayers.parks, mapLayers.dogParks, mapLayers.nature, mapLayers.trails]
  )

  const { leaveActivity, isLeaving } = useActivityActions()
  const [leavingActivityId, setLeavingActivityId] = useState(null)
  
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
    staleTime: isSlowNetwork ? 45 * 1000 : 0,
    refetchOnWindowFocus: !isSlowNetwork, // En réseau lent, on évite de marteler l'API au focus
    refetchOnReconnect: true,
    refetchOnMount: isSlowNetwork ? true : 'always',
    retry: isSlowNetwork ? 3 : 2,
    retryDelay: (attemptIndex) =>
      isSlowNetwork
        ? Math.min(2000 * 2 ** attemptIndex, 9000)
        : Math.min(1500 * 2 ** attemptIndex, 5000),
    refetchInterval: false,
    gcTime: 5 * 60 * 1000, // Garder en cache 5 minutes
    placeholderData: isSlowNetwork ? (previousData) => previousData : undefined,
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
    if (!isLeaving) setLeavingActivityId(null)
  }, [isLeaving])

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

  const goCreateAtSpot = useCallback(
    ({ lat, lng, name, category }) => {
      const p = new URLSearchParams()
      p.set('lat', String(lat))
      p.set('lng', String(lng))
      if (name) p.set('spotName', encodeURIComponent(name))
      if (category) p.set('spotCategory', category)
      navigate(`/activities/new?${p.toString()}`)
    },
    [navigate]
  )

  const handleLeave = (activityId, petId) => {
    // CORRECTION UX : Vérifier qu'on n'est pas le créateur
    const activities = data?.data ?? []
    const activity = activities.find(a => Number(a?.id) === Number(activityId))
    if (activity && activity.user_id === user?.id) {
      toast.error('En tant qu’organisateur, tu ne peux pas te désinscrire. Supprime l’activité si besoin.')
      return
    }
    
    if (!petId) {
      // Essayer de trouver le pet depuis les participants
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
      toast.error('Impossible de trouver ta participation')
      return
    }
    
    setLeavingActivityId(Number(activityId))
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
    'Ton secteur'

  const radiusHint = useMemo(() => {
    if (radiusKm <= 15) return 'Très près de toi.'
    if (radiusKm <= 50) return 'Proche d’abord.'
    if (radiusKm <= 100) return 'Plus large.'
    return 'Toute la zone.'
  }, [radiusKm])

  const filterLabel = useMemo(() => {
    const labels = {
      all: 'tes critères actuels',
      walk: 'les promenades',
      breeding: 'les saillies',
      meetup: 'les rencontres',
    }
    return labels[filter] || 'cette recherche'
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
      walk: 'Promenade',
      breeding: 'Saillie',
      meetup: 'Rencontre',
      other: 'Autre',
    }
    return labels[type] || type
  }

  // AUDIT 2025 : Activer la virtualisation pour les grandes listes (> 20 items)
  const useVirtualization = filteredActivities.length > 20
  const [listHeight, setListHeight] = useState(() =>
    typeof window !== 'undefined' ? Math.max(380, window.innerHeight - 220) : 600
  )
  useEffect(() => {
    const update = () => setListHeight(Math.max(380, window.innerHeight - 220))
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  const showNoActivitiesPrelude =
    myPets.length > 0 && filteredActivities.length === 0 && !isLoading

  return (
    <div className="activities-page">
      <div className="container">
        <section className="activities-context-bar" aria-label="Ta zone sur Inwoof">
          <div className="activities-context-bar__inner">
            <div className="activities-context-bar__block">
              <span className="activities-context-bar__label">Ta zone sur la carte</span>
              <strong className="activities-context-bar__value">{activityCityLabel}</strong>
            </div>
            <Link to="/location" className="activities-context-bar__action">
              Modifier ma zone
            </Link>
            <span
              className={`activities-context-bar__badge ${isPremium ? 'activities-context-bar__badge--premium' : ''}`}
            >
              {isPremium ? 'Premium' : 'Gratuit'}
            </span>
            {activePetId && (
              <Tooltip content="C’est lui qui est prérempli quand tu crées ou rejoins une sortie.">
                <div className="activities-context-bar__pet">
                  <ActivePetBadge variant="header" showLabel={false} />
                  <span className="activities-context-bar__pet-label">Chien actif</span>
                </div>
              </Tooltip>
            )}
          </div>
        </section>

        <header className="activities-hero activities-hero--premium">
          <div className="activities-hero__intro">
            <h1>Sorties près de toi</h1>
            <p className="page-subtitle">Carte en bas, fiches en haut — un seul jeu de filtres.</p>
          </div>
          <div className="activities-hero__actions">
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
                    type="button"
                    className="btn btn-primary"
                    onClick={() =>
                      setUpgradeModal({
                        error: {
                          message: isWeekly
                            ? 'Limite hebdomadaire atteinte. Reviens la semaine prochaine pour créer une nouvelle sortie.'
                            : "Limite mensuelle d'activités atteinte.",
                          upgrade_message:
                            'Premium augmente cette limite et te donne plus de marge pour organiser des balades et sorties.',
                        },
                        upgradeAction: 'upgrade_to_premium',
                      })
                    }
                  >
                    Créer une sortie — voir les options
                  </button>
                )
              }

              const restantes = maxLimit - currentCount
              const periodLabel = isWeekly ? ' cette semaine' : ''
              return (
                <Link to="/activities/new" className="btn btn-primary activities-hero__cta-primary">
                  Proposer une sortie ({restantes} restante{restantes > 1 ? 's' : ''}
                  {periodLabel})
                </Link>
              )
            })()}
            {isPremium && (
              <Link to="/activities/new" className="btn btn-primary activities-hero__cta-primary">
                Proposer une sortie
              </Link>
            )}
          </div>
        </header>

        <button
          type="button"
          className="activities-filters-toggle"
          aria-expanded={filtersOpen}
          onClick={() => setFiltersOpen((o) => !o)}
        >
          {filtersOpen ? 'Masquer les filtres' : 'Affiner la recherche'}
        </button>

        <div
          className={`activities-toolbar activities-toolbar--premium ${filtersOpen ? 'is-open' : 'is-collapsed'}`}
          aria-describedby="activities-toolbar-desc"
        >
          <div className="city-filter-section city-filter-section--inline">
            <label className="city-filter-label" htmlFor="activities-city-filter">
              Lieu
            </label>
            <div className="city-filter-input-group">
              <input
                id="activities-city-filter"
                type="text"
                className="city-filter-input"
                value={cityFilterInput}
                onChange={handleCityFilterChange}
                placeholder={userLocation?.city || 'Optionnel'}
              />
              {cityFilterInput && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm city-filter-clear"
                  onClick={() => {
                    setCityFilterInput('')
                    setCityFilter(null)
                  }}
                  title="Effacer"
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className="filters filters--premium">
            <span className="filters-label" id="activities-type-filters-label">
              Type
            </span>
            <div className="filters__buttons" role="group" aria-labelledby="activities-type-filters-label">
              <button
                type="button"
                className={filter === 'all' ? 'active' : ''}
                onClick={() => setFilter('all')}
              >
                Toutes
              </button>
              <button
                type="button"
                className={filter === 'walk' ? 'active' : ''}
                onClick={() => setFilter('walk')}
              >
                Promenades
              </button>
              <button
                type="button"
                className={filter === 'breeding' ? 'active' : ''}
                onClick={() => setFilter('breeding')}
              >
                Saillies
              </button>
              <button
                type="button"
                className={filter === 'meetup' ? 'active' : ''}
                onClick={() => setFilter('meetup')}
              >
                Rencontres
              </button>
            </div>
          </div>

          <div className="radius-control radius-control--premium">
            <div className="radius-control-header">
              <span>Rayon</span>
              <strong className="radius-control-header__value">{radiusKm} km</strong>
            </div>
            <input
              type="range"
              min={sliderMinValue}
              max={ACTIVITY_MAX_RADIUS}
              step={ACTIVITY_RADIUS_STEP}
              value={radiusKm}
              onChange={(e) => handleRadiusSliderChange(Number(e.target.value))}
              style={sliderStyle}
              aria-label="Rayon en kilomètres"
            />
            <p className="radius-control-hint">{radiusHint}</p>
          </div>
        </div>

        <LocationPrecisionBanner userLocation={userLocation} variant="map" />
        {showNoActivitiesPrelude && (
          <div className="activities-empty-prelude" role="status">
            <div className="activities-empty-prelude__icon" aria-hidden>
              📍
            </div>
            <h2 className="activities-empty-prelude__title">Aucune sortie pour l’instant</h2>
            <p className="activities-empty-prelude__lead">Rien pour {filterLabel}.</p>
            {cityFilter && (
              <p className="empty-micro-copy">Lieu : « {cityFilterInput || cityFilter} »</p>
            )}
            <p className="empty-hint">Élargis le rayon ou propose une sortie.</p>
            <div className="empty-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => handleRadiusSliderChange(Math.min(radiusKm + 30, ACTIVITY_MAX_RADIUS))}
              >
                Élargir le rayon
              </button>
              <Link to="/activities/new" className="btn btn-primary">
                Proposer une sortie
              </Link>
            </div>
          </div>
        )}
        <div id="activities-panel-list" role="region" aria-label="Sorties">
        <div className="activities-list-section">
          <header className="activities-list-section__head">
            <h2 className="activities-list-section__title">Sorties</h2>
          </header>
        {isFetching && !isLoading && (
          <div className="activities-refresh-pill" role="status" aria-live="polite">
            <LightLoader size="small" variant="inline" text="Mise à jour…" />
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
              <LightLoader size="small" variant="inline" text="Chargement…" />
            </div>
          </div>
        ) : !myPets.length ? (
          <div className="empty-state empty-state--premium">
            <div className="empty-icon" aria-hidden="true">
              🐾
            </div>
            <h2>Ajoute un chien</h2>
            <p>Nécessaire pour créer ou rejoindre une sortie.</p>
            <Link to="/pets/new" className="btn btn-primary">
              Ajouter mon chien
            </Link>
          </div>
        ) : filteredActivities.length === 0 ? (
          <p className="activities-list-empty-note" role="status">
            Aucune carte à lister ici avec ces critères — voir le message ci-dessus ou la carte.
          </p>
        ) : useVirtualization ? (
          // AUDIT 2025 : Liste virtualisée pour performance
          <VirtualizedList
            items={filteredActivities}
            itemHeight={320}
            height={listHeight}
            renderItem={({ item: activity, style }) => (
              <div style={style} className="activity-card-wrapper">
                <ActivityCard
                  key={activity.id}
                  activity={activity}
                  onLeave={handleLeave}
                  isLeaving={isLeaving}
                  leavingActivityId={leavingActivityId}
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
                onLeave={handleLeave}
                isLeaving={isLeaving}
                leavingActivityId={leavingActivityId}
                user={user}
                myPets={petsData?.data || []}
                getActivityTypeLabel={getActivityTypeLabel}
                showExactDistance={hasExactLocation}
              />
            ))}
          </div>
        )}
        </div>
        </div>

        <div id="activities-panel-map" role="region" aria-label="Carte">
          <div className="activities-map-shell">
            <div className="activities-map">
            <div className="map-panel-head">
              <div className="map-panel-head__text">
                <h3 className="map-panel-head__title">Carte</h3>
                <p className="map-panel-head__desc map-panel-head__desc--minimal">
                  Touche un point pour ouvrir le détail.
                </p>
              </div>
              <button
                type="button"
                className="map-layers-drawer-toggle"
                aria-expanded={mapLayersOpen}
                onClick={() => setMapLayersOpen((v) => !v)}
              >
                Affichage {mapLayersOpen ? '▴' : '▾'}
              </button>
            </div>

            <div className={`map-layers-drawer ${mapLayersOpen ? 'is-open' : ''}`}>
              <div className="map-layer-chips" role="group" aria-label="Affichage carte">
                <button
                  type="button"
                  className={`map-layer-chip ${mapLayers.activities ? 'map-layer-chip--active' : ''}`}
                  onClick={() => toggleMapLayer('activities')}
                  aria-pressed={mapLayers.activities}
                >
                  Activités
                </button>
                <button
                  type="button"
                  className={`map-layer-chip ${mapLayers.parks ? 'map-layer-chip--active' : ''}`}
                  onClick={() => toggleMapLayer('parks')}
                  aria-pressed={mapLayers.parks}
                >
                  Parcs
                </button>
                <button
                  type="button"
                  className={`map-layer-chip ${mapLayers.dogParks ? 'map-layer-chip--active' : ''}`}
                  onClick={() => toggleMapLayer('dogParks')}
                  aria-pressed={mapLayers.dogParks}
                >
                  Espaces canins
                </button>
                <button
                  type="button"
                  className={`map-layer-chip ${mapLayers.nature ? 'map-layer-chip--active' : ''}`}
                  onClick={() => toggleMapLayer('nature')}
                  aria-pressed={mapLayers.nature}
                >
                  Nature
                </button>
                <button
                  type="button"
                  className={`map-layer-chip ${mapLayers.trails ? 'map-layer-chip--active' : ''}`}
                  onClick={() => toggleMapLayer('trails')}
                  aria-pressed={mapLayers.trails}
                >
                  Chemins
                </button>
              </div>
              {mapLayers.trails && (
                <p className="map-trails-hint">Zoom rue pour afficher les chemins.</p>
              )}
              {(mapLayers.parks || mapLayers.dogParks || mapLayers.nature || mapLayers.trails) &&
                dogSpotsState.loading && (
                  <p className="map-spots-loading" aria-live="polite">
                    On charge les bons coins autour de toi…
                  </p>
                )}

              <aside className="map-legend" aria-label="Légende de la carte">
              <p className="map-legend__title map-legend__title--visually-hidden">Légende des couleurs</p>
              <ul className="map-legend__list">
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--activity" aria-hidden />
                  <span className="map-legend__label">Sorties</span>
                </li>
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--dogpark" aria-hidden />
                  <span className="map-legend__label">Espace canin</span>
                </li>
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--park" aria-hidden />
                  <span className="map-legend__label">Parc</span>
                </li>
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--nature" aria-hidden />
                  <span className="map-legend__label">Nature / plage</span>
                </li>
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--trail" aria-hidden />
                  <span className="map-legend__label">Chemin</span>
                </li>
                <li className="map-legend__item">
                  <span className="map-legend__sw map-legend__sw--you" aria-hidden />
                  <span className="map-legend__label">Ta position</span>
                </li>
              </ul>
              </aside>
            </div>
                
            <MapContainer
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
              className="activities-map__leaflet"
              style={{
                width: '100%',
                minHeight: 320,
                borderRadius: 16,
              }}
              {...defaultMapOptions}
            >
              <MapViewportLifecycle />
              <ResilientTileLayer isSlowNetwork={isSlowNetwork} />
              <DogSpotsLayer
                enabled
                spotLayers={dogSpotMapLayers}
                onDataLoaded={patchDogSpotsState}
                onCreateAtSpot={goCreateAtSpot}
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
                          <strong>Toi, ici</strong>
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
              {mapLayers.activities &&
                filteredActivities
                  .map((activity) => {
                    let lat = null
                    let lon = null

                    if (activity.location_latitude && activity.location_longitude) {
                      lat = Number(activity.location_latitude)
                      lon = Number(activity.location_longitude)
                    } else {
                      const geocoded = activitiesGeocodedCoords.get(activity.id)
                      if (geocoded) {
                        lat = Number(geocoded.latitude)
                        lon = Number(geocoded.longitude)
                      }
                    }

                    if (lat === null || lon === null || isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
                      return null
                    }

                    return (
                      <Marker
                        key={activity.id}
                        position={[lat, lon]}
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
                              Emplacement indicatif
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
                  .filter(Boolean)}
            </MapContainer>
            {dogSpotsState.error && (
              <div className="map-hint map-hint--error" role="status">
                Impossible de charger les lieux — bouge la carte pour réessayer.
              </div>
            )}
          </div>
          </div>
        </div>

        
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


