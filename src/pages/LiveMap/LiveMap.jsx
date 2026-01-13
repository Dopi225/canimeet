import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate, Link } from 'react-router-dom'
// 🔥 PHASE 1.1 : Lazy load Leaflet pour réduire le bundle initial
import { useMap } from '@/components/LazyMap/useMap'
import LazyMap, { LazyTileLayer, LazyCircle, LazyMarker, LazyPopup } from '@/components/LazyMap/LazyMap'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createUserIcon } from '@/lib/leafletConfig'
import { walkStatusApi, locationApi, likeApi, petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { geocodeCity } from '@/lib/geocoding'
import LazyImage from '@/components/LazyImage/LazyImage'
import ProximityAlert from '@/components/ProximityAlert/ProximityAlert'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
// ❌ SUPPRIMÉ : MapUserPopup - pas de profils cliquables sur la carte
import MapUserListItem from '@/components/MapUserListItem/MapUserListItem'
import { useWalkLocationUpdate } from '@/hooks/useWalkLocationUpdate'
// 🎨 OPTIMISATION : Composant mémorisé pour les zones de densité
import DensityZone from './components/DensityZone'
import WalkViewCounter from '@/components/WalkViewCounter/WalkViewCounter'
import WalkStreak from '@/components/WalkStreak/WalkStreak'
import SocialStats from '@/components/SocialStats/SocialStats'
import ZoneActiveBadge from '@/components/ZoneActiveBadge/ZoneActiveBadge'
import SocialHistory from '@/components/SocialHistory/SocialHistory'
// ❌ SUPPRIMÉ : ActivePetBadge - plus besoin d'afficher le chien actif sur la carte
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import { safeAddEventListener } from '@/utils/eventLoopProtection'
// 🔥 OPTIMISATION PERFORMANCE : Charger Leaflet CSS seulement quand la carte est utilisée
import 'leaflet/dist/leaflet.css'
import '../../styles/leaflet-overrides.scss'
import './LiveMap.scss' 

// Icônes personnalisées pour les différents statuts
import L from 'leaflet'

// 🗺️ ZONES D'ACTIVITÉ : Plus de markers individuels, on utilise des zones d'activité
// const createWalkingNowIcon = () => {
//   return L.divIcon({
//     className: 'canimeet-walking-marker',
//     html: `
//       <div style="
//         background: linear-gradient(135deg, #10B981 0%, #059669 100%);
//         width: 42px;
//         height: 42px;
//         border-radius: 50%;
//         border: 4px solid white;
//         box-shadow: 0 4px 16px rgba(16, 185, 129, 0.4), 0 0 0 4px rgba(16, 185, 129, 0.1);
//         display: flex;
//         align-items: center;
//         justify-content: center;
//         font-size: 20px;
//         position: relative;
//         animation: pulse 2s ease-in-out infinite;
//       ">🚶</div>
//     `,
//     iconSize: [42, 42],
//     iconAnchor: [21, 42],
//     popupAnchor: [0, -42],
//   })
// }

// ❌ SUPPRIMÉ : Plus de marqueurs individuels, uniquement zones

// 🔥 FIX DEV CRITIQUE : Composant wrapper qui nettoie le conteneur AVANT de rendre MapContainer
// Ce composant nettoie le conteneur de manière synchrone juste avant que MapContainer ne soit rendu
function SafeMapContainer({ containerId, children, whenCreated, ...props }) {
  // 🔥 FIX PROD : Simplifier - laisser LazyMap gérer tout le nettoyage
  // On ne fait plus de nettoyage ici pour éviter les conflits avec react-leaflet
  // Le nettoyage est maintenant entièrement géré dans LazyMap
  
  // 🔥 PHASE 1.1 : Utiliser LazyMap au lieu de MapContainer pour lazy loading
  // Le nettoyage est maintenant géré dans LazyMap lui-même
  // S'assurer que l'ID est bien passé à LazyMap
  // Passer whenCreated directement à LazyMap pour éviter les conflits
  return <LazyMap {...props} id={containerId} whenCreated={whenCreated}>{children}</LazyMap>
}

// 🗺️ CENTRAGE CARTE : Composant pour centrer la carte sur la position de l'utilisateur
// 🔥 STABILITÉ CRITIQUE : Ne recentre QUE lors du premier chargement ou changement de ville significatif
// JAMAIS au scroll, au clic, ou lors de petits ajustements GPS
function MapCenter({ center, zoom }) {
  const map = useMap()
  const hasCenteredRef = useRef(false)
  const centerRef = useRef(null)
  const isUserInteractingRef = useRef(false)

  // 🔥 STABILITÉ : Détecter les interactions utilisateur (drag, zoom, etc.)
  useEffect(() => {
    if (!map) return
    
    const handleInteractionStart = () => {
      isUserInteractingRef.current = true
    }
    
    const handleInteractionEnd = () => {
      // Réinitialiser après un court délai pour permettre les interactions normales
      setTimeout(() => {
        isUserInteractingRef.current = false
      }, 1000)
    }
    
    map.on('dragstart', handleInteractionStart)
    map.on('zoomstart', handleInteractionStart)
    map.on('dragend', handleInteractionEnd)
    map.on('zoomend', handleInteractionEnd)
    
    return () => {
      map.off('dragstart', handleInteractionStart)
      map.off('zoomstart', handleInteractionStart)
      map.off('dragend', handleInteractionEnd)
      map.off('zoomend', handleInteractionEnd)
    }
  }, [map])

  useEffect(() => {
    if (!map || !center || !Array.isArray(center) || center.length < 2) return
    
    const [lat, lon] = center
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return
    
    // 🔥 STABILITÉ CRITIQUE : Ne PAS recentrer si l'utilisateur est en train d'interagir
    if (isUserInteractingRef.current) {
      return
    }
    
    // 🔥 STABILITÉ : Vérifier si le centre a changé de manière significative (changement de ville, pas petit ajustement GPS)
    // Arrondir à 2 décimales pour ignorer les petits ajustements GPS (< 1km)
    const roundedLat = Math.round(lat * 100) / 100
    const roundedLon = Math.round(lon * 100) / 100
    const centerKey = `${roundedLat},${roundedLon}`
    
    // 🔥 STABILITÉ : Calculer la distance depuis le dernier centre pour détecter les changements significatifs
    let centerChanged = false
    if (centerRef.current) {
      const [lastLat, lastLon] = centerRef.current.split(',').map(Number)
      const latDiff = Math.abs(lat - lastLat)
      const lonDiff = Math.abs(lon - lastLon)
      // Changement significatif = au moins 0.01 degré (~1km) OU changement de ville (arrondi différent)
      const significantChange = latDiff > 0.01 || lonDiff > 0.01 || centerKey !== centerRef.current
      centerChanged = significantChange
    } else {
      // Premier centrage
      centerChanged = true
    }
    
    try {
      // 🔥 STABILITÉ CRITIQUE : Recentrer UNIQUEMENT lors du premier chargement OU changement de ville significatif
      // JAMAIS lors de petits ajustements GPS ou interactions utilisateur
      if (!hasCenteredRef.current) {
        // Premier centrage : sans animation pour chargement instantané
        const targetZoom = zoom || 13
        map.setView(center, targetZoom, { 
          animate: false, // Pas d'animation au premier chargement
          duration: 0
        })
        hasCenteredRef.current = true
        centerRef.current = centerKey
      } else if (centerChanged && !isUserInteractingRef.current) {
        // Changement de ville significatif : avec animation douce
        const targetZoom = zoom || 13
        map.setView(center, targetZoom, { 
          animate: true,
          duration: 0.5
        })
        centerRef.current = centerKey
      }
      // Si pas de changement significatif, NE RIEN FAIRE (stabilité absolue)
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors du centrage de la carte:', error)
    }
  }, [map, center, zoom])

  return null
}

// Composant pour mettre à jour les bounds et déclencher le rafraîchissement
function MapBoundsUpdater({ onBoundsChange, onZoomChange }) {
  const map = useMap()
  const lastBoundsRef = useRef(null)
  const lastZoomRef = useRef(null)
  const mapReadyRef = useRef(false)
  const updateBoundsTimeoutRef = useRef(null)

  useEffect(() => {
    if (!map || typeof onBoundsChange !== 'function' || typeof onZoomChange !== 'function') return
    
    // 🔥 PERFORMANCE : Copier la référence du timeout pour le cleanup
    const timeoutRef = updateBoundsTimeoutRef
    
    // 🔥 FIX : Attendre que la carte soit complètement initialisée
    const checkMapReady = () => {
      try {
        if (!map || !map._loaded) return false
        // Vérifier que les panes sont initialisés
        const mapPane = map.getPane('mapPane')
        if (!mapPane) return false
        return true
      } catch {
        return false
      }
    }
    
    // Marquer la carte comme prête après le premier chargement
    const handleMapReady = () => {
      if (checkMapReady()) {
        mapReadyRef.current = true
      }
    }
    
    map.whenReady(handleMapReady)
    
    // 🔥 PERFORMANCE : Debounce interne pour updateBounds (évite trop d'appels)
    const updateBounds = () => {
      // 🔥 PERFORMANCE : Debounce les mises à jour de bounds (100ms)
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      
      timeoutRef.current = setTimeout(() => {
        try {
          if (!map || !mapReadyRef.current) return
          
          // 🔥 FIX : Vérifier que la carte est prête avant d'accéder aux bounds
          if (!checkMapReady()) return

          const bounds = map.getBounds()
          const zoom = map.getZoom()

          if (!bounds || typeof zoom !== 'number' || isNaN(zoom)) return

          const boundsData = {
            north: bounds.getNorth(),
            south: bounds.getSouth(),
            east: bounds.getEast(),
            west: bounds.getWest(),
          }

          // Vérifier que les bounds sont valides
          if (typeof boundsData.north !== 'number' || typeof boundsData.south !== 'number' ||
              typeof boundsData.east !== 'number' || typeof boundsData.west !== 'number' ||
              isNaN(boundsData.north) || isNaN(boundsData.south) ||
              isNaN(boundsData.east) || isNaN(boundsData.west)) {
            return
          }

          // Ne déclencher que si les bounds ont significativement changé
          const boundsChanged = !lastBoundsRef.current || 
            Math.abs(lastBoundsRef.current.north - boundsData.north) > 0.01 ||
            Math.abs(lastBoundsRef.current.south - boundsData.south) > 0.01 ||
            Math.abs(lastBoundsRef.current.east - boundsData.east) > 0.01 ||
            Math.abs(lastBoundsRef.current.west - boundsData.west) > 0.01

          const zoomChanged = lastZoomRef.current !== zoom

          if (boundsChanged || zoomChanged) {
            lastBoundsRef.current = boundsData
            lastZoomRef.current = zoom
            onBoundsChange(boundsData, zoom)
            if (zoomChanged) {
              onZoomChange(zoom)
            }
          }
        } catch (error) {
          logger.warn('[LiveMap] Erreur lors de la mise à jour des bounds:', error)
        }
      }, 100)
    }

    // Mettre à jour au chargement seulement si la carte est prête
    if (mapReadyRef.current) {
      updateBounds()
    } else {
      // Attendre que la carte soit prête
      map.whenReady(() => {
        if (checkMapReady()) {
          mapReadyRef.current = true
          updateBounds()
        }
      })
    }

    // Écouter les événements de la carte
    map.on('moveend', updateBounds)
    map.on('zoomend', updateBounds)

    return () => {
      map.off('moveend', updateBounds)
      map.off('zoomend', updateBounds)
      // 🔥 PERFORMANCE : Nettoyer le timeout au démontage
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [map, onBoundsChange, onZoomChange])

  return null
}

// 🗺️ CENTRAGE CARTE : Coordonnées par défaut Poitiers (garantit toujours un affichage)
// Défini en constante en dehors du composant pour éviter les dépendances React
const DEFAULT_CENTER_POITIERS = [46.5802, 0.3404] // Poitiers, France
const DEFAULT_ZOOM = 13

export default function LiveMap() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  
  // États pour la refonte UX/UI
  const [bounds, setBounds] = useState(null)
  const [zoom, setZoom] = useState(DEFAULT_ZOOM) // 🔥 FIX : Utiliser le zoom par défaut
  
  // 🔥 FIX DEV CRITIQUE : Compteur de montage pour forcer un nouveau conteneur à chaque montage en mode dev
  // En mode dev avec StrictMode, React monte le composant deux fois, donc on doit forcer un nouveau conteneur
  const [mountCount, setMountCount] = useState(() => import.meta.env.DEV ? 1 : 0)
  const [mapContainerId, setMapContainerId] = useState(() => {
    // Utiliser une fonction pour générer l'ID de manière pure
    const randomId = Math.random().toString(36).substr(2, 9)
    return `map-container-${import.meta.env.DEV ? 1 : 0}-${randomId}`
  })
  const mapContainerRef = useRef(null)
  const isInitializingRef = useRef(false)
  const mapInstanceRef = useRef(null) // 🔥 FIX DEV : Référence à l'instance de la carte pour éviter les doubles initialisations
  
  // 🔥 FIX DEV CRITIQUE : Incrémenter le compteur et changer l'ID à chaque montage en mode dev
  // 🔥 FIX ESLINT : Utiliser queueMicrotask pour différer les setState et éviter les cascades de rendu
  useEffect(() => {
    if (import.meta.env.DEV) {
      // Différer les setState pour éviter les cascades de rendu
      queueMicrotask(() => {
        setMountCount(prev => {
          const newCount = prev + 1
          // Générer l'ID de manière déterministe basée sur le count pour éviter Math.random()
          const seed = newCount * 1000 + Date.now()
          const randomId = seed.toString(36).substr(2, 9)
          setMapContainerId(`map-container-${newCount}-${randomId}`)
          return newCount
        })
      })
    }
  }, []) // S'exécute une seule fois au montage
  
  const [mapVisible, setMapVisible] = useState(true)
  const [connectionType, setConnectionType] = useState('wifi') 
  const [batteryLevel, setBatteryLevel] = useState(100)
  const [drawerLeftOpen, setDrawerLeftOpen] = useState(false) // Liste A (deferred) - gauche
  const [drawerRightOpen, setDrawerRightOpen] = useState(false) // Liste B (realtime) - droite
  const boundsTimeoutRef = useRef(null)
  
  // 🔥 MODALS STABLES : États pour contrôler l'ouverture/fermeture des modals
  // 🎯 UX : Masquer par défaut pour ne pas bombarder l'utilisateur
  const [_loadingModalOpen, _setLoadingModalOpen] = useState(false) // Masqué par défaut
  const [_emptyStateModalOpen, _setEmptyStateModalOpen] = useState(false) // Masqué par défaut
  const [_visibilityModalOpen, _setVisibilityModalOpen] = useState(false) // Masqué par défaut
  const [_likesCounterModalOpen, _setLikesCounterModalOpen] = useState(false) // Masqué par défaut

  // Tracking des likes depuis la carte (max 2/jour)
  const getMapLikesToday = useCallback(() => {
    try {
      const today = new Date().toDateString()
      const stored = localStorage.getItem(`map_likes_${today}`)
      return stored ? JSON.parse(stored) : []
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors de la récupération des likes:', error)
      return []
    }
  }, [])

  const [mapLikesToday, setMapLikesToday] = useState(() => {
    try {
      return getMapLikesToday()
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors de l\'initialisation des likes:', error)
      return []
    }
  })

  useEffect(() => {
    try {
      const today = new Date().toDateString()
      localStorage.setItem(`map_likes_${today}`, JSON.stringify(mapLikesToday))
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors de la sauvegarde des likes:', error)
    }
  }, [mapLikesToday])

  // 🔥 SYNCHRONISATION INSTANTANÉE : Vérifier si SSE est connecté (défini avant utilisation)
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true

  // 🔥 NOUVEAU : Query pour récupérer les likes envoyés (pour vérifier si déjà liké dans matching)
  const { data: sentLikesData } = useQuery({
    queryKey: ['sent-likes', activePetId],
    queryFn: async () => {
      if (!activePetId) return { data: [] }
      return await likeApi.getSentLikes()
    },
    enabled: !!user && !!activePetId,
    staleTime: 30 * 1000, // 30s - les likes ne changent pas très souvent
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  // 🔥 NOUVEAU : Liste des pet_ids déjà likés dans le matching
  const likedPetIdsFromMatching = useMemo(() => {
    const likes = sentLikesData?.data?.data || sentLikesData?.data || []
    return new Set(likes.map(like => String(like.to_pet_id || like.pet_id)).filter(Boolean))
  }, [sentLikesData])

  // 🔥 NOUVEAU : Récupérer TOUTES les balades actives de l'utilisateur (plusieurs chiens possibles)
  // Permet de gérer plusieurs chiens en balade simultanément
  const { data: allMyWalksData } = useQuery({
    queryKey: ['walk-status', 'my', 'all'],
    queryFn: async () => {
      if (!user) return { data: [] }
      return await walkStatusApi.getAllMyWalks()
    },
    enabled: !!user,
    staleTime: 0, // 🔥 SYNCHRONISATION INSTANTANÉE : Toujours considérer comme stale
    refetchInterval: isRealtimeConnected ? false : 10000, // 🔥 SYNCHRONISATION INSTANTANÉE : Désactiver polling si SSE connecté
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  // 🔥 NOUVEAU : Liste de tous les chiens en balade
  const myActiveWalks = useMemo(() => {
    const walks = allMyWalksData?.data || []
    return Array.isArray(walks) ? walks : []
  }, [allMyWalksData?.data])

  // 🔥 NOUVEAU : isWalking = true si AU MOINS UN chien est en balade
  const isWalking = useMemo(() => {
    return myActiveWalks.length > 0
  }, [myActiveWalks.length])
  
  // 🔥 CORRECTION CRITIQUE : Mise à jour continue de la position GPS pendant la balade
  // Met à jour la position toutes les 45 secondes pour maintenir la précision
  useWalkLocationUpdate(isWalking, myActiveWalks, 45000)
  
  // 🔥 INSTANTANÉ PWA : Précharger les données critiques de la carte au montage
  // Cela garantit que les données sont disponibles immédiatement quand on arrive sur la carte
  useEffect(() => {
    if (!user) return
    
    // Précharger les données de la carte avec bounds par défaut (France entière)
    // Utiliser des bounds par défaut pour permettre le préchargement même si bounds n'est pas encore défini
    const defaultBounds = {
      north: 51.5,
      south: 41.0,
      east: 10.0,
      west: -5.0
    }
    
    // Précharger immédiatement les données de la carte
    queryClient.prefetchQuery({
      queryKey: ['walk-status', 'map-data', defaultBounds, 13],
      queryFn: () => walkStatusApi.getMapData({
        north: defaultBounds.north,
        south: defaultBounds.south,
        east: defaultBounds.east,
        west: defaultBounds.west,
        zoom: 13,
      }),
      staleTime: 0, // Toujours considérer comme stale pour forcer le fetch
    }).catch(() => {
      // Ignorer les erreurs silencieusement
    })
    
    // Précharger aussi les données de balade de l'utilisateur
    if (activePetId) {
      queryClient.prefetchQuery({
        queryKey: ['walk-status', 'my', activePetId],
        queryFn: () => walkStatusApi.getMyStatus(activePetId),
        staleTime: 0,
      }).catch(() => {})
    }
    
    // Précharger toutes les balades actives
    queryClient.prefetchQuery({
      queryKey: ['walk-status', 'my', 'all'],
      queryFn: () => walkStatusApi.getAllMyWalks(),
      staleTime: 0,
    }).catch(() => {})
  }, [user, activePetId, queryClient])
  
  // 🔥 AUDIT 2025 : Synchronisation robuste au retour de l'app
  // Vérifie la cohérence des balades actives quand l'app revient au premier plan
  useEffect(() => {
    if (!user || !mapVisible) return
    
    // Écouter les changements de visibilité de la page (PWA/mobile)
    const handleVisibilityChange = async () => {
      if (document.visibilityState === 'visible') {
        // 🔥 AUDIT 2025 : Vérifier la cohérence des balades actives au retour
        // Cela garantit que les balades expirées ou terminées sont détectées
        try {
          // Récupérer les balades actives depuis le backend
          const backendWalks = await walkStatusApi.getAllMyWalks()
          const backendWalkIds = new Set((backendWalks?.data || []).map(w => w.pet_id))
          
          // Vérifier si une balade frontend n'existe plus côté backend
          const frontendWalkIds = new Set(myActiveWalks.map(w => w.pet_id))
          const missingWalks = [...frontendWalkIds].filter(id => !backendWalkIds.has(id))
          
          if (missingWalks.length > 0) {
            logger.warn('[LiveMap] Balades actives côté frontend mais terminées côté backend:', missingWalks)
            // Invalider les queries pour forcer la synchronisation
            queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'active' })
          }
        } catch (error) {
          logger.warn('[LiveMap] Erreur lors de la vérification de cohérence au retour:', error)
        }
        
        // Invalider les données critiques pour forcer le refetch
        // React Query refetch automatiquement les queries actives
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' })
          queryClient.invalidateQueries({ queryKey: ['walk-status', 'my'], exact: false, refetchType: 'active' })
        }, 100)
      }
    }
    
    document.addEventListener('visibilitychange', handleVisibilityChange)
    
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
    }
  }, [user, mapVisible, queryClient, myActiveWalks])
  
  // 🔥 FIX AUDIT: Vérification de cohérence périodique des statuts de balade
  // Vérifie toutes les 30 secondes que le statut frontend correspond au backend
  // 🔥 AUDIT 2025 : Détecte aussi les balades trop longues (> 3h) et avertit l'utilisateur
  useEffect(() => {
    if (!isWalking || !user) return
    
    const consistencyCheckInterval = setInterval(() => {
      // Vérifier la cohérence pour chaque balade active
      Promise.all(
        myActiveWalks.map(walk => 
          walkStatusApi.getMyStatus(walk.pet_id).catch(() => null)
        )
      ).then(results => {
        results.forEach((status, index) => {
          if (!status) return
          const walk = myActiveWalks[index]
          if (!walk) return
          
          // Si le backend dit que la balade est terminée mais le frontend pense qu'elle est active
          if (status.data?.status !== 'walking_now' && walk.status === 'walking_now') {
            logger.warn('[LiveMap] Incohérence détectée: balade terminée côté backend mais active côté frontend', {
              petId: walk.pet_id,
              backendStatus: status.data?.status,
              frontendStatus: walk.status
            })
            // Invalider les queries pour forcer la synchronisation
            queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
          }
          
          // 🔥 AUDIT 2025 : Détecter les balades trop longues (> 3h) et avertir
          if (status.data?.status === 'walking_now' && status.data?.start_time) {
            try {
              const startTime = new Date(status.data.start_time)
              const now = new Date()
              const durationMinutes = Math.floor((now - startTime) / 60000)
              const maxDurationMinutes = 3 * 60 // 3 heures
              
              // Avertir si > 2h45 (15 min avant expiration)
              if (durationMinutes >= maxDurationMinutes - 15 && durationMinutes < maxDurationMinutes) {
                const remainingMinutes = maxDurationMinutes - durationMinutes
                toast(
                  `⏱️ Votre balade va expirer automatiquement dans ${remainingMinutes} min. Si vous êtes encore en balade, terminez-la manuellement.`,
                  {
                    duration: 8000,
                    icon: '⚠️',
                  }
                )
              }
              
              // Si > 3h, forcer la synchronisation (le backend devrait l'avoir expirée)
              if (durationMinutes >= maxDurationMinutes) {
                logger.warn('[LiveMap] Balade trop longue détectée, forcer synchronisation', {
                  petId: walk.pet_id,
                  durationMinutes
                })
                queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
              }
            } catch (error) {
              logger.warn('[LiveMap] Erreur vérification durée balade:', error)
            }
          }
        })
      }).catch(() => {
        // Ignorer les erreurs silencieusement
      })
    }, 30000) // Vérifier toutes les 30 secondes
    
    return () => clearInterval(consistencyCheckInterval)
  }, [isWalking, myActiveWalks, user, queryClient])

  // 🔥 COMPATIBILITÉ : Garder myWalkStatus pour les composants qui en dépendent (si activePetId existe)
  // Note: Peut être utilisé par d'autres composants, gardé pour compatibilité
  const { data: myWalkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!user && !!activePetId,
    staleTime: 0,
    refetchInterval: isRealtimeConnected ? false : 10000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  // Note: myWalkStatus peut être utilisé par d'autres composants enfants
  // eslint-disable-next-line no-unused-vars
  const myWalkStatus = useMemo(() => myWalkStatusData?.data || null, [myWalkStatusData?.data])

  // 🎨 UX POLISH : Le démarrage/arrêt de balade se fait uniquement via la quick action du Layout (QuickWalkButton)

  // 🔥 REFONTE UX/UI : État pour suivre les likes en cours (feedback visuel)
  // Déclaré avant la mutation pour éviter les erreurs de référence
  const [likingPetId, setLikingPetId] = useState(null)
  
  // 🔥 NOUVEAU : État pour gérer la sélection du chien qui like (si plusieurs chiens disponibles)
  const [petSelectorOpen, setPetSelectorOpen] = useState(false)
  const [pendingLike, setPendingLike] = useState(null) // { toPetId, source, likeType }
  
  // 🔥 NOUVEAU : Récupérer tous les chiens de l'utilisateur
  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) return { data: [] }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    staleTime: 5 * 60 * 1000, // 5 minutes
  })
  
  const myPets = useMemo(() => {
    return petsData?.data || []
  }, [petsData?.data])
  
  // 🔥 NOUVEAU : Chiens disponibles pour liker (en balade OU actifs)
  const availablePetsForLike = useMemo(() => {
    const available = []
    
    // Priorité 1 : Chiens en balade (temps réel)
    myActiveWalks.forEach(walk => {
      const pet = myPets.find(p => p.id === walk.pet_id)
      if (pet && !available.find(a => a.id === pet.id)) {
        available.push({ ...pet, isWalking: true })
      }
    })
    
    // Priorité 2 : Chien actif (si pas déjà en balade)
    if (activePetId) {
      const activePet = myPets.find(p => p.id === activePetId)
      if (activePet && !available.find(a => a.id === activePet.id)) {
        available.push({ ...activePet, isWalking: false })
      }
    }
    
    // Priorité 3 : Tous les autres chiens actifs
    myPets.forEach(pet => {
      if (pet.is_active && !available.find(a => a.id === pet.id)) {
        available.push({ ...pet, isWalking: false })
      }
    })
    
    return available
  }, [myPets, myActiveWalks, activePetId])

  // 🔥 NOUVEAU : Mutation pour liker depuis la carte avec source 'map'
  // Supporte 2 types : 'deferred' (différé, sans balade) et 'realtime' (temps réel, avec balade)
  // 🔥 NOUVEAU : Accepte fromPetId pour permettre de choisir le chien qui like
  const likeFromMapMutation = useMutation({
    mutationFn: async ({ toPetId, source = 'map', likeType = 'realtime', fromPetId = null }) => {
      // 🔥 NOUVEAU : Utiliser fromPetId si fourni, sinon utiliser activePetId ou le premier disponible
      let finalFromPetId = fromPetId
      
      if (!finalFromPetId) {
        // Si plusieurs chiens disponibles, utiliser le premier en balade ou le chien actif
        if (availablePetsForLike.length > 0) {
          // Priorité : chien en balade, sinon chien actif, sinon premier disponible
          const walkingPet = availablePetsForLike.find(p => p.isWalking)
          finalFromPetId = walkingPet?.id || activePetId || availablePetsForLike[0]?.id
        } else if (activePetId) {
          finalFromPetId = activePetId
        } else {
          throw new Error('Aucun animal disponible pour liker')
        }
      }
      
      if (!finalFromPetId) {
        throw new Error('Aucun animal disponible pour liker')
      }
      
      // 🔥 NOUVEAU : Envoyer like_type au backend (sera géré côté backend)
      const payload = {
        from_pet_id: finalFromPetId,
        to_pet_id: toPetId,
        is_liked: true,
        source: source,
      }
      // Ajouter like_type si différent de 'realtime' (pour compatibilité)
      if (likeType === 'deferred') {
        payload.like_type = 'deferred'
      }
      return await likeApi.like(payload)
    },
    onMutate: ({ toPetId }) => {
      // 🔥 FEEDBACK INSTANTANÉ : Mise à jour optimiste immédiate
      // L'état pending est déjà défini dans handleLikeFromMap, mais on le confirme ici
      setLikingPetId(toPetId)
      
      // 🔥 FEEDBACK INSTANTANÉ : Optimistic update du cache pour feedback immédiat
      queryClient.setQueryData(['likes'], (oldData) => {
        if (!oldData) return oldData
        const existingLikes = oldData.data || []
        // Vérifier si le like n'existe pas déjà
        if (existingLikes.some(like => like.pet_id === toPetId)) {
          return oldData
        }
        // Ajouter le like optimiste
        return {
          ...oldData,
          data: [...existingLikes, {
            id: `temp-${Date.now()}`,
            pet_id: toPetId,
            created_at: new Date().toISOString(),
            _isOptimistic: true
          }]
        }
      })
    },
    onSuccess: (data, variables) => {
      // 🔥 FEEDBACK INSTANTANÉ : Mise à jour immédiate de l'état
      setMapLikesToday(prev => [...prev, variables.toPetId])
      setLikingPetId(null)
      
      // 🔥 FEEDBACK INSTANTANÉ : Invalidation et refetch en arrière-plan
      queryClient.invalidateQueries({ queryKey: ['likes'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      // 🔥 NOUVEAU : Invalider sent-likes pour mettre à jour la liste des likes envoyés
      queryClient.invalidateQueries({ queryKey: ['sent-likes'] })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback de succès immédiat
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50])
      }
      
      // 🔥 NOUVEAU : Gérer différemment selon le type de like
      const likeType = variables.likeType || 'realtime'
      
      if (likeType === 'deferred') {
        // Like différé : intention, non intrusif, notifié plus tard
        toast.success('Intérêt enregistré. Tu seras notifié si c\'est réciproque.', {
          duration: 4000,
          icon: '💝',
          className: 'success-feedback'
        })
      } else {
        // Like temps réel : consentement actif, match instantané possible
        if (data?.match && data?.conversation_id) {
          // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback spécial pour match !
          if ('vibrate' in navigator) {
            navigator.vibrate([100, 50, 100, 50, 150])
          }
          
          // 🔥 FEEDBACK INSTANTANÉ : Toast de match avec animation
          toast.success(
            () => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                <div style={{ fontWeight: 600, fontSize: '1rem' }}>
                  🎉 Intérêt mutuel !
                </div>
                <div style={{ fontSize: '0.875rem', color: '#666' }}>
                  Vous pouvez maintenant échanger
                </div>
              </div>
            ),
            {
              duration: 5000,
              icon: '💬',
              position: 'top-center',
              className: 'match-notification', // Animation de célébration
            }
          )
          // Rediriger vers le chat après un court délai (permet de voir le toast)
          setTimeout(() => {
            navigate(`/chat/${data.conversation_id}?type=match`)
          }, 2000)
        } else {
          // 🔥 FEEDBACK INSTANTANÉ : Toast de succès discret mais visible
          toast.success('Intérêt envoyé. Si c\'est réciproque, vous pourrez échanger.', {
            duration: 3000,
            icon: '❤️',
            className: 'success-feedback', // Animation de succès
          })
        }
      }
    },
    onError: (error, variables) => {
      // 🔥 FEEDBACK INSTANTANÉ : Réinitialiser l'état pending immédiatement
      setLikingPetId(null)
      
      // 🔥 FEEDBACK INSTANTANÉ : Rollback de l'optimistic update
      if (variables?.toPetId) {
        queryClient.setQueryData(['likes'], (oldData) => {
          if (!oldData) return oldData
          const existingLikes = oldData.data || []
          // Retirer le like optimiste
          return {
            ...oldData,
            data: existingLikes.filter(like => !like._isOptimistic || like.pet_id !== variables.toPetId)
          }
        })
      }
      
      logger.error('[LiveMap] Erreur like:', error)
      const errorMsg = error?.response?.data?.error || error?.message || 'Erreur lors du like'
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(errorMsg, {
        duration: 3000,
        icon: '❌',
        className: 'error-feedback', // Animation d'erreur
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback pour erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  // 🔥 PHASE 6 : Helper pour haptic feedback
  const triggerHaptic = useCallback((type = 'light') => {
    if ('vibrate' in navigator) {
      switch (type) {
        case 'success':
          navigator.vibrate([50, 30, 50])
          break
        case 'error':
          navigator.vibrate([100, 50, 100])
          break
        case 'impact':
          navigator.vibrate(30)
          break
        default:
          navigator.vibrate(10)
      }
    }
  }, [])

  // 🔥 FEEDBACK INSTANTANÉ : Handler pour liker depuis la carte avec feedback immédiat
  // Supporte 2 types : 'deferred' (différé, sans balade) et 'realtime' (temps réel, avec balade)
  // 🔥 NOUVEAU : Gère la sélection du chien qui like si plusieurs disponibles
  const handleLikeFromMap = useCallback((petId, source = 'map', likeType = null, fromPetId = null) => {
    // Déterminer le type de like selon le contexte
    const finalLikeType = likeType || (isWalking ? 'realtime' : 'deferred')
    
    // 🔥 NOUVEAU : Vérifier si le chien a déjà été liké dans le matching
    if (likedPetIdsFromMatching.has(String(petId))) {
      triggerHaptic('error')
      toast.error('Tu as déjà marqué ton intérêt pour ce chien.', {
        duration: 4000,
        icon: 'ℹ️',
      })
      return
    }
    
    // 🔥 NOUVEAU : Limite différente selon le type de like
    if (finalLikeType === 'realtime') {
      // Like temps réel : limite de 2 par jour
      if (mapLikesToday.length >= 2) {
        triggerHaptic('error')
        toast.error('Tu as déjà marqué ton intérêt 2 fois aujourd\'hui.', {
          duration: 3000,
          icon: '⚠️',
        })
        return
      }
    } else {
      // Like différé : pas de limite stricte (intention, non intrusif)
      // Mais on vérifie quand même pour éviter les doublons
    }
    
    if (mapLikesToday.includes(petId)) {
      triggerHaptic('error')
      toast.error('Tu as déjà marqué ton intérêt pour ce profil aujourd\'hui', {
        duration: 2000,
        icon: '✓',
      })
      return
    }
    
    // 🔥 NOUVEAU : Vérifier qu'il y a au moins un chien disponible
    if (availablePetsForLike.length === 0) {
      triggerHaptic('error')
      toast.error('Active un chien pour marquer ton intérêt.', {
        duration: 3000,
        icon: '⚠️',
      })
      return
    }
    
    // 🔥 NOUVEAU : Si plusieurs chiens disponibles et fromPetId non spécifié, ouvrir le sélecteur
    if (availablePetsForLike.length > 1 && !fromPetId) {
      setPendingLike({ toPetId: petId, source, likeType: finalLikeType })
      setPetSelectorOpen(true)
      return
    }
    
    // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback + mise à jour optimiste immédiate
    triggerHaptic('impact')
    // Mettre à jour l'état pending immédiatement (avant la mutation)
    setLikingPetId(petId)
    likeFromMapMutation.mutate({ toPetId: petId, source, likeType: finalLikeType, fromPetId })
  }, [mapLikesToday, likeFromMapMutation, triggerHaptic, likedPetIdsFromMatching, isWalking, availablePetsForLike])
  
  // 🔥 NOUVEAU : Handler pour confirmer le like avec le chien sélectionné
  const handleConfirmLikeWithPet = useCallback((selectedPetId) => {
    if (!pendingLike) return
    
    setPetSelectorOpen(false)
    triggerHaptic('impact')
    setLikingPetId(pendingLike.toPetId)
    likeFromMapMutation.mutate({ 
      toPetId: pendingLike.toPetId, 
      source: pendingLike.source, 
      likeType: pendingLike.likeType,
      fromPetId: selectedPetId 
    })
    setPendingLike(null)
  }, [pendingLike, likeFromMapMutation, triggerHaptic])
  
  // 🔥 NOUVEAU : Handler pour liker depuis la balade (source: 'walk')
  const handleLikeFromWalk = useCallback((petId) => {
    handleLikeFromMap(petId, 'walk')
  }, [handleLikeFromMap])

  // 🎨 UX POLISH : Le démarrage/arrêt de balade se fait uniquement via la quick action du Layout (QuickWalkButton)

  // Détecter le type de connexion
  useEffect(() => {
    if ('connection' in navigator) {
      const updateConnection = () => {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
        if (conn) {
          const effectiveType = conn.effectiveType || '4g'
          setConnectionType(effectiveType === 'wifi' ? 'wifi' : effectiveType)
        }
      }
      updateConnection()
      if ('connection' in navigator) {
        const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection
        if (conn) {
          conn.addEventListener('change', updateConnection)
          return () => conn.removeEventListener('change', updateConnection)
        }
      }
    }
  }, [])

  // 🔥 PERFORMANCE : Détecter le niveau de batterie avec debounce pour éviter trop de mises à jour
  const batteryTimeoutRef = useRef(null)
  useEffect(() => {
    if ('getBattery' in navigator) {
      navigator.getBattery().then((battery) => {
        setBatteryLevel(Math.round(battery.level * 100))
        battery.addEventListener('levelchange', () => {
          // 🔥 PERFORMANCE : Debounce les mises à jour de batterie (500ms)
          if (batteryTimeoutRef.current) {
            clearTimeout(batteryTimeoutRef.current)
          }
          batteryTimeoutRef.current = setTimeout(() => {
            setBatteryLevel(Math.round(battery.level * 100))
          }, 500)
        })
      })
    }
    
    return () => {
      if (batteryTimeoutRef.current) {
        clearTimeout(batteryTimeoutRef.current)
      }
    }
  }, [])

  // 🔥 FIX CRITIQUE : Calculer l'intervalle de rafraîchissement adaptatif
  // Utiliser useMemo pour éviter les recalculs fréquents qui causent des boucles
  const refreshInterval = useMemo(() => {
    // 🔥 FIX : Désactiver polling si SSE connecté (évite consommation inutile)
    if (isRealtimeConnected) return false
    
    if (!mapVisible) return 30000 // 30 secondes si carte cachée (réduit de 2 minutes)

    // 🔥 FIX CRITIQUE : Réduire polling base à 2s pour données plus fraîches (voir nouveaux utilisateurs rapidement)
    // Base selon le type de statut (on utilise walking_now comme base)
    let baseInterval = 2000 // 2s pour walking_now (réduit pour voir nouveaux utilisateurs très rapidement)

    // Facteur zoom
    let zoomFactor = 1
    if (zoom < 12) zoomFactor = 2
    else if (zoom < 15) zoomFactor = 1
    else zoomFactor = 0.5

    // Facteur connexion
    let connectionFactor = 1
    if (connectionType === 'wifi') connectionFactor = 1
    else if (connectionType === '4g') connectionFactor = 1.5
    else connectionFactor = 2

    // Facteur batterie
    let batteryFactor = 1
    if (batteryLevel > 50) batteryFactor = 1
    else if (batteryLevel > 20) batteryFactor = 1.5
    else batteryFactor = 2

    return baseInterval * zoomFactor * connectionFactor * batteryFactor
  }, [mapVisible, zoom, connectionType, batteryLevel, isRealtimeConnected])

  // 🗺️ OPTIMISATION PERFORMANCE : Query pour les données de la carte avec cache intelligent
  // Permettre query même sans bounds (avec valeurs par défaut)
  const {
    data: mapData,
    isLoading,
    error: mapDataError,
    refetch: refetchMapData
  } = useQuery({
    queryKey: ['walk-status', 'map-data', bounds, zoom],
    queryFn: () => {
      // Si bounds pas encore défini, utiliser bounds par défaut (France entière)
      const queryBounds = bounds || {
        north: 51.5,
        south: 41.0,
        east: 10.0,
        west: -5.0
      }
      return walkStatusApi.getMapData({
        north: queryBounds.north,
        south: queryBounds.south,
        east: queryBounds.east,
        west: queryBounds.west,
        zoom: zoom || 6,
      })
    },
    enabled: !!user && mapVisible, // Ne plus dépendre de bounds !== null
    staleTime: isWalking ? 2000 : 10000, // 🔥 INSTANTANÉ PWA : Cache plus court (10s au lieu de 30s) pour données fraîches, 2s si en balade
    // 🔥 FIX CRITIQUE : Polling continu même après 30+ minutes de balade
    // Si SSE est connecté, pas de polling (SSE gère tout)
    // Si SSE n'est pas connecté ET qu'on est en balade, polling agressif (2s) pour voir nouveaux utilisateurs
    // Le polling continue indéfiniment tant que la query est active (pas de timeout)
    refetchInterval: isRealtimeConnected ? false : (isWalking ? 2000 : refreshInterval),
    refetchOnWindowFocus: true, // 🔥 INSTANTANÉ PWA : Refetch au focus pour données fraîches quand on revient
    refetchOnReconnect: true,
    refetchOnMount: true, // 🔥 FIX : Utiliser true au lieu de 'always' pour éviter les refetches excessifs
    retry: 1, // 🗺️ OPTIMISATION : Réduire les retries pour chargement plus rapide
    // 🔥 INSTANTANÉ PWA : Cache persistant pour données immédiates au retour
    gcTime: 10 * 60 * 1000, // Garder en cache 10 minutes pour PWA (données disponibles même après navigation)
    // 🔥 AUDIT 2025 : Optimisation - Ne pas refetch si on est en train de scroller/déplacer la carte
    refetchIntervalInBackground: false, // Ne pas refetch si l'onglet n'est pas actif
    // 🗺️ OPTIMISATION : Placeholder data pour affichage immédiat
    // 🔥 DONNÉES DB : Utilise uniquement les données précédentes de l'API (pas de données fake)
    // Cela permet d'afficher les données en cache pendant le refetch, garantissant la continuité visuelle
    placeholderData: (previousData) => previousData,
    // 🔥 FIX AUDIT: Gestion d'erreur pour éviter crash silencieux
    onError: (error) => {
      logger.warn('[LiveMap] Erreur chargement données carte:', {
        error: error?.message || error,
        response: error?.response?.data,
        status: error?.response?.status
      })
      // Ne pas bloquer l'UI, utiliser les données en cache si disponibles
    },
  })

  // 🔥 FIX : Écouter les événements walk-status-changed SANS créer de boucle infinie
  // 🔥 FIX CRITIQUE : Ce handler fonctionne même après 30+ minutes de balade
  // L'event listener reste actif tant que le composant est monté (pas de timeout)
  // 🔥 FIX BOUCLE INFINIE : Utiliser le système de protection global
  useEffect(() => {
    const handleWalkStatusChanged = (event) => {
      logger.debug('[LiveMap] Invalidation walk-status-changed', { 
        source: event?.detail?.source,
        eventId: event?.detail?.eventId 
      })
        
        // 🔥 FIX BOUCLE : Invalider seulement les queries actives (pas de refetch manuel)
        // React Query refetch automatiquement si la query est active
      // Le système de protection garantit qu'on ne traite pas le même événement deux fois
        queryClient.invalidateQueries({ 
          queryKey: ['walk-status', 'map-data'], 
          exact: false,
          refetchType: 'active' // 🔥 FIX BOUCLE : Utiliser 'active' uniquement
        })
        
        // Ne PAS faire de refetchQueries manuel - l'invalidation suffit
        // Cela évite les boucles infinies
    }
    
    // 🔥 FIX BOUCLE : Utiliser safeAddEventListener pour protection automatique contre les boucles
    const cleanup = safeAddEventListener('walk-status-changed', handleWalkStatusChanged, 2000)
    
    return cleanup
  }, [queryClient])

  // 🔥 FIX : Handler Escape pour fermer les modals (état vide et indicateur de visibilité)
  useEffect(() => {
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        if (_emptyStateModalOpen) {
          _setEmptyStateModalOpen(false)
        }
        if (_visibilityModalOpen) {
          _setVisibilityModalOpen(false)
        }
      }
    }
    
    // 🔥 AUDIT 2025 : Toujours écouter Escape (même si modals fermés, pour fermer drawers)
    window.addEventListener('keydown', handleEscape)
    return () => {
      window.removeEventListener('keydown', handleEscape)
    }
  }, [_emptyStateModalOpen, _visibilityModalOpen, drawerLeftOpen, drawerRightOpen]) // 🔥 AUDIT 2025 : Dépendances correctes pour éviter re-renders inutiles

  // 🔥 STABILITÉ : Mémoïser les données pour éviter les recréations de marqueurs
  // Cela empêche les marqueurs de bouger inutilement
  const walkingNowZones = useMemo(() => {
    const data = Array.isArray(mapData?.data?.walking_now) ? mapData.data.walking_now : 
                 Array.isArray(mapData?.walking_now) ? mapData.walking_now : []
    // 🔥 FIX AUDIT: Protection robuste - vérifier que data est un array avant filter
    if (!Array.isArray(data)) return []
    // Filtrer uniquement les zones de densité valides
    return data.filter(item => item && item.type === 'density_zone')
  }, [mapData])
  
  // 👥 LISTE B : Extraire les utilisateurs individuels depuis les zones pour la liste
  // 🔥 DONNÉES API : Utilise walkingNowZones qui vient de mapData.data.walking_now (API)
  // 🎯 VISION PRODUIT : Filtrer UNIQUEMENT les chiens en balade si l'utilisateur est en balade
  const walkingNowUsers = useMemo(() => {
    const users = []
    // 🔥 FIX AUDIT: Protection robuste contre données invalides 
    if (!Array.isArray(walkingNowZones)) return []
    
    walkingNowZones.forEach(zone => {
      if (!zone || !zone.users) return
      if (!Array.isArray(zone.users)) return
      
      zone.users.forEach(userItem => {
        // 🔥 FIX AUDIT: Vérifier que user est valide avant d'ajouter
        if (!userItem || !userItem.pet_id) return
        
        // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
        if (userItem.user_id === user?.id) return
        
        // Ajouter la distance de la zone à l'utilisateur
        users.push({
          ...userItem,
          distance_km: zone.distance_km || 999,
          zone_id: `${zone.lat || 0}-${zone.lon || 0}`
        })
      })
    })
    // Trier par distance
    return users.sort((a, b) => (a.distance_km || 999) - (b.distance_km || 999))
  }, [walkingNowZones, user?.id])
  
  // 🗺️ ZONES DE DENSITÉ : Filtrer available_today pour ne garder que les zones de densité
  // 🔥 DONNÉES API : mapData vient de walkStatusApi.getMapData() (ligne 738)
  const availableTodayZones = useMemo(() => {
    const data = Array.isArray(mapData?.data?.available_today) ? mapData.data.available_today : 
                 Array.isArray(mapData?.available_today) ? mapData.available_today : []
    // 🔥 FIX AUDIT: Protection robuste - vérifier que data est un array avant filter
    if (!Array.isArray(data)) return []
    // Filtrer uniquement les zones de densité valides
    return data.filter(item => item && item.type === 'density_zone')
  }, [mapData])
  
  // 🔥 DONNÉES API : planned vient directement de mapData.data.planned (API)
  const planned = useMemo(() => {
    const data = Array.isArray(mapData?.data?.planned) ? mapData.data.planned : 
                 Array.isArray(mapData?.planned) ? mapData.planned : []
    // 🔥 FIX AUDIT: Protection robuste - vérifier que data est un array avant sort
    if (!Array.isArray(data)) return []
    // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
    const filtered = data.filter(item => item && item.user_id !== user?.id)
    // 🔥 STABILITÉ : Trier par ID pour garantir un ordre stable et éviter les recréations
    return filtered.sort((a, b) => (a?.id || '').localeCompare(b?.id || ''))
  }, [mapData, user?.id])
  
  // 🎯 VISION PRODUIT : Zones d'habitude de balade (générées automatiquement)
  // Zones où les gens ont l'habitude de se balader, calculées à partir de l'historique
  const frequentWalkingZones = useMemo(() => {
    const data = Array.isArray(mapData?.data?.frequent_walking_zones) ? mapData.data.frequent_walking_zones : 
                 Array.isArray(mapData?.frequent_walking_zones) ? mapData.frequent_walking_zones : []
    // 🔥 FIX AUDIT: Protection robuste - vérifier que data est un array avant filter
    if (!Array.isArray(data)) return []
    // Filtrer uniquement les zones de type frequent_walking_zone valides
    return data.filter(item => item && item.type === 'frequent_walking_zone')
  }, [mapData])
  
  // 🎯 VISION PRODUIT : Filtrer les zones affichées selon l'état de balade
  // Si EN BALADE : afficher UNIQUEMENT les chiens en balade (walkingNowZones)
  // Si PAS EN BALADE : afficher les chiens disponibles (availableTodayZones) + planifiés (planned)
  // Zones d'habitude : toujours affichées (visibles mais discrètes)
  const visibleZonesForMap = useMemo(() => {
    if (isWalking) {
      // EN BALADE : Uniquement les chiens en balade
      return {
        walkingNow: walkingNowZones,
        availableToday: [],
        planned: [],
        frequentWalking: frequentWalkingZones // Zones d'habitude toujours visibles
      }
    } else {
      // PAS EN BALADE : Chiens disponibles + planifiés
      return {
        walkingNow: [],
        availableToday: availableTodayZones,
        planned: planned,
        frequentWalking: frequentWalkingZones // Zones d'habitude toujours visibles
      }
    }
  }, [isWalking, walkingNowZones, availableTodayZones, planned, frequentWalkingZones])
  
  // 👥 LISTE A : Extraire les utilisateurs individuels depuis les zones pour la liste
  // 🔥 DONNÉES API : Utilise availableTodayZones qui vient de mapData.data.available_today (API)
  const availableTodayUsers = useMemo(() => {
    const users = []
    // 🔥 FIX AUDIT: Protection robuste contre données invalides
    if (!Array.isArray(availableTodayZones)) return []
    
    availableTodayZones.forEach(zone => {
      if (!zone || !zone.users) return
      if (!Array.isArray(zone.users)) return
      
      zone.users.forEach(userItem => {
        // 🔥 FIX AUDIT: Vérifier que user est valide avant d'ajouter
        if (!userItem || !userItem.pet_id) return
        
        // 🔥 FIX PROD : Exclure l'utilisateur actuel (ne peut pas être intéressé par lui-même)
        if (userItem.user_id === user?.id) return
        
        // Ajouter la distance de la zone à l'utilisateur
        users.push({
          ...userItem,
          distance_km: zone.distance_km || 999,
          zone_id: `${zone.lat || 0}-${zone.lon || 0}`
        })
      })
    })
    // Trier par distance
    return users.sort((a, b) => (a.distance_km || 999) - (b.distance_km || 999))
  }, [availableTodayZones, user?.id])
  
  // 🎯 VISION PRODUIT : Matching passif limité à 3 profils/jour
  // Suivre les profils vus aujourd'hui dans localStorage
  const PASSIVE_MATCHING_LIMIT = 3
  const PASSIVE_MATCHING_STORAGE_KEY = `passive_matching_seen_${user?.id || 'global'}_${new Date().toDateString()}`
  
  const [passiveMatchingSeenToday, setPassiveMatchingSeenToday] = useState(() => {
    try {
      const stored = localStorage.getItem(PASSIVE_MATCHING_STORAGE_KEY)
      if (stored) {
        const data = JSON.parse(stored)
        // Vérifier que c'est bien aujourd'hui
        if (data.date === new Date().toDateString()) {
          return new Set(data.petIds || [])
        }
      }
      return new Set()
    } catch {
      return new Set()
    }
  })
  
  // Sauvegarder dans localStorage
  useEffect(() => {
    try {
      localStorage.setItem(PASSIVE_MATCHING_STORAGE_KEY, JSON.stringify({
        date: new Date().toDateString(),
        petIds: Array.from(passiveMatchingSeenToday)
      }))
    } catch {
      // Ignorer les erreurs de localStorage
    }
  }, [passiveMatchingSeenToday, PASSIVE_MATCHING_STORAGE_KEY])
  
  // Handler pour marquer un profil comme vu
  const handlePassiveMatchingSeen = useCallback((petId) => {
    if (petId) {
      setPassiveMatchingSeenToday(prev => new Set([...prev, String(petId)]))
    }
  }, [])
  
  // 🎯 SYSTÈME INTELLIGENT : 1 profil actif par jour (période d'un mois)
  // Sélection intelligente parmi les profils actifs dans le dernier mois
  const INTELLIGENT_PROFILE_STORAGE_KEY = `intelligent_profile_${user?.id || 'global'}_${new Date().toDateString()}`
  const INTELLIGENT_PROFILE_CHOICE_KEY = `intelligent_profile_choice_${user?.id || 'global'}_${new Date().toDateString()}`
  
  // 🎯 MODAL PROFIL DU JOUR : État pour afficher la modal à la connexion
  const [showIntelligentProfileModal, setShowIntelligentProfileModal] = useState(false)
  
  // Vérifier si l'utilisateur a déjà fait un choix pour le profil du jour
  const intelligentProfileChoice = useMemo(() => {
    try {
      const stored = localStorage.getItem(INTELLIGENT_PROFILE_CHOICE_KEY)
      if (stored) {
        const data = JSON.parse(stored)
        if (data.date === new Date().toDateString()) {
          return data.choice // 'interested' | 'not_interested' | null
        }
      }
      return null
    } catch {
      return null
    }
  }, [INTELLIGENT_PROFILE_CHOICE_KEY])
  
  // Fonction de scoring intelligente pour sélectionner le meilleur profil
  const calculateProfileScore = useCallback((profile) => {
    if (!profile || !profile.pet_id) return 0
    
    let score = 0
    
    // 1. Score de distance (plus proche = meilleur score, max 50 points)
    if (profile.distance_km !== undefined && profile.distance_km !== null) {
      const distance = profile.distance_km
      if (distance <= 1) score += 50
      else if (distance <= 3) score += 40
      else if (distance <= 5) score += 30
      else if (distance <= 10) score += 20
      else if (distance <= 20) score += 10
      else score += 5
    }
    
    // 2. Score d'activité récente (basé sur last_updated si disponible, max 30 points)
    if (profile.last_updated) {
      try {
        const lastUpdated = new Date(profile.last_updated)
        const now = new Date()
        const daysSinceUpdate = (now - lastUpdated) / (1000 * 60 * 60 * 24)
        
        if (daysSinceUpdate <= 1) score += 30
        else if (daysSinceUpdate <= 3) score += 25
        else if (daysSinceUpdate <= 7) score += 20
        else if (daysSinceUpdate <= 14) score += 15
        else if (daysSinceUpdate <= 30) score += 10
        else score += 5
      } catch {
        // Ignorer les erreurs de parsing de date
      }
    } else {
      // Si pas de last_updated, donner un score moyen
      score += 15
    }
    
    // 3. Score de complétude du profil (max 20 points)
    let completenessScore = 0
    if (profile.pet_picture) completenessScore += 10
    if (profile.pet_name) completenessScore += 5
    if (profile.owner_name || (profile.first_name && profile.last_name)) completenessScore += 5
    score += completenessScore
    
    // 4. Bonus pour profils non likés (max 10 points)
    if (profile.pet_id && !likedPetIdsFromMatching.has(String(profile.pet_id))) {
      score += 10
    }
    
    return score
  }, [likedPetIdsFromMatching])
  
  // Sélectionner intelligemment 1 profil par jour parmi tous les profils disponibles
  const intelligentProfile = useMemo(() => {
    if (!user || availableTodayUsers.length === 0) return null
    
    try {
      // Vérifier si un profil a déjà été sélectionné aujourd'hui
      const stored = localStorage.getItem(INTELLIGENT_PROFILE_STORAGE_KEY)
      if (stored) {
        const data = JSON.parse(stored)
        if (data.date === new Date().toDateString() && data.profile) {
          // Vérifier que le profil sélectionné est toujours disponible
          const stillAvailable = availableTodayUsers.find(u => 
            u.pet_id === data.profile.pet_id && u.user_id === data.profile.user_id
          )
          if (stillAvailable) {
            return stillAvailable
          }
        }
      }
      
      // Filtrer les profils déjà vus aujourd'hui (matching passif)
      const unseenProfiles = availableTodayUsers.filter(profile => 
        profile.pet_id && 
        !passiveMatchingSeenToday.has(String(profile.pet_id)) &&
        !likedPetIdsFromMatching.has(String(profile.pet_id))
      )
      
      if (unseenProfiles.length === 0) return null
      
      // Calculer le score pour chaque profil
      const profilesWithScores = unseenProfiles.map(profile => ({
        ...profile,
        score: calculateProfileScore(profile)
      }))
      
      // Trier par score décroissant
      profilesWithScores.sort((a, b) => b.score - a.score)
      
      // Sélectionner le profil avec le meilleur score
      // Mais ajouter un peu de variété : parfois prendre le 2ème ou 3ème meilleur
      // pour éviter toujours le même profil
      // 🔥 FIX ESLINT : Utiliser un seed déterministe basé sur la date pour une sélection pure
      const topProfiles = profilesWithScores.slice(0, Math.min(5, profilesWithScores.length))
      if (topProfiles.length === 0) return null
      
      // Générer un seed déterministe basé sur la date du jour pour une sélection variée mais pure
      const today = new Date().toDateString()
      let seed = 0
      for (let i = 0; i < today.length; i++) {
        seed = ((seed << 5) - seed) + today.charCodeAt(i)
        seed = seed & seed // Convertir en 32-bit entier
      }
      // Utiliser le seed pour sélectionner un index de manière déterministe
      const maxIndex = Math.min(3, topProfiles.length)
      const selectedIndex = Math.abs(seed) % maxIndex
      const selectedProfile = topProfiles[selectedIndex]
      
      // Stocker le profil sélectionné pour aujourd'hui
      if (selectedProfile) {
        localStorage.setItem(INTELLIGENT_PROFILE_STORAGE_KEY, JSON.stringify({
          date: new Date().toDateString(),
          profile: {
            pet_id: selectedProfile.pet_id,
            user_id: selectedProfile.user_id
          }
        }))
      }
      
      return selectedProfile || null
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors de la sélection intelligente du profil:', error)
      return null
    }
  }, [availableTodayUsers, user, passiveMatchingSeenToday, likedPetIdsFromMatching, calculateProfileScore, INTELLIGENT_PROFILE_STORAGE_KEY])
  
  // Filtrer les profils disponibles pour le matching passif (max 3/jour)
  // 🔥 FIX : Exclure le profil du jour des profils actifs récemment
  // Déplacé ICI après intelligentProfile pour éviter l'erreur de référence
  const passiveMatchingProfiles = useMemo(() => {
    // Filtrer les profils déjà vus aujourd'hui ET exclure le profil du jour
    const unseenProfiles = availableTodayUsers.filter(user => {
      if (!user.pet_id) return false
      if (passiveMatchingSeenToday.has(String(user.pet_id))) return false
      // 🔥 FIX : Exclure le profil du jour des profils actifs récemment
      if (intelligentProfile && user.pet_id === intelligentProfile.pet_id && user.user_id === intelligentProfile.user_id) {
        return false
      }
      return true
    })
    // Limiter à 3 profils/jour
    const limited = unseenProfiles.slice(0, PASSIVE_MATCHING_LIMIT)
    
    // 🔥 DEBUG : Logger pour diagnostiquer
    logger.debug('[LiveMap] Profils actifs récemment:', {
      totalAvailable: availableTodayUsers.length,
      unseenCount: unseenProfiles.length,
      limitedCount: limited.length,
      intelligentProfileId: intelligentProfile?.pet_id
    })
    
    return limited
  }, [availableTodayUsers, passiveMatchingSeenToday, intelligentProfile])
  
  // Handler pour enregistrer le choix de l'utilisateur
  const handleIntelligentProfileChoice = useCallback((choice) => {
    if (!intelligentProfile) return
    
    try {
      logger.debug('[LiveMap] Choix profil du jour:', choice)
      
      localStorage.setItem(INTELLIGENT_PROFILE_CHOICE_KEY, JSON.stringify({
        date: new Date().toDateString(),
        choice: choice, // 'interested' | 'not_interested'
        pet_id: intelligentProfile.pet_id,
        user_id: intelligentProfile.user_id
      }))
      
      // Si intéressé, liker automatiquement
      if (choice === 'interested' && activePetId && intelligentProfile.pet_id) {
        handleLikeFromMap(intelligentProfile.pet_id, 'map', 'deferred')
        handlePassiveMatchingSeen(intelligentProfile.pet_id)
      }
      
      // 🔥 FIX : Fermer le modal immédiatement
      setShowIntelligentProfileModal(false)
      
      // 🔥 FIX : Nettoyer les overlays qui pourraient traîner après un court délai
      setTimeout(() => {
        const overlays = document.querySelectorAll('.intelligent-profile-modal-overlay')
        overlays.forEach(overlay => {
          if (overlay && overlay.parentNode) {
            overlay.remove()
          }
        })
      }, 100)
    } catch (error) {
      logger.warn('[LiveMap] Erreur lors de la sauvegarde du choix:', error)
      // 🔥 FIX : Fermer le modal même en cas d'erreur
      setShowIntelligentProfileModal(false)
    }
  }, [intelligentProfile, activePetId, handleLikeFromMap, handlePassiveMatchingSeen, INTELLIGENT_PROFILE_CHOICE_KEY])
  
  // Afficher la modal à la connexion si le profil du jour existe et qu'aucun choix n'a été fait
  // 🔥 FIX : Ne pas dépendre de isLoading qui peut rester true trop longtemps
  // Utiliser plutôt la présence de mapData pour savoir si les données sont chargées
  useEffect(() => {
    // 🔥 DEBUG : Logger les conditions pour diagnostiquer
    const hasMapData = !!mapData
    const shouldShow = intelligentProfile && !intelligentProfileChoice && hasMapData && user
    
    logger.debug('[LiveMap] Conditions modal profil du jour:', {
      hasIntelligentProfile: !!intelligentProfile,
      intelligentProfileId: intelligentProfile?.pet_id,
      intelligentProfileChoice,
      hasMapData,
      hasUser: !!user,
      shouldShow
    })
    
    if (shouldShow) {
      // Attendre un court délai pour que l'app soit chargée
      const timer = setTimeout(() => {
        logger.debug('[LiveMap] Ouverture modal profil du jour')
        setShowIntelligentProfileModal(true)
      }, 1000)
      return () => clearTimeout(timer)
    } else {
      // 🔥 FIX : S'assurer que le modal est fermé si les conditions ne sont pas remplies
      if (showIntelligentProfileModal) {
        logger.debug('[LiveMap] Fermeture modal profil du jour (conditions non remplies)')
        setShowIntelligentProfileModal(false)
      }
    }
  }, [intelligentProfile, intelligentProfileChoice, mapData, user, showIntelligentProfileModal])

  // 🔥 FIX : Protection pour fermer automatiquement les modals bloquants après un délai
  // Évite que les modals restent ouverts et bloquent les interactions
  useEffect(() => {
    if (showIntelligentProfileModal) {
      // Fermer automatiquement après 30 secondes si l'utilisateur n'a pas fait de choix
      const autoCloseTimer = setTimeout(() => {
        if (showIntelligentProfileModal && intelligentProfile) {
          logger.debug('[LiveMap] Fermeture automatique du modal profil du jour après 30s')
          handleIntelligentProfileChoice('not_interested')
        }
      }, 30000)
      return () => clearTimeout(autoCloseTimer)
    }
  }, [showIntelligentProfileModal, intelligentProfile, handleIntelligentProfileChoice])

  // 🔥 FIX : S'assurer que le modal se ferme correctement et ne bloque pas les interactions
  // Vérifier périodiquement que le modal est bien fermé si showIntelligentProfileModal est false
  useEffect(() => {
    if (!showIntelligentProfileModal) {
      // Si le modal est censé être fermé, s'assurer qu'il n'y a pas d'overlay qui traîne
      // Utiliser requestAnimationFrame pour s'assurer que le DOM est à jour
      requestAnimationFrame(() => {
        const overlays = document.querySelectorAll('.intelligent-profile-modal-overlay')
        overlays.forEach(overlay => {
          if (overlay && overlay.parentNode) {
            // 🔥 FIX : Forcer la suppression avec display: none avant de retirer du DOM
            overlay.style.display = 'none'
            overlay.style.pointerEvents = 'none'
            overlay.remove()
          }
        })
        
        // 🔥 FIX : S'assurer aussi que la carte peut recevoir les clics
        const mapContainer = document.getElementById(mapContainerId)
        if (mapContainer) {
          mapContainer.style.pointerEvents = 'auto'
        }
      })
    }
  }, [showIntelligentProfileModal, mapContainerId])

  // 🔥 FIX : Protection pour fermer automatiquement le pet selector après un délai
  useEffect(() => {
    if (petSelectorOpen) {
      const autoCloseTimer = setTimeout(() => {
        if (petSelectorOpen) {
          setPetSelectorOpen(false)
          setPendingLike(null)
        }
      }, 60000) // 1 minute
      return () => clearTimeout(autoCloseTimer)
    }
  }, [petSelectorOpen])
  
  // 🗺️ CARTE = ZONES UNIQUEMENT : Plus de marqueurs individuels, uniquement zones
  
  // 🔥 STABILITÉ : Mémoïser les états pour éviter les recréations d'overlays
  // 🎯 VISION PRODUIT : Utiliser visibleZonesForMap pour filtrer selon l'état
  const isEmptyState = useMemo(() => {
    return !isLoading && 
           visibleZonesForMap.walkingNow.length === 0 && 
           visibleZonesForMap.availableToday.length === 0 && 
           visibleZonesForMap.planned.length === 0
  }, [isLoading, visibleZonesForMap])
  
  // 🎯 LISTE A (DIFFÉRÉE) : Accessible SANS balade - "Chiens autour de moi" - PANneau GAUCHE
  // 🎯 LISTE B (TEMPS RÉEL) : Accessible UNIQUEMENT en balade - "Chiens en balade près de moi" - PANneau DROITE
  // 🎯 LOGIQUE AFFICHAGE : Liste A visible selon le choix du profil du jour et l'état de balade
  // 🔥 FIX : Toujours afficher la liste A si on a des données (profil du jour ou profils actifs)
  const hasDataForLeftDrawer = useMemo(() => {
    // 🔥 FIX : Afficher la liste A si on a des données à afficher (profil du jour OU profils actifs)
    const hasIntelligentProfile = !!intelligentProfile && !intelligentProfileChoice
    const hasPassiveProfiles = passiveMatchingProfiles.length > 0
    const hasPlanned = visibleZonesForMap.planned.length > 0
    
    // Afficher si on a au moins une de ces données ET qu'on n'est pas en balade
    const shouldShow = (hasIntelligentProfile || hasPassiveProfiles || hasPlanned) && !isWalking
    
    // 🔥 DEBUG : Logger pour diagnostiquer
    logger.debug('[LiveMap] Conditions liste A:', {
      hasIntelligentProfile,
      hasPassiveProfiles,
      hasPlanned,
      isWalking,
      intelligentProfileChoice,
      shouldShow
    })
    
    return shouldShow
  }, [intelligentProfile, intelligentProfileChoice, passiveMatchingProfiles.length, visibleZonesForMap.planned.length, isWalking])
  
  // Vérifier s'il y a des données à afficher dans la liste A
  // 🎯 VISION PRODUIT : Utiliser visibleZonesForMap
  const hasDataInLeftDrawer = useMemo(() => {
    return availableTodayUsers.length > 0 || visibleZonesForMap.planned.length > 0
  }, [availableTodayUsers.length, visibleZonesForMap.planned.length])
  
  const hasDataForRightDrawer = useMemo(() => {
    // 🔥 FIX : Liste B accessible dès qu'on est en balade, même s'il n'y a pas encore d'autres utilisateurs
    // L'utilisateur doit pouvoir voir le drawer et le bouton pour savoir qu'il est en balade
    // et voir la liste (même vide) pour comprendre qu'il est le seul pour l'instant
    return isWalking
  }, [isWalking])
  
  // 🧭 PREMIER LANCEMENT : Tooltip unique affiché une seule fois
  const [showFirstLaunchTooltip, setShowFirstLaunchTooltip] = useState(false)
  
  useEffect(() => {
    // Vérifier si le tooltip a déjà été affiché
    const hasSeenTooltip = localStorage.getItem('live-map-first-launch-tooltip-seen')
    if (!hasSeenTooltip && !isWalking && !!user && !!activePetId) {
      // Afficher après un court délai pour que la carte soit chargée
      const timeoutId = setTimeout(() => {
        setShowFirstLaunchTooltip(true)
      }, 1500)
      return () => clearTimeout(timeoutId)
    }
  }, [isWalking, user, activePetId])
  
  const handleDismissFirstLaunchTooltip = useCallback(() => {
    setShowFirstLaunchTooltip(false)
    localStorage.setItem('live-map-first-launch-tooltip-seen', 'true')
  }, [])
  
  // 🔥 STABILITÉ : Mémoïser toutes les conditions d'affichage pour éviter les recréations
  // 🎯 UX : Masqués par défaut pour ne pas bombarder l'utilisateur
  const _showVisibilityIndicator = useMemo(() => {
    return isWalking && !!user
  }, [isWalking, user])
  
  const _showLikesCounter = useMemo(() => {
    return !!user && !!activePetId
  }, [user, activePetId])
  
  // 🎯 MODAL LISTE : showStartWalkButton non utilisé pour l'instant (CTA commenté)
  // const showStartWalkButton = useMemo(() => {
  //   return !isWalking && !!user && !!activePetId
  // }, [isWalking, user, activePetId])
  
  const _showEmptyStateCTA = useMemo(() => {
    return !isWalking && !!user && !!activePetId
  }, [isWalking, user, activePetId])
  
  // 🔥 STABILITÉ : Mémoïser la classe du compteur de likes pour éviter les recréations
  const _likesCounterClass = useMemo(() => {
    return `likes-counter-floating ${mapLikesToday.length >= 2 ? 'exhausted' : ''}`
  }, [mapLikesToday.length])
  
  
  // 🎯 MODAL LISTE : Ouvrir automatiquement le drawer quand on démarre une balade (une seule fois)
  // Note: Pour Liste A (différée), l'utilisateur ouvre manuellement
  // Pour Liste B (temps réel), on peut ouvrir automatiquement quand on démarre une balade
  // 🔥 FIX : Ouvrir automatiquement dès le démarrage de la balade, même s'il n'y a pas encore d'autres utilisateurs
  const drawerRightAutoOpenedRef = useRef(false)
  useEffect(() => {
    // Ouvrir automatiquement le panneau droit (Liste B) dès qu'on démarre une balade
    if (isWalking && !drawerRightAutoOpenedRef.current) {
      // Utiliser setTimeout pour éviter les cascades de rendu
      setTimeout(() => {
        setDrawerRightOpen(true)
        drawerRightAutoOpenedRef.current = true
      }, 100)
    }
    // Réinitialiser le flag quand on arrête la balade
    if (!isWalking) {
      drawerRightAutoOpenedRef.current = false
    }
  }, [isWalking])
  
  // 🔥 FIX : Logger seulement en mode développement (éviter pollution logs production)
  useEffect(() => {
    if (import.meta.env.DEV && mapData && visibleZonesForMap.walkingNow.length === 0 && (visibleZonesForMap.availableToday.length > 0 || visibleZonesForMap.planned.length > 0) && availableTodayZones.length > 0) {
      logger.debug('[LiveMap] walking_now vide mais autres données présentes:', {
        mapDataKeys: Object.keys(mapData || {}),
        dataKeys: Object.keys(mapData?.data || {}),
        availableTodayZones: availableTodayZones.length,
        planned: visibleZonesForMap.planned.length
      })
    }
  }, [mapData, visibleZonesForMap, availableTodayZones.length])

  // 🎯 VISION PRODUIT : Indicateur d'état clair (EN BALADE / PAS EN BALADE)
  const walkStatusBadge = useMemo(() => {
    if (isWalking) {
      return {
        emoji: '🟢',
        text: 'EN BALADE',
        color: '#10B981',
        bgColor: 'rgba(16, 185, 129, 0.1)',
        borderColor: 'rgba(16, 185, 129, 0.3)'
      }
    }
    return {
      emoji: '⚪',
      text: 'PAS EN BALADE',
      color: '#6B7280',
      bgColor: 'rgba(107, 114, 128, 0.1)',
      borderColor: 'rgba(107, 114, 128, 0.2)'
    }
  }, [isWalking])

  // 🎯 VISION PRODUIT : Messages d'état vide selon l'état et l'heure
  // 🎯 UX : Masqué par défaut pour ne pas bombarder l'utilisateur
  // 🔥 AUDIT 2025 : Amélioration pour cas edge (0 users, 1 user, permissions)
  const _emptyStateMessage = useMemo(() => {
    if (isLoading) return null
    
    const hour = new Date().getHours()
    const isPeakHours = hour >= 17 && hour <= 19
    
    if (isWalking) {
      if (walkingNowUsers.length === 0) {
        // 🔥 AUDIT 2025 : Message amélioré pour cas "seul en balade"
        return {
          title: "Tu es le seul en balade pour l'instant",
          message: "Les autres utilisateurs te verront bientôt sur la carte. Continue ta balade !",
          cta: null
        }
      }
      return null // Pas d'état vide si des utilisateurs sont visibles
    } else {
      // PAS EN BALADE
      if (visibleZonesForMap.walkingNow.length === 0 && visibleZonesForMap.availableToday.length === 0) {
        // 🔥 AUDIT 2025 : Message amélioré avec guidance selon l'heure
        const message = isPeakHours 
          ? "Les balades sont plus actives entre 17h et 19h. Lance ta balade pour apparaître sur la carte !"
          : "Active ta balade pour te rendre visible et rencontrer d'autres chiens dans ton quartier."
        
        return {
          title: "Sois le premier en balade dans ce quartier",
          message: message,
          cta: "Je suis en balade"
        }
      }
      return null
    }
  }, [isLoading, isWalking, walkingNowUsers.length, visibleZonesForMap])

  // 🔥 FIX : Debounce sur les changements de bounds pour éviter trop de requêtes
  // Note: boundsTimeoutRef est déjà déclaré plus haut (ligne 178)
  // 🔥 PERFORMANCE : Debounce optimisé pour les changements de bounds (500ms pour réduire les requêtes)
  const lastBoundsUpdateRef = useRef(0)
  const handleBoundsChange = useCallback((newBounds, newZoom) => {
    // 🔥 FIX : Valider les bounds avant de les utiliser
    if (!newBounds || 
        typeof newBounds.north !== 'number' || typeof newBounds.south !== 'number' ||
        typeof newBounds.east !== 'number' || typeof newBounds.west !== 'number' ||
        isNaN(newBounds.north) || isNaN(newBounds.south) ||
        isNaN(newBounds.east) || isNaN(newBounds.west) ||
        newBounds.north <= newBounds.south || newBounds.east <= newBounds.west) {
      logger.warn('[LiveMap] Bounds invalides ignorés:', newBounds)
      return
    }
    
    // 🔥 FIX BOUCLE : Throttle global pour éviter les mises à jour trop fréquentes (minimum 1 seconde)
    const now = Date.now()
    const timeSinceLastUpdate = now - lastBoundsUpdateRef.current
    if (timeSinceLastUpdate < 1000 && bounds) {
      // Trop tôt depuis la dernière mise à jour, ignorer
      return
    }
    
    // Vérifier si les bounds ont vraiment changé significativement
    if (bounds) {
      const boundsChanged = 
        Math.abs(bounds.north - newBounds.north) > 0.01 ||
        Math.abs(bounds.south - newBounds.south) > 0.01 ||
        Math.abs(bounds.east - newBounds.east) > 0.01 ||
        Math.abs(bounds.west - newBounds.west) > 0.01
      
      if (!boundsChanged && zoom === newZoom) {
        // Pas de changement significatif, ignorer
        return
      }
    }
    
    // Annuler le timeout précédent
    if (boundsTimeoutRef.current) {
      clearTimeout(boundsTimeoutRef.current)
    }
    
    // 🔥 FIX BOUCLE : Augmenter le debounce à 1000ms pour réduire les requêtes API et éviter les boucles
    boundsTimeoutRef.current = setTimeout(() => {
      lastBoundsUpdateRef.current = Date.now()
      setBounds(newBounds)
      setZoom(newZoom)
    }, 1000)
  }, [bounds, zoom])

  // 🔥 PERFORMANCE : Debounce pour les changements de zoom (évite trop de recalculs)
  const zoomTimeoutRef = useRef(null)
  const handleZoomChange = useCallback((newZoom) => {
    // Annuler le timeout précédent
    if (zoomTimeoutRef.current) {
      clearTimeout(zoomTimeoutRef.current)
    }
    
    // 🔥 PERFORMANCE : Debounce de 200ms pour les changements de zoom
    zoomTimeoutRef.current = setTimeout(() => {
      setZoom(newZoom)
    }, 200)
  }, [])

  // 🔥 FIX BOUCLE : Mémoriser le callback whenCreated pour éviter les re-renders
  const handleMapCreated = useCallback((instance) => {
    // 🔥 FIX PROD : Stocker l'instance de la carte pour utilisation dans LiveMap
    // Le nettoyage est géré par LazyMap, on stocke juste la référence ici
    if (instance) {
      mapInstanceRef.current = instance
      mapContainerRef.current = instance
    } else {
      mapInstanceRef.current = null
      mapContainerRef.current = null
    }
  }, [])

  // 🔥 FIX BOUCLE : Mémoriser les pathOptions pour éviter les re-renders
  const userLocationHaloOuterOptions = useMemo(() => ({
    color: '#FF6B35',
    fillColor: '#FF6B35',
    fillOpacity: 0.25,
    weight: 2,
    dashArray: 'none',
  }), [])

  const userLocationHaloMiddleOptions = useMemo(() => ({
    color: '#FF6B35',
    fillColor: '#FF6B35',
    fillOpacity: 0.35,
    weight: 1.5,
    dashArray: 'none',
  }), [])

  const userLocationHaloInnerOptions = useMemo(() => ({
    color: '#FF6B35',
    fillColor: '#FF6B35',
    fillOpacity: 0.45,
    weight: 2,
    dashArray: 'none',
  }), [])

  const emptyMapZoneOptions = useMemo(() => ({
    color: '#9CA3AF',
    fillColor: '#9CA3AF',
    fillOpacity: 0.15,
    weight: 1,
    dashArray: '8 4',
  }), [])

  // 🔥 FIX BOUCLE : Mémoriser le style de la carte pour éviter les re-renders
  const mapStyle = useMemo(() => ({ height: '100%', width: '100%' }), [])

  // Détecter la visibilité de la carte
  useEffect(() => {
    const handleVisibilityChange = () => {
      setMapVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)
    return () => document.removeEventListener('visibilitychange', handleVisibilityChange)
  }, [])

  // Récupérer la localisation de l'utilisateur (ville depuis le profil)
  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  })

  const userLocation = locationData?.data

  // Géocoder la ville de l'utilisateur pour centrer la carte
  const [cityCoordinates, setCityCoordinates] = useState(null)
  const [userGPSLocation, setUserGPSLocation] = useState(null)
  
  // 🗺️ CENTRAGE CARTE : État pour savoir si on attend le géocodage
  const [isGeocodingCity, setIsGeocodingCity] = useState(false)

  // 🗺️ CENTRAGE CARTE : Récupérer et géocoder la ville de l'utilisateur pour centrage immédiat
  useEffect(() => {
    let cancelled = false

    const fetchCityCoordinates = async () => {
      // Priorité 1 : Utiliser les coordonnées GPS si disponibles (plus rapide)
      if (userLocation?.latitude && userLocation?.longitude) {
        const lat = Number(userLocation.latitude)
        const lon = Number(userLocation.longitude)
        if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
          if (!cancelled) {
            setCityCoordinates({ latitude: lat, longitude: lon })
            setUserGPSLocation({ lat, lon })
            logger.info('[LiveMap] Carte centrée sur coordonnées GPS:', { lat, lon })
          }
          return
        }
      }

      // Priorité 2 : Géocoder la ville si disponible (OBLIGATOIRE - pas de fallback)
      if (userLocation?.city && !userLocation?.latitude && !userLocation?.longitude) {
        setIsGeocodingCity(true)
        try {
          logger.info('[LiveMap] Géocodage de la ville:', userLocation.city)
          const coords = await geocodeCity(userLocation.city, userLocation.country || 'FR')
          if (!cancelled && coords) {
            setCityCoordinates({ latitude: coords.latitude, longitude: coords.longitude })
            setUserGPSLocation({ lat: coords.latitude, lon: coords.longitude })
            setIsGeocodingCity(false)
            logger.info('[LiveMap] Carte centrée sur ville géocodée:', { 
              city: userLocation.city, 
              lat: coords.latitude, 
              lon: coords.longitude 
            })
          } else {
            setIsGeocodingCity(false)
          }
        } catch (error) {
          logger.warn('[LiveMap] Impossible de géocoder la ville:', error)
          setIsGeocodingCity(false)
          // 🗺️ CENTRAGE CARTE : En cas d'erreur, utiliser Poitiers par défaut (carte toujours visible)
          if (!cancelled) {
            // Ne pas définir de coordonnées, le fallback Poitiers sera utilisé
            logger.info('[LiveMap] Utilisation du fallback Poitiers après erreur de géocodage')
          }
        }
      } else if (!cancelled) {
        // Pas de ville ni de GPS : utiliser Poitiers par défaut (carte toujours visible)
        setIsGeocodingCity(false)
        logger.info('[LiveMap] Aucune localisation disponible, utilisation du fallback Poitiers')
      }
    }

    // 🗺️ CENTRAGE CARTE : Exécuter immédiatement au chargement
    fetchCityCoordinates()

    return () => {
      cancelled = true
    }
  }, [userLocation])

  // 🗺️ CENTRAGE CARTE : Centrer la carte sur la ville de l'utilisateur avec fallback Poitiers
  const center = useMemo(() => {
    // Priorité 1 : Coordonnées GPS de l'utilisateur (si disponibles)
    if (cityCoordinates?.latitude && cityCoordinates?.longitude) {
      const lat = Number(cityCoordinates.latitude)
      const lon = Number(cityCoordinates.longitude)
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return [lat, lon]
      }
    }
    // Priorité 2 : Coordonnées depuis userLocation (si disponibles directement)
    if (userLocation?.latitude && userLocation?.longitude) {
      const lat = Number(userLocation.latitude)
      const lon = Number(userLocation.longitude)
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return [lat, lon]
      }
    }
    // 🗺️ FALLBACK : Poitiers par défaut pour garantir l'affichage de la carte
    // La carte s'affiche toujours, même si l'utilisateur n'a pas de localisation
    return DEFAULT_CENTER_POITIERS
  }, [cityCoordinates, userLocation])
  
  // 🗺️ CENTRAGE CARTE : Vérifier si on utilise le fallback Poitiers
  const isUsingDefaultCenter = useMemo(() => {
    // Vérifier si on utilise les coordonnées par défaut de Poitiers
    if (!center || !Array.isArray(center) || center.length < 2) return true
    const [lat, lon] = center
    return lat === DEFAULT_CENTER_POITIERS[0] && lon === DEFAULT_CENTER_POITIERS[1]
  }, [center])
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer les ANCIENS conteneurs Leaflet AVANT le rendu
  // Cette fonction nettoie tous les conteneurs SAUF le conteneur actuel
  // LazyMap gère le nettoyage du conteneur actuel de manière synchrone
  // 🔥 FIX BOUCLE : Ne pas appeler remove() pour éviter les conflits avec react-leaflet
  const cleanupAllLeafletContainers = useCallback((currentContainerId) => {
    try {
      // Nettoyer tous les éléments qui ont des propriétés Leaflet SAUF le conteneur actuel
      const allElements = document.querySelectorAll('[id^="map-container-"]')
      allElements.forEach((element) => {
        // Ne pas nettoyer le conteneur actuel - LazyMap le gère
        if (element.id === currentContainerId) {
          return
        }
        
        if (element._leaflet_id || element._leaflet) {
          try {
            const existingMap = element._leaflet
            // 🔥 FIX BOUCLE : Ne pas appeler remove() ici car cela peut causer des conflits
            // On supprime seulement les propriétés pour permettre une nouvelle initialisation
            // react-leaflet gère le remove() lors du démontage
            delete element._leaflet_id
            delete element._leaflet
            Object.keys(element).forEach(key => {
              if (key.startsWith('_leaflet')) {
                delete element[key]
              }
            })
            
            // Si la carte existe toujours, essayer de la nettoyer proprement
            // MAIS seulement si elle n'est pas en train d'être utilisée
            if (existingMap && existingMap._container && existingMap._container.id !== currentContainerId) {
        try {
                // Vérifier si la carte est toujours attachée au DOM
                if (existingMap._container && document.contains(existingMap._container)) {
                  // La carte est toujours dans le DOM mais n'est plus le conteneur actuel
                  // On peut la nettoyer, mais de manière sécurisée
                  if (existingMap.remove && typeof existingMap.remove === 'function') {
                    // Appeler remove() seulement si la carte n'est pas en train d'être initialisée
                    const isInitializing = existingMap._initHooks && existingMap._initHooks.length > 0
                    if (!isInitializing) {
                      existingMap.remove()
                    }
                  }
                }
              } catch (e) {
                // Ignorer les erreurs de nettoyage - la carte sera nettoyée par react-leaflet
                logger.debug('[LiveMap] Erreur nettoyage carte existante (non-critique):', e)
              }
          }
        } catch {
          // Ignorer les erreurs
        }
      }
      })
      
      // 🔥 FIX BOUCLE : Ne pas nettoyer mapInstanceRef ici car cela peut causer des conflits
      // LazyMap gère le nettoyage de l'instance actuelle
    } catch {
      // Ignorer les erreurs
    }
  }, [])
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer les ANCIENS conteneurs AVANT chaque rendu du MapContainer
  // useLayoutEffect s'exécute de manière SYNCHRONE avant que le navigateur ne peigne
  // On nettoie seulement les anciens conteneurs, pas le conteneur actuel (géré par LazyMap)
  // 🔥 FIX BOUCLE : Ne nettoyer que si mapContainerId change vraiment (pas à chaque changement de center)
  const lastCleanedContainerIdRef = useRef(null)
  useLayoutEffect(() => {
    if (!mapContainerId) {
      return
    }
    
    // 🔥 FIX BOUCLE : Ne nettoyer que si le conteneur a vraiment changé
    // Éviter de nettoyer à chaque changement de center pour éviter les conflits
    if (lastCleanedContainerIdRef.current === mapContainerId) {
      return // Déjà nettoyé pour ce conteneur
    }
    
    // Nettoyer seulement les ANCIENS conteneurs Leaflet (pas le conteneur actuel)
    cleanupAllLeafletContainers(mapContainerId)
    lastCleanedContainerIdRef.current = mapContainerId
  }, [mapContainerId, cleanupAllLeafletContainers]) // S'exécute seulement quand mapContainerId change
  
  // 🔥 FIX : Le nettoyage du conteneur actuel est géré par LazyMap de manière synchrone
  // On ne fait plus de nettoyage asynchrone ici pour éviter les conflits avec react-leaflet
  
  // 🔥 FIX DEV : Nettoyer la carte au démontage du composant
  // ⚠️ CRITIQUE : Ne PAS appeler remove() ici car react-leaflet le fait déjà
  // Nettoyer seulement la référence pour éviter les fuites mémoire
  useEffect(() => {
    return () => {
      // 🔥 FIX BOUCLE : Ne pas appeler remove() ici car react-leaflet le fait déjà lors du démontage
      // Appeler remove() ici peut causer l'erreur "Map container is being reused by another instance"
      // On nettoie seulement la référence
          mapInstanceRef.current = null
      mapContainerRef.current = null
        }
  }, []) // Dépendances vides intentionnelles - nettoyage au démontage uniquement
  
  // 🔥 FIX : Changer l'ID du conteneur quand le centre change significativement
  // Cela force React à créer un nouveau conteneur DOM, évitant les erreurs de réinitialisation
  // 🔥 FIX BOUCLE : Protection contre les changements trop fréquents pour éviter les boucles infinies
  const lastCenterRef = useRef(null)
  const lastMapContainerChangeRef = useRef(0)
  
  useEffect(() => {
    if (!center || !Array.isArray(center) || center.length < 2) {
      return
    }
    
    const [lat, lon] = center
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
      return
    }
    
    // 🔥 FIX BOUCLE : Throttle pour éviter les changements trop fréquents (minimum 2 secondes entre changements)
    const now = Date.now()
    const timeSinceLastChange = now - lastMapContainerChangeRef.current
    if (timeSinceLastChange < 2000) {
      // Trop tôt depuis le dernier changement, ignorer
      return
    }
    
    // Vérifier si le centre a changé significativement (arrondi à 2 décimales)
    const centerKey = `${Math.round(lat * 100) / 100}-${Math.round(lon * 100) / 100}`
    const lastKey = lastCenterRef.current
    
    if (lastKey !== centerKey && !isInitializingRef.current) {
      // 🔥 FIX BOUCLE : Vérifier aussi que le changement est vraiment significatif (au moins 0.1 degré)
      if (lastKey) {
        const [lastLat, lastLon] = lastKey.split('-').map(Number)
        const latDiff = Math.abs(lat - lastLat)
        const lonDiff = Math.abs(lon - lastLon)
        // Si le changement est trop petit (< 0.1 degré), ne pas recréer la carte
        if (latDiff < 0.1 && lonDiff < 0.1) {
          return
        }
      }
      
      // 🔥 FIX BOUCLE : Ne pas appeler remove() ici car cela peut causer des conflits
      // Le nettoyage sera fait par cleanupAllLeafletContainers dans useLayoutEffect
      // On nettoie seulement la référence pour éviter les conflits
      if (mapInstanceRef.current) {
        try {
          // Vérifier si la carte est toujours attachée au conteneur actuel
          const currentContainer = document.getElementById(mapContainerId)
          if (currentContainer && currentContainer._leaflet !== mapInstanceRef.current) {
            // La carte n'est plus attachée au conteneur actuel, on peut nettoyer la référence
          mapInstanceRef.current = null
            mapContainerRef.current = null
          }
        } catch (error) {
          logger.debug('[LiveMap] Erreur vérification carte avant changement centre:', error)
          // En cas d'erreur, nettoyer la référence quand même
          mapInstanceRef.current = null
          mapContainerRef.current = null
        }
      }
      
      // Changer l'ID du conteneur pour forcer un nouveau conteneur DOM
      // 🔥 FIX ESLINT : Utiliser queueMicrotask pour différer le setState et éviter les cascades de rendu
      isInitializingRef.current = true
      lastCenterRef.current = centerKey
      lastMapContainerChangeRef.current = now
      
      // Différer le setState pour éviter les cascades de rendu
      queueMicrotask(() => {
        const timestamp = Date.now()
        // Générer un ID de manière déterministe basée sur le timestamp
        const seed = timestamp * 1000
        const randomId = seed.toString(36).substr(2, 9)
        setMapContainerId(`map-container-${timestamp}-${randomId}`)
        // Réinitialiser le flag après un court délai
        setTimeout(() => {
          isInitializingRef.current = false
        }, 100)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [center]) // mapContainerId est géré par setState, pas besoin de dépendance
  
  // Note: mapKey supprimé car non utilisé - on utilise mapContainerId à la place

  // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur pour formater les durées
  const formatDuration = (startTime) => {
    // 🔥 FIX AUDIT: Protection robuste contre dates invalides
    if (!startTime) return ''
    try {
      const start = new Date(startTime)
      if (isNaN(start.getTime())) return ''
      const now = new Date()
      const diffMinutes = Math.round((now - start) / 60000)
      if (diffMinutes < 0) return '' // Date future invalide
      if (diffMinutes < 60) return `${diffMinutes} min`
      const hours = Math.floor(diffMinutes / 60)
      const minutes = diffMinutes % 60
      return `${hours}h${minutes > 0 ? minutes : ''}`
    } catch (error) {
      logger.warn('[LiveMap] Erreur formatDuration:', error)
      return ''
    }
  }
  
  // 🔥 TIMEZONE : Formater une heure avec le timezone de l'utilisateur (non utilisé pour l'instant)
  // const formatTimeWithTimezone = (dateString) => {
  //   if (!dateString) return 'N/A'
  //   try {
  //     const date = new Date(dateString)
  //     if (isNaN(date.getTime())) return 'N/A'
  //     
  //     const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
  //     return date.toLocaleTimeString('fr-FR', {
  //       timeZone: userTimezone,
  //       hour: '2-digit',
  //       minute: '2-digit',
  //     })
  //   } catch (error) {
  //     logger.warn('[LiveMap] Erreur format heure:', error)
  //     return 'N/A'
  //   }
  // }

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement initial avec skeleton
  if (isLoading && !mapData) {
    return (
      <div className="live-map-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <LightLoader size="large" text="Chargement de la carte..." />
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Recherche des utilisateurs en balade près de toi</p>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (mapDataError && !mapData) {
    const errorMessage = mapDataError?.response?.data?.error || mapDataError?.message || 'Impossible de charger la carte'
    return (
      <div className="live-map-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon" aria-hidden="true">⚠️</div>
            <h2>Problème de chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>{errorMessage}</p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                <span aria-hidden="true">💡</span> <strong>Pas de panique !</strong> Vérifie ta connexion et réessaye.
              </p>
            </div>
            <button 
              onClick={() => {
                // 🔥 FEEDBACK INSTANTANÉ : Retry avec feedback visuel
                if ('vibrate' in navigator) {
                  navigator.vibrate(30)
                }
                refetchMapData()
              }}
              className="btn btn-primary"
              aria-label="Réessayer de charger la carte"
            >
              Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : Protection globale avec skeleton
  if (!user) {
    return (
      <div className="live-map-page">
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

  return (
    <div className="live-map-page">
      {/* 🎯 VISION PRODUIT : Indicateur d'état + confidentialité en haut de la carte - FIXE ET STABLE SUR MOBILE */}
      <div 
        className="walk-status-badge"
        role="status"
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: 'fixed',
          top: `calc(env(safe-area-inset-top, 0px) + 59px)`,
          left: '50%',
          transform: 'translateX(-50%) translateZ(0)',
          WebkitTransform: 'translateX(-50%) translateZ(0)',
          zIndex: 1000,
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem',
          padding: '0.5rem 1rem 0.5rem 1rem',
          backgroundColor: walkStatusBadge.bgColor,
          border: `1px solid ${walkStatusBadge.borderColor}`,
          borderRadius: '20px',
          fontSize: '0.875rem',
          fontWeight: 600,
          color: walkStatusBadge.color,
          boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
          pointerEvents: 'auto',
          willChange: 'transform',
          backfaceVisibility: 'hidden',
          WebkitBackfaceVisibility: 'hidden',
          // 🎯 MOBILE : Stable et fixe
          maxWidth: 'calc(100% - 2rem)',
          minWidth: 'auto',
          width: 'auto',
          touchAction: 'none', // Empêcher le mouvement au touch
          WebkitTouchCallout: 'none', // Désactiver le menu contextuel iOS
          userSelect: 'none', // Empêcher la sélection
          // 🎯 MOBILE : Empêcher le scroll et le zoom sur le badge
          WebkitUserSelect: 'none',
          MozUserSelect: 'none',
          msUserSelect: 'none',
          // 🎯 MOBILE : Empêcher le reflow
          contain: 'layout style paint',
          isolation: 'isolate'
        }}
      >
        <span aria-hidden="true">{walkStatusBadge.emoji}</span>
        <span>{walkStatusBadge.text}</span>
        <span style={{ margin: '0 0.25rem', opacity: 0.5 }}>•</span>
        <span className="privacy-icon" aria-hidden="true">🔒</span>
        <span className="privacy-text" style={{ fontSize: '0.8125rem', fontWeight: 400, opacity: 0.9 }}>
          Zones actives, positions floutées
        </span>
        <button
          onClick={() => {
            // Optionnel : cacher le badge (peut être réactivé via settings)
            const badge = document.querySelector('.walk-status-badge')
            if (badge) badge.style.display = 'none'
          }}
          style={{
            marginLeft: '0.5rem',
            background: 'transparent',
            border: 'none',
            color: 'inherit',
            fontSize: '1.25rem',
            lineHeight: 1,
            cursor: 'pointer',
            padding: '0',
            width: '20px',
            height: '20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            opacity: 0.7,
            transition: 'opacity 0.2s',
            flexShrink: 0
          }}
          onMouseEnter={(e) => e.currentTarget.style.opacity = '1'}
          onMouseLeave={(e) => e.currentTarget.style.opacity = '0.7'}
          aria-label="Masquer le badge"
        >
          ×
        </button>
      </div>

      {/* 🎯 VISION PRODUIT : Messages d'état vide (jamais d'état mort) - FIXE ET FERMABLE */} 
      {/* 🎯 UX : Masqué par défaut pour ne pas bombarder l'utilisateur */}
      {/* {emptyStateMessage && !emptyStateModalOpen && (
        <div 
          className="empty-state-message"
          style={{
            position: 'fixed',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%) translateZ(0)',
            WebkitTransform: 'translate(-50%, -50%) translateZ(0)',
            zIndex: 2000,
            textAlign: 'center',
            padding: '2rem 2rem 2rem 2rem',
            backgroundColor: 'rgba(255, 255, 255, 0.98)',
            backdropFilter: 'blur(20px)',
            WebkitBackdropFilter: 'blur(20px)',
            borderRadius: '16px',
            boxShadow: '0 4px 24px rgba(0,0,0,0.15)',
            maxWidth: '90%',
            minWidth: '280px',
            willChange: 'transform',
            backfaceVisibility: 'hidden',
            WebkitBackfaceVisibility: 'hidden',
            touchAction: 'none', // 🎯 FIX : Empêcher le mouvement au touch
            WebkitTouchCallout: 'none',
            userSelect: 'none'
          }}
        >
          <button
            onClick={() => setEmptyStateModalOpen(true)}
            style={{
              position: 'absolute',
              top: '0.5rem',
              right: '0.5rem',
              background: 'transparent',
              border: 'none',
              color: '#6B7280',
              fontSize: '1.5rem',
              lineHeight: 1,
              cursor: 'pointer',
              padding: '0',
              width: '28px',
              height: '28px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              borderRadius: '50%',
              transition: 'all 0.2s'
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.backgroundColor = 'rgba(0,0,0,0.05)'
              e.currentTarget.style.color = '#1F2937'
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.backgroundColor = 'transparent'
              e.currentTarget.style.color = '#6B7280'
            }}
            aria-label="Fermer"
          >
            ×
          </button>
          <div style={{ fontSize: '3rem', marginBottom: '1rem' }} aria-hidden="true">
            {isWalking ? '🚶' : '🗺️'}
          </div>
          <h3 style={{ 
            fontSize: '1.25rem', 
            fontWeight: 700, 
            marginBottom: '0.5rem',
            color: '#1F2937'
          }}>
            {emptyStateMessage.title}
          </h3>
          <p style={{ 
            fontSize: '0.9375rem', 
            color: '#6B7280',
            marginBottom: emptyStateMessage.cta ? '1.5rem' : '0',
            lineHeight: '1.5'
          }}>
            {emptyStateMessage.message}
          </p>
          {emptyStateMessage.cta && (
            <button
              onClick={() => {
                // Déclencher le bouton QuickWalkButton via un événement
                const event = new CustomEvent('trigger-walk-start')
                window.dispatchEvent(event)
              }}
              style={{
                padding: '0.875rem 1.75rem',
                backgroundColor: '#FF6B35',
                color: 'white',
                border: 'none',
                borderRadius: '12px',
                fontSize: '1rem',
                fontWeight: 600,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(255, 107, 53, 0.3)',
                transition: 'all 0.2s'
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'scale(1.05)'
                e.currentTarget.style.boxShadow = '0 6px 16px rgba(255, 107, 53, 0.4)'
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'scale(1)'
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(255, 107, 53, 0.3)'
              }}
            >
              {emptyStateMessage.cta}
            </button>
          )}
        </div>
      )} */}
      
      {/* 🔥 PHASE 2 : Alerte de proximité temps réel */}
      <ProximityAlert />
      
      {/* 🎯 PRIORITÉ 1 : Compteur de vues en temps réel */}
      {isWalking && <WalkViewCounter />}
      
      {/* 🎯 PRIORITÉ 2 : Streak de balades */}
      <WalkStreak />
      
      {/* 🎯 PRIORITÉ 3 : Statistiques sociales discrètes */}
      <SocialStats />
      
      {/* 🎯 PRIORITÉ 1 : Badge "Zone active" sur l'icône de l'app */}
      <ZoneActiveBadge />
      
      {/* 🎯 PRIORITÉ 3 : Historique social */}
      <SocialHistory />
      
      {/* 🎯 MOBILE-FIRST : Indicateur de visibilité discret - Masqué par défaut */}
      {/* {showVisibilityIndicator && visibilityModalOpen && (
        <div className="visibility-indicator-modal">
          <button 
            className="modal-close-btn"
            onClick={() => setVisibilityModalOpen(false)}
            aria-label="Fermer"
          >
            ×
          </button>
          <span className="visibility-dot"></span>
          <span>🟢 En balade</span>
          <span className="visibility-hint">Utilisez le bouton 🚶 pour arrêter</span>
        </div>
      )} */}

      {/* 🏠 HOME = CARTE : Message en haut de la carte */}
      {/* <div className="map-header-message">
        <span className="header-icon">🗺️</span>
        <span className="header-text">Regarde où se baladent des chiens près de toi</span>
      </div> */}
      
      
      {/* 🧭 PREMIER LANCEMENT : Tooltip unique affiché une seule fois */}
      {showFirstLaunchTooltip && (
        <div className="first-launch-tooltip">
          <button 
            className="tooltip-close-btn"
            onClick={handleDismissFirstLaunchTooltip}
            aria-label="Fermer"
          >
            ×
          </button>
          <div className="tooltip-content">
            <div className="tooltip-icon" aria-hidden="true">💡</div>
              <div className="tooltip-text">
              <strong>Active ta balade pour apparaître sur la carte</strong>
              <p>Utilise le bouton <span aria-hidden="true">🚶</span> en bas à droite</p>
            </div>
          </div>
        </div>
      )}

      <div className="live-map-container">
        {/* 🗺️ CENTRAGE CARTE : Afficher un message si on attend le géocodage */}
        {isGeocodingCity && (
          <div style={{
            position: 'absolute',
            top: '50%',
            left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 2000,
            background: 'rgba(255, 255, 255, 0.95)',
            padding: '1.5rem 2rem',
            borderRadius: '12px',
            boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
            textAlign: 'center',
            maxWidth: '90%'
          }}>
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>🗺️</div>
            <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Chargement de ta ville...</div>
            <div style={{ fontSize: '0.875rem', color: '#6B7280' }}>
              Centrage sur {userLocation?.city || 'ta localisation'}
            </div>
          </div>
        )}
        
        {/* 🗺️ CARTE VIVANTE : Afficher un indicateur si on utilise Poitiers par défaut */}
        {isUsingDefaultCenter && !isGeocodingCity && (
          <div style={{
            position: 'absolute',
            top: '1rem',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 2000,
            background: 'rgba(255, 107, 53, 0.95)',
            padding: '0.5rem 1rem',
            borderRadius: '8px',
            boxShadow: '0 2px 8px rgba(0,0,0,0.15)',
            textAlign: 'center',
            fontSize: '0.875rem',
            color: 'white',
            fontWeight: 500
          }}>
            📍 Carte centrée sur Poitiers (configurez votre ville pour votre localisation)
          </div>
        )}
        
        {/* 🗺️ CARTE VIVANTE : Toujours afficher la carte (garantie avec fallback Poitiers) */}
        {center && Array.isArray(center) && center.length >= 2 && (
          <div 
            key={mapContainerId} 
            id={mapContainerId} 
            style={{ 
              height: '100%', 
              width: '100%',
              position: 'relative',
              zIndex: 100, // 🔥 FIX : Z-index pour que la carte soit cliquable
              pointerEvents: (showIntelligentProfileModal || petSelectorOpen) ? 'none' : 'auto' // 🔥 FIX : Désactiver les clics si un modal est ouvert
            }}
          >
            {/* 🗺️ ZONES D'ACTIVITÉ : Zoom max fixé à 14 (jamais de position exacte) */}
            {/* 🔥 FIX DEV CRITIQUE : Utiliser SafeMapContainer qui nettoie le conteneur AVANT le rendu */}
            <SafeMapContainer
            key={`map-${mapContainerId}-${mountCount}`} // 🔥 FIX DEV : Clé unique avec compteur pour forcer un nouveau composant à chaque montage
            containerId={mapContainerId} // 🔥 FIX DEV : Passer l'ID du conteneur pour le nettoyage
            center={center}
            zoom={zoom || DEFAULT_ZOOM}
            minZoom={6}
            maxZoom={14}
            style={mapStyle}
            // 🔥 OPTIMISATION : Options pour garantir un rendu fluide et performant
            zoomControl={true}
            scrollWheelZoom={true}
            doubleClickZoom={true}
            dragging={true}
            touchZoom={true}
            {...defaultMapOptions}
            whenCreated={handleMapCreated}
          >
          {/* 🔥 PHASE 1.1 : Utiliser LazyTileLayer pour lazy loading */}
          <LazyTileLayer url={osmTileUrl} {...tileLayerOptions} /> 
          
          {/* Centrer la carte sur la ville de l'utilisateur ou Poitiers par défaut */}
          <MapCenter center={center} zoom={zoom || DEFAULT_ZOOM} />
          
          <MapBoundsUpdater
            onBoundsChange={handleBoundsChange}
            onZoomChange={handleZoomChange}
          />

          {/* 🎨 POSITION UTILISATEUR : Marqueur visible avec halo flouté pour indiquer clairement la position */}
          {userGPSLocation && (
            <>
              {/* Halo extérieur - très visible pour indiquer la zone */}
              {/* 🔥 PHASE 1.1 : Utiliser LazyCircle pour lazy loading */}
              <LazyCircle
                center={[userGPSLocation.lat, userGPSLocation.lon]}
                radius={250} // Zone de 250m pour le halo extérieur
                pathOptions={userLocationHaloOuterOptions}
                className="user-location-halo"
              />
              {/* Halo moyen */}
              <LazyCircle
                center={[userGPSLocation.lat, userGPSLocation.lon]}
                radius={150} // Zone de 150m pour le halo moyen
                pathOptions={userLocationHaloMiddleOptions}
                className="user-location-halo-middle"
              />
              {/* Halo intérieur - le plus visible */}
              <LazyCircle
                center={[userGPSLocation.lat, userGPSLocation.lon]}
                radius={80} // Zone de 80m pour le halo intérieur
                pathOptions={userLocationHaloInnerOptions}
                className="user-location-halo-inner"
              />
              {/* Marqueur utilisateur visible et clair */}
              {/* 🔥 PHASE 1.1 : Utiliser LazyMarker pour lazy loading */}
              <LazyMarker 
                position={[userGPSLocation.lat, userGPSLocation.lon]} 
                icon={createUserIcon()}
              >
                {/* Pas de popup - la carte montre uniquement les zones, pas de profils */}
              </LazyMarker>
            </>
          )}

          {/* 🗺️ CARTE VIDE : Zone grisée affichée quand aucune activité */}
          {isEmptyState && userGPSLocation && (
            <LazyCircle
              center={[userGPSLocation.lat, userGPSLocation.lon]}
              radius={2000} // Zone de 2km pour indiquer la zone de recherche
              pathOptions={emptyMapZoneOptions}
              className="empty-map-zone"
            />
          )}

          {/* 🗺️ CARTE = ZONES UNIQUEMENT : Afficher uniquement les zones de densité, jamais de marqueurs individuels */}
          {/* 🎯 VISION PRODUIT : Filtrer selon l'état de balade */}
          {/* 🎨 OPTIMISATION : Utiliser le composant mémorisé DensityZone pour améliorer les performances */}
          {visibleZonesForMap.walkingNow.filter(item => {
            // Validation stricte avant affichage
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180 &&
                   item.type === 'density_zone' && // UNIQUEMENT les zones de densité
                   item.count // Doit avoir au moins 1 personne
          }).map((item) => {
            // 🔥 FIX AUDIT: Utiliser un identifiant unique au lieu de l'index pour éviter les problèmes de rendu
            const zoneKey = item.id || `${item.lat}-${item.lon}-${item.count || 0}`
            
            return (
              <DensityZone
                key={`walking-zone-${zoneKey}`}
                item={{ ...item, status: 'walking_now' }}
                zoneKey={zoneKey}
                formatDuration={formatDuration}
                isWalking={isWalking}
                likedPetIdsFromMatching={likedPetIdsFromMatching}
                mapLikesToday={mapLikesToday}
                activePetId={activePetId}
                handleLikeFromWalk={handleLikeFromWalk}
              />
            )
          })}

          {/* 🗺️ CARTE = ZONES UNIQUEMENT : Zones de densité pour "Disponible aujourd'hui" */}
          {/* 🎨 OPTIMISATION : Utiliser le composant mémorisé DensityZone pour améliorer les performances */}
          {visibleZonesForMap.availableToday.filter(item => {
            // Validation stricte avant affichage
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180 &&
                   item.type === 'density_zone' && // UNIQUEMENT les zones de densité
                   item.count // Doit avoir au moins 1 personne
          }).map((item) => {
            // 🔥 FIX AUDIT: Utiliser un identifiant unique au lieu de l'index
            const zoneKey = item.id || `${item.lat}-${item.lon}-${item.count || 0}`
            
            return (
              <DensityZone
                key={`available-zone-${zoneKey}`}
                item={{ ...item, status: 'available_today' }}
                zoneKey={zoneKey}
                formatDuration={formatDuration}
                isWalking={isWalking}
                likedPetIdsFromMatching={likedPetIdsFromMatching}
                mapLikesToday={mapLikesToday}
                activePetId={activePetId}
                handleLikeFromWalk={handleLikeFromWalk}
                handleLikeFromMap={handleLikeFromMap}
              />
            )
          })}

          {/* 🎯 VISION PRODUIT : Zones d'habitude de balade (générées automatiquement) */}
          {/* Zones où les gens ont l'habitude de se balader - Sécurisées (floutées, pas de position exacte) */}
          {visibleZonesForMap.frequentWalking && visibleZonesForMap.frequentWalking.filter(item => {
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180 &&
                   item.type === 'frequent_walking_zone'
          }).map((item) => {
            // 🔥 FIX AUDIT: Utiliser un identifiant unique au lieu de l'index
            const zoneKey = item.id || `${item.lat}-${item.lon}-frequent`
            
            // Calculer le radius en mètres (zones de 200m pour habitude)
            const cellSizeDegrees = item.cell_size || 0.0018 // 200m par défaut (même taille que zones de densité)
            const radiusMeters = (cellSizeDegrees * 111000) / 2
            
            // Intensité basée sur le nombre total de balades
            const intensity = Math.min(1, (item.total_walks || item.count) / 20) // Normaliser sur 20 balades max
            
            // Opacité plus faible pour zones d'habitude (discrètes)
            const opacity = Math.min(0.2, 0.05 + (intensity * 0.15))
            
            const strokeWidth = Math.min(1.5, 0.3 + intensity * 1.2)
            
            return (
              <LazyCircle
                key={`frequent-zone-${zoneKey}`}
                center={[item.lat, item.lon]}
                radius={radiusMeters}
                pathOptions={{
                  color: '#8B5CF6', // Violet pour zones d'habitude
                  fillColor: '#8B5CF6',
                  fillOpacity: opacity,
                  weight: strokeWidth,
                  dashArray: '5 5', // Bordure en pointillés pour différencier
                }}
              >
                <LazyPopup>
                  <div className="density-zone-popup">
                    <div style={{ fontWeight: 700, marginBottom: '0.75rem', color: '#7C3AED', fontSize: '1.1rem' }}>
                      🗺️ Zone de balade fréquente
                    </div>
                    <div style={{ fontSize: '0.9375rem', color: '#1F2937', marginBottom: '0.5rem', lineHeight: '1.5' }}>
                      <strong>{item.unique_users || item.count}</strong> personne{item.unique_users > 1 || item.count > 1 ? 's' : ''} {item.unique_users > 1 || item.count > 1 ? 'se baladent' : 'se balade'} régulièrement dans cette zone
                    </div>
                    {item.total_walks && (
                      <div style={{ fontSize: '0.875rem', color: '#6B7280', marginBottom: '0.5rem' }}>
                        <strong>{item.total_walks}</strong> balade{item.total_walks > 1 ? 's' : ''} dans les 30 derniers jours
                      </div>
                    )}
                    <div style={{ 
                      marginTop: '0.75rem', 
                      padding: '0.625rem', 
                      background: 'rgba(139, 92, 246, 0.08)', 
                      borderRadius: '6px',
                      fontSize: '0.8125rem',
                      color: '#6B21A8',
                      border: '1px solid rgba(139, 92, 246, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}>
                      <span>🔒</span>
                      <span>Zone floutée - Position approximative uniquement</span>
                    </div>
                  </div>
                </LazyPopup>
              </LazyCircle>
            )
          })}

          {/* ❌ SUPPRIMÉ : Les balades prévues ne s'affichent plus sur la carte */}
          {/* La carte montre uniquement l'activité en temps réel (zones de densité) */}
          {/* Les balades prévues sont visibles uniquement dans la liste */}
          </SafeMapContainer>
          </div>
        )}
      </div>

      {/* 🔥 MODAL STABLE : Loading modal avec position fixed - Masqué par défaut */}
      {/* {isLoading && loadingModalOpen && (
        <div className="map-loading-modal">
          <button 
            className="modal-close-btn"
            onClick={() => setLoadingModalOpen(false)}
            aria-label="Fermer"
          >
            ×
          </button>
          <div className="spinner"></div>
          <span>Chargement de la carte...</span>
        </div>
      )} */}

      {/* 🔥 MODAL STABLE : État vide avec position fixed - Masqué par défaut pour ne pas bombarder l'utilisateur */}

      {/* 🔥 MODAL STABLE : Compteur de likes avec position fixed - Masqué par défaut */}
      {/* {showLikesCounter && likesCounterModalOpen && (
        <div className={`${likesCounterClass} map-modal`}>
          <button 
            className="modal-close-btn"
            onClick={() => setLikesCounterModalOpen(false)}
            aria-label="Fermer"
          >
            ×
          </button>
          <span className="likes-icon">{mapLikesToday.length >= 2 ? '💔' : '❤️'}</span>
          <span className="likes-count">{Math.max(0, 2 - mapLikesToday.length)}</span>
          <span className="likes-label">{mapLikesToday.length >= 2 ? 'Plus de likes' : 'likes restants'}</span>
        </div>
      )} */}

      {/* 🎨 UX POLISH : Le démarrage/arrêt de balade se fait uniquement via la quick action du Layout */}

      {/* 🎯 LISTE A (GAUCHE) : "Chiens autour de moi" (différée) */}
      {hasDataForLeftDrawer && (
        <>
          {/* Bouton flèche pour ouvrir/fermer le panneau gauche - Liste A */}
          <button
            className={`side-drawer-toggle side-drawer-toggle-left ${drawerLeftOpen ? 'open' : ''}`}
            onClick={() => setDrawerLeftOpen(!drawerLeftOpen)}
            aria-label={drawerLeftOpen ? 'Fermer la liste des profils actifs' : 'Ouvrir la liste des profils actifs'}
            title={drawerLeftOpen ? 'Fermer la liste' : 'Voir les profils les plus actifs'}
          >
            <span className="arrow-icon">{drawerLeftOpen ? '→' : '←'}</span>
            <span className="toggle-label">Profils actifs</span>
            {hasDataInLeftDrawer && (
              <span className="toggle-badge">{availableTodayUsers.length + visibleZonesForMap.planned.length}</span>
            )}
          </button>

          {/* Panneau latéral gauche */}
          <div className={`side-drawer side-drawer-left ${drawerLeftOpen ? 'open' : ''}`}>
            <div className="side-drawer-header">
              <h3 className="side-drawer-title">
                <span aria-hidden="true">⭐</span> Profils les plus actifs
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: '0.25rem', fontWeight: 400 }}>
                Ces profils sont récemment actifs sur l'application. Nous les mettons en avant pour toi.
              </p>
              <button
                className="side-drawer-close"
                onClick={() => setDrawerLeftOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="side-drawer-content">
              {hasDataInLeftDrawer ? (
                <>
                  <div className="users-list-subtitle" style={{ 
                    fontSize: '0.875rem', 
                    color: '#6B7280', 
                    marginTop: '0.5rem',
                    marginBottom: '1rem',
                    padding: '0.875rem',
                    background: 'rgba(255, 107, 53, 0.08)',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 107, 53, 0.15)'
                  }}>
                    <div style={{ marginBottom: '0.5rem', fontWeight: 600, color: '#1F2937' }}>
                      <span aria-hidden="true">💝</span> <strong>Intérêt enregistré</strong> (sans balade)
                    </div>
                    <div style={{ fontSize: '0.8125rem', lineHeight: '1.5', marginBottom: '0.5rem' }}>
                      • Tu seras notifié si c'est réciproque<br/>
                      • Pas d'intérêt mutuel immédiat<br/>
                      • Moins pressant, plus passif
                    </div>
                    <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: '#FF6B35', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid rgba(255, 107, 53, 0.2)' }}>
                      <span aria-hidden="true">💡</span> <strong>Lance une balade</strong> pour marquer ton intérêt en temps réel !
                    </div>
                    <div style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: '0.5rem', paddingTop: '0.5rem', borderTop: '1px solid rgba(255, 107, 53, 0.1)', fontStyle: 'italic' }}>
                      <span aria-hidden="true">🌍</span> Même de villes différentes, l'intérêt mutuel sera créé si c'est réciproque ! La distance affecte seulement la compatibilité.
                    </div>
                  </div>

                  {/* 🎯 SYSTÈME INTELLIGENT : 1 profil actif par jour (période d'un mois) */}
                  {/* Afficher seulement si l'utilisateur n'a pas encore fait de choix */}
                  {intelligentProfile && !intelligentProfileChoice && (
                    <div className="users-section" style={{ marginBottom: '1.5rem' }}>
                      <h4 className="section-title section-available" style={{ 
                        display: 'flex', 
                        alignItems: 'center', 
                        gap: '0.5rem',
                        color: '#10B981',
                        fontWeight: 600
                      }}>
                        <span aria-hidden="true">✨</span>
                        Profil du jour
                      </h4>
                      <div style={{ 
                        fontSize: '0.8125rem', 
                        color: '#6B7280', 
                        marginBottom: '1rem',
                        padding: '0.75rem',
                        background: 'rgba(16, 185, 129, 0.05)',
                        borderRadius: '8px',
                        fontStyle: 'italic',
                        border: '1px solid rgba(16, 185, 129, 0.1)'
                      }}>
                        <span aria-hidden="true">💡</span> Profil sélectionné intelligemment parmi les profils actifs du dernier mois
                      </div>
                      <div className="users-items">
                        <MapUserListItem
                          key={`intelligent-profile-${intelligentProfile.user_id}-${intelligentProfile.pet_id}`}
                          item={intelligentProfile}
                          type="available"
                          onLike={activePetId && intelligentProfile.pet_id ? () => {
                            handleLikeFromMap(intelligentProfile.pet_id, 'map', 'deferred')
                            handlePassiveMatchingSeen(intelligentProfile.pet_id)
                          } : null}
                          isLiked={intelligentProfile.pet_id ? (mapLikesToday.includes(intelligentProfile.pet_id) || likedPetIdsFromMatching.has(String(intelligentProfile.pet_id))) : false}
                          isDisabled={!activePetId || (intelligentProfile.pet_id ? likedPetIdsFromMatching.has(String(intelligentProfile.pet_id)) : false)}
                          isPending={likingPetId === intelligentProfile.pet_id}
                          formatDuration={formatDuration}
                          likeType="deferred"
                        />
                      </div>
                    </div>
                  )}

                  {/* 🎯 VISION PRODUIT : Afficher les 3 utilisateurs les plus actifs (lecture seule, pas de like) */}
                  {/* Ces profils sont affichés uniquement pour montrer les utilisateurs les plus actifs */}
                  {passiveMatchingProfiles.length > 0 && (
                <div className="users-section">
                  <h4 className="section-title section-available">
                    Utilisateurs les plus actifs ({passiveMatchingProfiles.length})
                  </h4>
                  <div style={{ 
                    fontSize: '0.8125rem', 
                    color: '#6B7280', 
                    marginBottom: '1rem',
                    padding: '0.75rem',
                    background: 'rgba(107, 114, 128, 0.05)',
                    borderRadius: '8px',
                    fontStyle: 'italic'
                  }}>
                    <span aria-hidden="true">💡</span> Ces profils sont affichés pour information uniquement. Seul le profil du jour peut être liké.
                  </div>
                  <div className="users-items">
                    {passiveMatchingProfiles.filter(item => item && item.pet_id && item.user_id).map((item) => {
                      // 🔥 FIX AUDIT: Protection robuste - vérifier que item est valide
                      if (!item || !item.pet_id || !item.user_id) return null
                      
                      // Marquer comme vu quand affiché
                      if (item.pet_id && !passiveMatchingSeenToday.has(String(item.pet_id))) {
                        setTimeout(() => handlePassiveMatchingSeen(item.pet_id), 100)
                      }
                      
                      return (
                        <MapUserListItem
                          key={`list-available-${item.user_id}-${item.pet_id}`}
                          item={item}
                          type="available"
                          onLike={null} // 🔥 FIX : Pas de like possible - lecture seule
                          isLiked={false} // 🔥 FIX : Toujours false car pas de like possible
                          isDisabled={true} // 🔥 FIX : Toujours désactivé - affichage informatif uniquement
                          isPending={false}
                          formatDuration={formatDuration}
                          likeType="deferred"
                        />
                      )
                    })}
                  </div>
                </div>
              )}

              {/* 🔥 SUPPRIMÉ : Section "Tous les utilisateurs récemment actifs" */}
              {/* Seul le profil du jour peut être liké, les 3 profils actifs sont affichés en lecture seule ci-dessus */}

              {/* Liste des balades prévues */}
              {visibleZonesForMap.planned.length > 0 && (
                <div className="users-section">
                  <h4 className="section-title section-planned">
                    Prévues ({visibleZonesForMap.planned.length})
                  </h4>
                  <div className="users-items">
                    {[...visibleZonesForMap.planned]
                      .filter(item => item && item.pet_id && item.user_id)
                      .sort((a, b) => {
                        // 🔥 FIX AUDIT: Protection robuste contre dates invalides
                        if (!a?.planned_time || !b?.planned_time) return 0
                        try {
                          const dateA = new Date(a.planned_time)
                          const dateB = new Date(b.planned_time)
                          if (isNaN(dateA.getTime()) || isNaN(dateB.getTime())) return 0
                          return dateA - dateB
                        } catch {
                          return 0
                        }
                      })
                      .map((item) => (
                      <MapUserListItem
                        key={`list-planned-${item.id || item.pet_id || 'unknown'}`}
                        item={item}
                        type="planned"
                        onLike={activePetId && item.pet_id ? () => handleLikeFromMap(item.pet_id, 'map', 'deferred') : null}
                        isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                        isDisabled={!activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                        isPending={likingPetId === item.pet_id}
                        formatDuration={formatDuration}
                        likeType="deferred"
                      />
                    ))}
                  </div>
                </div>
              )}
                </>
              ) : (
                // 🔥 AUDIT 2025 : État vide amélioré avec messages contextuels
                <div className="empty-list-state" style={{
                  padding: '2rem 1rem',
                  textAlign: 'center',
                  color: '#6B7280'
                }}>
                  <div style={{ fontSize: '3rem', marginBottom: '1rem' }} aria-hidden="true">🐾</div>
                  <h3 style={{ fontSize: '1.125rem', fontWeight: 600, color: '#1F2937', marginBottom: '0.5rem' }}>
                    Personne en balade pour l'instant
                  </h3>
                  <p style={{ fontSize: '0.875rem', lineHeight: '1.5', marginBottom: '1.5rem' }}>
                    {isWalking 
                      ? "Tu es le premier en balade dans cette zone. D'autres utilisateurs te verront bientôt !"
                      : "Sois le premier à sortir ! Lance une balade pour apparaître sur la carte."
                    }
                  </p>
                  <div style={{
                    padding: '0.75rem',
                    background: 'rgba(255, 107, 53, 0.08)',
                    borderRadius: '12px',
                    border: '1px solid rgba(255, 107, 53, 0.15)',
                    fontSize: '0.875rem',
                    lineHeight: '1.5'
                  }}>
                    💡 <strong>Astuce :</strong> {isWalking 
                      ? "Continue ta balade, d'autres chiens pourraient te rejoindre !"
                      : "Lance une balade pour apparaître sur la carte et rencontrer d'autres chiens !"
                    }
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 🎯 LISTE B (DROITE) : "Chiens en balade près de moi" (temps réel) */}
      {hasDataForRightDrawer && (
        <>
          {/* Bouton flèche pour ouvrir/fermer le panneau droit - Liste B */}
          <button
            className={`side-drawer-toggle side-drawer-toggle-right ${drawerRightOpen ? 'open' : ''}`}
            onClick={() => setDrawerRightOpen(!drawerRightOpen)}
            aria-label={drawerRightOpen ? 'Fermer la liste des chiens en balade' : 'Ouvrir la liste des chiens en balade'}
            title={drawerRightOpen ? 'Fermer la liste' : 'Voir les chiens en balade près de toi'}
          >
            <span className="arrow-icon">{drawerRightOpen ? '←' : '→'}</span>
            <span className="toggle-label">En balade</span>
            <span className="toggle-badge">{walkingNowUsers.length}</span>
          </button>

          {/* Panneau latéral droit */}
          <div className={`side-drawer side-drawer-right ${drawerRightOpen ? 'open' : ''}`}>
            <div className="side-drawer-header">
              <h3 className="side-drawer-title">
                <span aria-hidden="true">🚶</span> En balade maintenant
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: '0.25rem', fontWeight: 400 }}>
                {walkingNowUsers.length > 0 
                  ? "Ces chiens sont en balade près de toi. Tu peux les croiser."
                  : "Tu es le seul en balade pour l'instant. Les autres utilisateurs te verront bientôt sur la carte."}
              </p>
              <button
                className="side-drawer-close"
                onClick={() => setDrawerRightOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="side-drawer-content">
              {/* 🔥 PHASE 2.4 : Badge explicatif amélioré pour likes temps réel */}
              <div className="drawer-hint" style={{
                marginBottom: '1rem',
                padding: '0.875rem',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                borderRadius: '12px',
                border: '1px solid rgba(16, 185, 129, 0.2)',
                fontSize: '0.875rem',
                color: '#1F2937',
              }}>
                <div style={{ marginBottom: '0.5rem', fontWeight: 600, color: '#059669' }}>
                  <span aria-hidden="true">❤️</span> <strong>Intérêt en balade</strong>
                </div>
                <div style={{ fontSize: '0.8125rem', lineHeight: '1.5', color: '#047857' }}>
                  • Intérêt mutuel instantané si c'est réciproque<br/>
                  • Vous pourrez échanger immédiatement<br/>
                  • Plus pressant, plus actif
                </div>
              </div>
              
              {/* Liste des utilisateurs en balade */}
              {walkingNowUsers.length > 0 && (
                <div className="users-section">
                  <h4 className="section-title section-walking">
                    En balade ({walkingNowUsers.length})
                  </h4>
                  <div className="users-items">
                    {walkingNowUsers.filter(item => item && item.pet_id && item.user_id).map((item) => (
                      <MapUserListItem
                        key={`list-walking-${item.user_id}-${item.pet_id}`}
                        item={item}
                        type="walking"
                        onLike={activePetId && item.pet_id ? () => handleLikeFromWalk(item.pet_id) : null}
                        isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                        // 🔥 FIX : Le bouton est désactivé seulement si :
                        // 1. Pas de chien actif
                        // 2. Déjà liké (dans mapLikesToday OU dans matching)
                        // 3. Limite de 2 likes/jour atteinte ET ce profil n'a pas encore été liké aujourd'hui
                        isDisabled={!activePetId || 
                                   (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false) ||
                                   (mapLikesToday.length >= 2 && item.pet_id && !mapLikesToday.includes(item.pet_id))}
                        isPending={likingPetId === item.pet_id}
                        formatDuration={formatDuration}
                        likeType="realtime"
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {/* 🎯 MODAL PROFIL DU JOUR : Afficher à la connexion pour faire un choix */}
      {/* 🔥 DEBUG : Logger pour diagnostiquer */}
      {(() => {
        const shouldShow = showIntelligentProfileModal && intelligentProfile
        if (shouldShow) {
          logger.debug('[LiveMap] Affichage modal profil du jour:', {
            showIntelligentProfileModal,
            hasIntelligentProfile: !!intelligentProfile,
            intelligentProfileId: intelligentProfile?.pet_id
          })
        }
        return shouldShow
      })() && (
        <div 
          className="modal-overlay intelligent-profile-modal-overlay" 
          onClick={() => {
            // 🔥 FIX : Permettre de fermer en cliquant sur l'overlay
            handleIntelligentProfileChoice('not_interested')
          }}
        >
          <div 
            className="modal-content intelligent-profile-modal-content" 
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ textAlign: 'center', marginBottom: '1.5rem', position: 'relative' }}>
              {/* 🔥 FIX : Bouton de fermeture visible */}
              <button
                onClick={() => handleIntelligentProfileChoice('not_interested')}
                style={{
                  position: 'absolute',
                  top: '-0.5rem',
                  right: '-0.5rem',
                  background: 'rgba(0, 0, 0, 0.1)',
                  border: 'none',
                  borderRadius: '50%',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  fontSize: '1.5rem',
                  lineHeight: 1,
                  color: '#6B7280',
                  transition: 'all 0.2s',
                  zIndex: 10
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 0, 0, 0.15)'
                  e.currentTarget.style.color = '#1F2937'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.background = 'rgba(0, 0, 0, 0.1)'
                  e.currentTarget.style.color = '#6B7280'
                }}
                aria-label="Fermer"
              >
                ×
              </button>
              <h2 style={{ 
                fontSize: '1.5rem', 
                fontWeight: 700, 
                color: '#1F2937',
                marginBottom: '0.5rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.5rem'
              }}>
                <span aria-hidden="true">✨</span>
                Profil du jour
              </h2>
              <p style={{ fontSize: '0.875rem', color: '#6B7280' }}>
                Un chien actif récemment te correspond peut-être !
              </p>
            </div>
            
            {/* Affichage du profil */}
            {intelligentProfile && (
              <div style={{
                marginBottom: '2rem',
                padding: '1.5rem',
                backgroundColor: '#F9FAFB',
                borderRadius: '12px',
                border: '1px solid #E5E7EB'
              }}>
                <MapUserListItem
                  item={intelligentProfile}
                  type="available"
                  onLike={null} // Pas de like direct dans la modal
                  isLiked={false}
                  isDisabled={true}
                  isPending={false}
                  formatDuration={formatDuration}
                  likeType="deferred"
                />
              </div>
            )}
            
            {/* Actions */}
            <div style={{
              display: 'flex',
              gap: '1rem',
              justifyContent: 'center'
            }}>
              <button
                className="btn btn-secondary"
                onClick={() => handleIntelligentProfileChoice('not_interested')}
                style={{
                  padding: '0.875rem 2rem',
                  fontSize: '1rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                  border: '2px solid #E5E7EB',
                  backgroundColor: '#FFFFFF',
                  color: '#374151',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#F3F4F6'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#FFFFFF'
                }}
              >
                Pas intéressé
              </button>
              <button
                className="btn btn-primary"
                onClick={() => handleIntelligentProfileChoice('interested')}
                style={{
                  padding: '0.875rem 2rem',
                  fontSize: '1rem',
                  fontWeight: 600,
                  borderRadius: '8px',
                  border: 'none',
                  backgroundColor: '#10B981',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  transition: 'all 0.2s'
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = '#059669'
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = '#10B981'
                }}
              >
                Intéressé
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 🔥 NOUVEAU : Modal de sélection du chien pour liker (si plusieurs chiens disponibles) */}
      {petSelectorOpen && availablePetsForLike.length > 0 && (
        <div 
          className="pet-selector-modal-overlay" 
          style={{ pointerEvents: 'auto' }} // 🔥 FIX : S'assurer que les clics fonctionnent
          onClick={() => {
          setPetSelectorOpen(false)
          setPendingLike(null)
          }}
        >
          <div className="pet-selector-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pet-selector-header">
            <h3>Avec quel chien marquer ton intérêt ?</h3>
            <button
              className="pet-selector-close"
              onClick={() => {
                setPetSelectorOpen(false)
                setPendingLike(null)
              }}
              aria-label="Fermer"
            >
              ×
            </button>
          </div>
          <div className="pet-selector-content">
            <p className="pet-selector-subtitle">
              Choisis le chien qui marque son intérêt
            </p>
              <div className="pet-selector-list">
                {availablePetsForLike.map((pet) => (
                  <button
                    key={pet.id}
                    className="pet-selector-item"
                    onClick={() => handleConfirmLikeWithPet(pet.id)}
                  >
                    <div className="pet-selector-avatar">
                      {pet.profile_picture_url ? (
                        <LazyImage
                          src={getImageUrl(safeImage(pet.profile_picture_url))}
                          alt={pet.name || 'Animal'}
                          className="pet-selector-image"
                          placeholder="🐾"
                        />
                      ) : (
                        <div className="pet-selector-placeholder">🐾</div>
                      )}
                    </div>
                    <div className="pet-selector-info">
                      <div className="pet-selector-name">{pet.name || 'Animal'}</div>
                      {pet.isWalking && (
                        <div className="pet-selector-badge">🚶 En balade</div>
                      )}
                    </div>
                    <span className="pet-selector-arrow">→</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

