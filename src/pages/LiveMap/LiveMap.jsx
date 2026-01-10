/* eslint-disable react-hooks/set-state-in-effect */
import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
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
function SafeMapContainer({ containerId, children, ...props }) {
  // 🔥 FIX DEV CRITIQUE : Nettoyer le conteneur de manière synchrone AVANT le rendu
  // useLayoutEffect s'exécute de manière synchrone avant que le navigateur ne peigne
  // On nettoie TOUJOURS le conteneur avant de rendre MapContainer
  useLayoutEffect(() => {
    // 🔥 FIX PROD : Nettoyer TOUS les conteneurs Leaflet existants AVANT tout
    const allElements = document.querySelectorAll('[id^="map-container-"]')
    allElements.forEach((element) => {
      if (element._leaflet_id || element._leaflet) {
        try {
          // Vérifier si Leaflet a une référence à cette carte
          if (window.L && window.L.Map && element._leaflet_id) {
            const existingMap = window.L.Map.get(element._leaflet_id)
            if (existingMap) {
              existingMap.remove()
            }
          }
          // Nettoyer aussi la référence directe
          const existingMap = element._leaflet
          if (existingMap && typeof existingMap.remove === 'function') {
            existingMap.remove()
          }
          // Supprimer toutes les propriétés Leaflet
          delete element._leaflet_id
          delete element._leaflet
          Object.keys(element).forEach(key => {
            if (key.startsWith('_leaflet')) {
              delete element[key]
            }
          })
          // Vider le contenu HTML du conteneur pour forcer une réinitialisation propre
          if (element.innerHTML) {
            element.innerHTML = ''
          }
        } catch (e) {
          // Ignorer les erreurs mais logger en dev
          if (import.meta.env.DEV) {
            console.debug('[SafeMapContainer] Erreur nettoyage conteneur:', e)
          }
        }
      }
    })
    
    // Nettoyer aussi le conteneur spécifique
    const containerElement = document.getElementById(containerId)
    if (containerElement) {
      try {
        // Vérifier si Leaflet a une référence à cette carte
        if (window.L && window.L.Map && containerElement._leaflet_id) {
          const existingMap = window.L.Map.get(containerElement._leaflet_id)
          if (existingMap) {
            existingMap.remove()
          }
        }
        // Nettoyer aussi la référence directe
        const existingMap = containerElement._leaflet
        if (existingMap && typeof existingMap.remove === 'function') {
          existingMap.remove()
        }
        // Supprimer toutes les propriétés Leaflet
        delete containerElement._leaflet_id
        delete containerElement._leaflet
        Object.keys(containerElement).forEach(key => {
          if (key.startsWith('_leaflet')) {
            delete containerElement[key]
          }
        })
        // Vider le contenu HTML du conteneur pour forcer une réinitialisation propre
        if (containerElement.innerHTML) {
          containerElement.innerHTML = ''
        }
      } catch (e) {
        // Ignorer les erreurs mais logger en dev
        if (import.meta.env.DEV) {
          console.debug('[SafeMapContainer] Erreur nettoyage conteneur spécifique:', e)
        }
      }
    }
  }, [containerId]) // S'exécute à chaque fois que containerId change
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer aussi dans le ref callback AVANT que Leaflet n'initialise
  // Le ref callback est appelé pendant l'initialisation de Leaflet, donc on nettoie juste avant
  const mapRef = useRef(null)
  const handleMapRef = useCallback((instance) => {
    if (instance) {
      // Nettoyer le conteneur juste avant que Leaflet ne l'initialise
      const containerElement = document.getElementById(containerId)
      if (containerElement && containerElement._leaflet_id) {
        try {
          const existingMap = containerElement._leaflet
          if (existingMap && existingMap !== instance) {
            existingMap.remove()
          }
          delete containerElement._leaflet_id
          delete containerElement._leaflet
          Object.keys(containerElement).forEach(key => {
            if (key.startsWith('_leaflet')) {
              delete containerElement[key]
            }
          })
        } catch {
          // Ignorer les erreurs
        }
      }
      mapRef.current = instance
    } else {
      mapRef.current = null
    }
  }, [containerId])
  
  // 🔥 PHASE 1.1 : Utiliser LazyMap au lieu de MapContainer pour lazy loading
  return <LazyMap {...props} ref={handleMapRef}>{children}</LazyMap>
}

// 🗺️ CENTRAGE CARTE : Composant pour centrer la carte sur la position de l'utilisateur
function MapCenter({ center, zoom }) {
  const map = useMap()
  const hasCenteredRef = useRef(false)
  const centerRef = useRef(null)

  useEffect(() => {
    if (!map || !center || !Array.isArray(center) || center.length < 2) return
    
    const [lat, lon] = center
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) return
    
    // 🗺️ CENTRAGE CARTE : Vérifier si le centre a changé (nouvelle ville)
    const centerKey = `${lat},${lon}`
    const centerChanged = centerRef.current !== centerKey
    
    try {
      // Si c'est le premier centrage OU si la ville a changé, recentrer
      if (!hasCenteredRef.current || centerChanged) {
        // Centrer sans animation au chargement initial, avec animation si changement de ville
        map.setView(center, zoom || 13, { 
          animate: hasCenteredRef.current && centerChanged, // Animation seulement si changement
          duration: hasCenteredRef.current && centerChanged ? 0.5 : 0
        })
        hasCenteredRef.current = true
        centerRef.current = centerKey
      }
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

export default function LiveMap() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  
  // États pour la refonte UX/UI
  const [bounds, setBounds] = useState(null)
  const [zoom, setZoom] = useState(13)
  
  // 🔥 FIX DEV CRITIQUE : Compteur de montage pour forcer un nouveau conteneur à chaque montage en mode dev
  // En mode dev avec StrictMode, React monte le composant deux fois, donc on doit forcer un nouveau conteneur
  const [mountCount, setMountCount] = useState(() => import.meta.env.DEV ? 1 : 0)
  const [mapContainerId, setMapContainerId] = useState(() => `map-container-${Date.now()}-${import.meta.env.DEV ? 1 : 0}-${Math.random().toString(36).substr(2, 9)}`)
  const mapContainerRef = useRef(null)
  const isInitializingRef = useRef(false)
  const mapInstanceRef = useRef(null) // 🔥 FIX DEV : Référence à l'instance de la carte pour éviter les doubles initialisations
  
  // 🔥 FIX DEV CRITIQUE : Incrémenter le compteur et changer l'ID à chaque montage en mode dev
  useEffect(() => {
    if (import.meta.env.DEV) {
      setMountCount(prev => {
        const newCount = prev + 1
        setMapContainerId(`map-container-${Date.now()}-${newCount}-${Math.random().toString(36).substr(2, 9)}`)
        return newCount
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
  // Réduire l'intervalle de base pour données plus fraîches
  const calculateRefreshInterval = useCallback(() => {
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
    staleTime: 2000, // 🗺️ OPTIMISATION : Cache de 2s pour Time to Interactive < 3s
    refetchInterval: isRealtimeConnected ? false : calculateRefreshInterval, // Désactiver polling si SSE connecté
    refetchOnWindowFocus: false, // 🗺️ OPTIMISATION : Désactiver pour améliorer les performances
    refetchOnReconnect: true,
    refetchOnMount: false, // 🗺️ OPTIMISATION : Utiliser le cache si disponible pour chargement instantané
    retry: 1, // 🗺️ OPTIMISATION : Réduire les retries pour chargement plus rapide
    // 🗺️ OPTIMISATION : Cache plus long pour données moins fréquentes
    gcTime: 2 * 60 * 1000, // Garder en cache 2 minutes
    // 🔥 AUDIT 2025 : Optimisation - Ne pas refetch si on est en train de scroller/déplacer la carte
    refetchIntervalInBackground: false, // Ne pas refetch si l'onglet n'est pas actif
    // 🗺️ OPTIMISATION : Placeholder data pour affichage immédiat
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
  useEffect(() => {
    let isHandling = false // Flag pour éviter les boucles infinies
    
    const handleWalkStatusChanged = () => {
      // 🔥 FIX : Éviter les boucles infinies - ne pas refaire si déjà en cours
      if (isHandling) return
      isHandling = true
      
      // 🔥 FIX CRITIQUE : Invalider TOUTES les queries map-data (avec et sans bounds/zoom)
      // Car les bounds peuvent changer, et on veut voir les nouveaux utilisateurs partout
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false })
      
      // 🔥 FIX CRITIQUE : Refetch immédiat et forcé pour voir les nouveaux utilisateurs
      // Refetch en arrière-plan sans bloquer mais avec priorité
      Promise.all([
        queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'active' }),
        queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'active' }),
        queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' })
      ]).catch(() => {}).finally(() => {
        isHandling = false
      })
    }
    
    window.addEventListener('walk-status-changed', handleWalkStatusChanged)
    return () => {
      window.removeEventListener('walk-status-changed', handleWalkStatusChanged)
    }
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
  }, [_emptyStateModalOpen, _visibilityModalOpen, drawerLeftOpen, drawerRightOpen])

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
  
  // Filtrer les profils disponibles pour le matching passif (max 3/jour)
  const passiveMatchingProfiles = useMemo(() => {
    // Filtrer les profils déjà vus aujourd'hui
    const unseenProfiles = availableTodayUsers.filter(user => 
      user.pet_id && !passiveMatchingSeenToday.has(String(user.pet_id))
    )
    // Limiter à 3 profils/jour
    return unseenProfiles.slice(0, PASSIVE_MATCHING_LIMIT - passiveMatchingSeenToday.size)
  }, [availableTodayUsers, passiveMatchingSeenToday])
  
  // Handler pour marquer un profil comme vu
  const handlePassiveMatchingSeen = useCallback((petId) => {
    if (petId) {
      setPassiveMatchingSeenToday(prev => new Set([...prev, String(petId)]))
    }
  }, [])
  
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
  // 🔥 FIX : Liste A toujours accessible (même sans données) pour permettre la découverte
  const hasDataForLeftDrawer = useMemo(() => {
    // Liste A : Toujours accessible (même sans balade, même sans données)
    // Permet la découverte passive même quand il n'y a pas encore d'activité
    return true // Toujours afficher le bouton pour la liste A
  }, [])
  
  // Vérifier s'il y a des données à afficher dans la liste A
  // 🎯 VISION PRODUIT : Utiliser visibleZonesForMap
  const hasDataInLeftDrawer = useMemo(() => {
    return availableTodayUsers.length > 0 || visibleZonesForMap.planned.length > 0
  }, [availableTodayUsers.length, visibleZonesForMap.planned.length])
  
  const hasDataForRightDrawer = useMemo(() => {
    // Liste B : Accessible uniquement si en balade ET données temps réel
    // Basée uniquement sur walkingNowUsers
    return isWalking && walkingNowUsers.length > 0
  }, [isWalking, walkingNowUsers.length])
  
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
  const drawerRightAutoOpenedRef = useRef(false)
  useEffect(() => {
    // Ouvrir automatiquement le panneau droit (Liste B) si on est en balade et qu'il y a des données temps réel
    if (isWalking && !drawerRightAutoOpenedRef.current && walkingNowUsers.length > 0) {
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
  }, [isWalking, walkingNowUsers.length])
  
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
    
    // Annuler le timeout précédent
    if (boundsTimeoutRef.current) {
      clearTimeout(boundsTimeoutRef.current)
    }
    
    // 🔥 PERFORMANCE : Augmenter le debounce à 500ms pour réduire les requêtes API
    boundsTimeoutRef.current = setTimeout(() => {
      setBounds(newBounds)
      setZoom(newZoom)
    }, 500)
  }, [])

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
          // 🗺️ CENTRAGE CARTE : Ne pas utiliser de fallback, réessayer ou demander à l'utilisateur
          if (!cancelled) {
            setCityCoordinates(null)
            setUserGPSLocation(null)
          }
        }
      } else if (!cancelled) {
        // Pas de ville ni de GPS : ne pas définir de coordonnées (pas de fallback Paris)
        setIsGeocodingCity(false)
        setCityCoordinates(null)
        setUserGPSLocation(null)
      }
    }

    // 🗺️ CENTRAGE CARTE : Exécuter immédiatement au chargement
    fetchCityCoordinates()

    return () => {
      cancelled = true
    }
  }, [userLocation])

  // 🗺️ CENTRAGE CARTE : Centrer la carte sur la ville de l'utilisateur (toujours)
  const center = useMemo(() => {
    // Priorité 1 : Coordonnées GPS de l'utilisateur (si disponibles)
    if (cityCoordinates?.latitude && cityCoordinates?.longitude) {
      return [cityCoordinates.latitude, cityCoordinates.longitude]
    }
    // Priorité 2 : Coordonnées depuis userLocation (si disponibles directement)
    if (userLocation?.latitude && userLocation?.longitude) {
      const lat = Number(userLocation.latitude)
      const lon = Number(userLocation.longitude)
      if (!isNaN(lat) && !isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180) {
        return [lat, lon]
      }
    }
    // 🗺️ CENTRAGE CARTE : Ne pas utiliser de fallback, attendre que la ville soit géocodée
    // Si aucune coordonnée n'est disponible, retourner null pour ne pas afficher la carte
    // La carte attendra que les coordonnées soient disponibles
    return null
  }, [cityCoordinates, userLocation])
  
  // 🗺️ CENTRAGE CARTE : Vérifier si on doit attendre le géocodage
  const shouldWaitForGeocoding = useMemo(() => {
    // Si on a déjà des coordonnées, ne pas attendre
    if (center) return false
    // Si on a une ville mais pas encore de coordonnées, attendre
    if (userLocation?.city && !cityCoordinates) return true
    // Si on n'a ni ville ni coordonnées, ne pas attendre (afficher un message)
    return false
  }, [center, userLocation?.city, cityCoordinates])
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer TOUS les conteneurs Leaflet existants AVANT le rendu
  // Cette fonction nettoie tous les conteneurs qui pourraient avoir des propriétés Leaflet
  const cleanupAllLeafletContainers = useCallback(() => {
    try {
      // Nettoyer tous les éléments qui ont des propriétés Leaflet
      const allElements = document.querySelectorAll('[id^="map-container-"]')
      allElements.forEach((element) => {
        if (element._leaflet_id) {
          try {
            const existingMap = element._leaflet
            if (existingMap) {
              existingMap.remove()
            }
            delete element._leaflet_id
            delete element._leaflet
            Object.keys(element).forEach(key => {
              if (key.startsWith('_leaflet')) {
                delete element[key]
              }
            })
          } catch {
            // Ignorer les erreurs
          }
        }
      })
      
      // Nettoyer aussi l'instance stockée
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove()
        } catch {
          // Ignorer les erreurs
        }
        mapInstanceRef.current = null
      }
    } catch {
      // Ignorer les erreurs
    }
  }, [])
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer AVANT chaque rendu du MapContainer
  // useLayoutEffect s'exécute de manière SYNCHRONE avant que le navigateur ne peigne
  useLayoutEffect(() => {
    if (!center || !Array.isArray(center) || center.length < 2) {
      return
    }
    
    // Nettoyer TOUS les conteneurs Leaflet avant de rendre le nouveau
    cleanupAllLeafletContainers()
  }, [mapContainerId, center, cleanupAllLeafletContainers]) // S'exécute quand mapContainerId ou center change
  
  // 🔥 FIX DEV CRITIQUE : Nettoyer le conteneur IMMÉDIATEMENT après qu'il soit créé dans le DOM
  // Utiliser queueMicrotask pour s'assurer que le nettoyage se fait AVANT que Leaflet n'initialise la carte
  useEffect(() => {
    if (!center || !Array.isArray(center) || center.length < 2) {
      return
    }
    
    // Utiliser queueMicrotask pour nettoyer juste après que le conteneur soit dans le DOM
    // mais AVANT que Leaflet n'essaie de l'initialiser
    queueMicrotask(() => {
      const containerElement = document.getElementById(mapContainerId)
      if (containerElement && containerElement._leaflet_id) {
        try {
          const existingMap = containerElement._leaflet
          if (existingMap) {
            existingMap.remove()
          }
          delete containerElement._leaflet_id
          delete containerElement._leaflet
          Object.keys(containerElement).forEach(key => {
            if (key.startsWith('_leaflet')) {
              delete containerElement[key]
            }
          })
        } catch {
          // Ignorer les erreurs
        }
      }
    })
    
    return () => {
      // queueMicrotask ne peut pas être annulé, mais on peut ignorer le résultat
    }
  }, [mapContainerId, center]) // S'exécute quand mapContainerId ou center change
  
  // 🔥 FIX DEV : Nettoyer la carte au démontage du composant
  useEffect(() => {
    return () => {
      // Nettoyer l'instance de la carte au démontage
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove()
          mapInstanceRef.current = null
        } catch (error) {
          // Ignorer les erreurs de nettoyage (carte déjà supprimée)
          logger.debug('[LiveMap] Erreur nettoyage carte au démontage (non-critique):', error)
        }
      }
    }
  }, [])
  
  // 🔥 FIX : Changer l'ID du conteneur quand le centre change significativement
  // Cela force React à créer un nouveau conteneur DOM, évitant les erreurs de réinitialisation
  const lastCenterRef = useRef(null)
  
  useEffect(() => {
    if (!center || !Array.isArray(center) || center.length < 2) {
      return
    }
    
    const [lat, lon] = center
    if (typeof lat !== 'number' || typeof lon !== 'number' || isNaN(lat) || isNaN(lon)) {
      return
    }
    
    // Vérifier si le centre a changé significativement (arrondi à 2 décimales)
    const centerKey = `${Math.round(lat * 100) / 100}-${Math.round(lon * 100) / 100}`
    const lastKey = lastCenterRef.current
    
    if (lastKey !== centerKey && !isInitializingRef.current) {
      // Nettoyer l'ancienne instance avant de créer une nouvelle
      if (mapInstanceRef.current) {
        try {
          mapInstanceRef.current.remove()
          mapInstanceRef.current = null
        } catch (error) {
          logger.debug('[LiveMap] Erreur nettoyage carte avant changement centre:', error)
        }
      }
      
      // Changer l'ID du conteneur pour forcer un nouveau conteneur DOM
      isInitializingRef.current = true
      lastCenterRef.current = centerKey
      setMapContainerId(`map-container-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`)
      // Réinitialiser le flag après un court délai
      setTimeout(() => {
        isInitializingRef.current = false
      }, 100)
    }
  }, [center])
  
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
      {/* 🎯 VISION PRODUIT : Indicateur d'état clair en haut de la carte - FIXE ET FERMABLE */}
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
          maxWidth: 'calc(100% - 3rem)', // 🎯 MOBILE : Plus de marge sur les côtés
          touchAction: 'none', // 🎯 FIX : Empêcher le mouvement au touch
          WebkitTouchCallout: 'none', // Désactiver le menu contextuel iOS
          userSelect: 'none' // Empêcher la sélection
        }}
      >
        <span aria-hidden="true">{walkStatusBadge.emoji}</span>
        <span>{walkStatusBadge.text}</span>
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
            transition: 'opacity 0.2s'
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
      
      {/* 🗺️ MICRO-COPY DE SÉCURITÉ : Discret en haut, rassurant */}
      <div className="map-privacy-notice">
        <span className="privacy-icon">🔒</span>
        <span className="privacy-text">Zones actives, positions floutées</span>
      </div>
      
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
        {shouldWaitForGeocoding && isGeocodingCity && (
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
        
        {/* 🗺️ CENTRAGE CARTE : Ne pas afficher la carte si aucune coordonnée n'est disponible */}
        {!center && !shouldWaitForGeocoding && (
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
            <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📍</div>
            <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>Localisation requise</div>
            <div style={{ fontSize: '0.875rem', color: '#6B7280', marginBottom: '1rem' }}>
              Veuillez configurer votre ville dans les paramètres pour voir la carte
            </div>
            <button
              onClick={() => navigate('/location')}
              style={{
                padding: '0.75rem 1.5rem',
                background: '#FF6B35',
                color: 'white',
                border: 'none',
                borderRadius: '8px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Configurer ma localisation
            </button>
          </div>
        )}
        
        {center && Array.isArray(center) && center.length >= 2 && (
          <div key={mapContainerId} id={mapContainerId} style={{ height: '100%', width: '100%' }}>
            {/* 🗺️ ZONES D'ACTIVITÉ : Zoom max fixé à 14 (jamais de position exacte) */}
            {/* 🔥 FIX DEV CRITIQUE : Utiliser SafeMapContainer qui nettoie le conteneur AVANT le rendu */}
            <SafeMapContainer
            key={`map-${mapContainerId}-${mountCount}`} // 🔥 FIX DEV : Clé unique avec compteur de montage pour forcer un remontage complet en mode dev
            containerId={mapContainerId} // 🔥 FIX DEV : Passer l'ID du conteneur pour le nettoyage
            center={center}
            zoom={zoom}
            minZoom={6}
            maxZoom={14}
            style={{ height: '100%', width: '100%' }}
            {...defaultMapOptions}
            ref={(instance) => {
              // 🔥 FIX DEV CRITIQUE : Nettoyer le conteneur AVANT que Leaflet ne l'initialise
              // Le ref callback est appelé pendant l'initialisation de Leaflet, donc on doit nettoyer AVANT
              if (instance) {
                // Nettoyer le conteneur DOM juste avant que Leaflet ne l'initialise
                // Cela évite l'erreur "Map container is already initialized" en mode dev avec StrictMode
                const containerElement = document.getElementById(mapContainerId)
                if (containerElement && containerElement._leaflet_id) {
                  try {
                    // Si le conteneur a déjà une carte initialisée, la supprimer
                    const existingMap = containerElement._leaflet
                    if (existingMap && existingMap !== instance) {
                      existingMap.remove()
                    }
                    // Supprimer toutes les propriétés Leaflet
                    delete containerElement._leaflet_id
                    delete containerElement._leaflet
                    Object.keys(containerElement).forEach(key => {
                      if (key.startsWith('_leaflet')) {
                        delete containerElement[key]
                      }
                    })
                  } catch {
                    // Ignorer les erreurs (carte déjà supprimée)
                  }
                }
                
                // Stocker l'instance de la carte
                mapInstanceRef.current = instance
                mapContainerRef.current = instance
              } else if (mapInstanceRef.current) {
                // Si l'instance est null, nettoyer la référence
                mapInstanceRef.current = null
                mapContainerRef.current = null
              }
            }}
          >
          {/* 🔥 PHASE 1.1 : Utiliser LazyTileLayer pour lazy loading */}
          <LazyTileLayer url={osmTileUrl} {...tileLayerOptions} /> 
          
          {/* Centrer la carte sur la ville de l'utilisateur */}
          <MapCenter center={center} zoom={13} />
          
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
                pathOptions={{
                  color: '#FF6B35',
                  fillColor: '#FF6B35',
                  fillOpacity: 0.25, // Beaucoup plus visible
                  weight: 2, // Bordure visible
                  dashArray: 'none',
                }}
                className="user-location-halo"
              />
              {/* Halo moyen */}
              <LazyCircle
                center={[userGPSLocation.lat, userGPSLocation.lon]}
                radius={150} // Zone de 150m pour le halo moyen
                pathOptions={{
                  color: '#FF6B35',
                  fillColor: '#FF6B35',
                  fillOpacity: 0.35, // Encore plus visible
                  weight: 1.5,
                  dashArray: 'none',
                }}
                className="user-location-halo-middle"
              />
              {/* Halo intérieur - le plus visible */}
              <LazyCircle
                center={[userGPSLocation.lat, userGPSLocation.lon]}
                radius={80} // Zone de 80m pour le halo intérieur
                pathOptions={{
                  color: '#FF6B35',
                  fillColor: '#FF6B35',
                  fillOpacity: 0.45, // Très visible
                  weight: 2,
                  dashArray: 'none',
                }}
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
              pathOptions={{
                color: '#9CA3AF',
                fillColor: '#9CA3AF',
                fillOpacity: 0.15, // Zone grisée discrète
                weight: 1,
                dashArray: '8 4', // Bordure en pointillés
              }}
              className="empty-map-zone"
            />
          )}

          {/* 🗺️ CARTE = ZONES UNIQUEMENT : Afficher uniquement les zones de densité, jamais de marqueurs individuels */}
          {/* 🎯 VISION PRODUIT : Filtrer selon l'état de balade */}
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
            
            // Calculer le radius en mètres basé sur la taille de la cellule
            const cellSizeDegrees = item.cell_size || 0.0018 // 200m par défaut
            // 1 degré ≈ 111km, donc cellSizeDegrees * 111000 mètres
            const radiusMeters = (cellSizeDegrees * 111000) / 2 // Rayon = demi-diamètre
            
            // Intensité basée sur le count (heatmap)
            const intensity = Math.min(1, item.count / 5) // Normaliser sur 5 personnes max
            
            // Opacité basée sur l'intensité (heatmap)
            const opacity = Math.min(0.35, 0.1 + (intensity * 0.25))
            
            const strokeWidth = Math.min(2, 0.5 + intensity * 1.5) // Largeur entre 0.5 et 2
            
            // 🔥 PHASE 1.1 : Utiliser LazyCircle et LazyPopup pour lazy loading
            return (
              <LazyCircle
                key={`walking-zone-${zoneKey}`}
                center={[item.lat, item.lon]} 
                radius={radiusMeters}
                pathOptions={{
                  color: '#10B981',
                  fillColor: '#10B981',
                  fillOpacity: opacity,
                  weight: strokeWidth,
                  dashArray: 'none', // Pas de dash, rendu heatmap fluide
                }}
              >
                <LazyPopup>
                  <div className="density-zone-popup">
                    <div style={{ fontWeight: 700, marginBottom: '0.75rem', color: '#059669', fontSize: '1.1rem' }}>
                      <span aria-hidden="true">🚶</span> Zone d'activité en balade
                    </div>
                    <div style={{ fontSize: '0.9375rem', color: '#1F2937', marginBottom: '0.5rem', lineHeight: '1.5' }}>
                      <strong>{item.count}</strong> {item.count > 1 ? 'personnes' : 'personne'} {item.count > 1 ? 'sont' : 'est'} en balade dans cette zone
                    </div>
                    {item.users && item.users.length > 0 && (
                      <div style={{ 
                        marginTop: '0.75rem', 
                        padding: '0.75rem', 
                        background: 'rgba(16, 185, 129, 0.1)', 
                        borderRadius: '8px',
                        fontSize: '0.875rem',
                        color: '#047857',
                        border: '1px solid rgba(16, 185, 129, 0.2)'
                      }}>
                        <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#059669' }}>
                          Chiens dans cette zone :
                        </div>
                        {item.users.slice(0, 5).filter(user => user && user.pet_id).map((user, i) => {
                          // 🔥 FIX AUDIT: Protection robuste - vérifier que user est valide
                          if (!user || !user.pet_id) return null
                          
                          // 🎯 VISION PRODUIT : Badges de matching discrets sur la carte
                          const isMutualLike = user.pet_id && likedPetIdsFromMatching.has(String(user.pet_id)) && user.has_liked_back
                          const isCompatible = user.compatibility_score && user.compatibility_score >= 70
                          const isAlreadySeen = user.pet_id && likedPetIdsFromMatching.has(String(user.pet_id))
                          
                          return (
                            <div key={user.pet_id || i} style={{ marginBottom: '0.375rem', paddingLeft: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                              <span>🐕 <strong>{user.pet_name || 'Chien'}</strong> avec {user.owner_name || 'Propriétaire'}</span>
                              {user.start_time && formatDuration && (
                                <span style={{ color: '#6B7280', fontSize: '0.8125rem' }}>
                                  • {formatDuration(user.start_time)}
                                </span>
                              )}
                              {/* 🎯 VISION PRODUIT : Badges discrets de matching */}
                              {isMutualLike && (
                                <span style={{ 
                                  fontSize: '0.75rem', 
                                  padding: '0.125rem 0.375rem', 
                                  backgroundColor: 'rgba(255, 107, 53, 0.15)', 
                                  color: '#C2410C',
                                  borderRadius: '4px',
                                  fontWeight: 500
                                }}>
                                  <span aria-hidden="true">❤️</span> Intérêt mutuel
                                </span>
                              )}
                              {!isMutualLike && isCompatible && (
                                <span style={{ 
                                  fontSize: '0.75rem', 
                                  padding: '0.125rem 0.375rem', 
                                  backgroundColor: 'rgba(16, 185, 129, 0.15)', 
                                  color: '#047857',
                                  borderRadius: '4px',
                                  fontWeight: 500
                                }}>
                                  ✨ Compatible
                                </span>
                              )}
                              {!isMutualLike && !isCompatible && isAlreadySeen && (
                                <span style={{ 
                                  fontSize: '0.75rem', 
                                  padding: '0.125rem 0.375rem', 
                                  backgroundColor: 'rgba(107, 114, 128, 0.15)', 
                                  color: '#4B5563',
                                  borderRadius: '4px',
                                  fontWeight: 500
                                }}>
                                  👁️ Déjà vu
                                </span>
                              )}
                            </div>
                          )
                        })}
                        {item.count > 5 && (
                          <div style={{ fontStyle: 'italic', marginTop: '0.5rem', color: '#6B7280' }}>
                            + {item.count - 5} autre{item.count - 5 > 1 ? 's' : ''} dans cette zone
                          </div>
                        )}
                      </div>
                    )}
                    <div style={{ 
                      marginTop: '0.75rem', 
                      padding: '0.625rem', 
                      background: 'rgba(16, 185, 129, 0.08)', 
                      borderRadius: '6px',
                      fontSize: '0.8125rem',
                      color: '#047857',
                      border: '1px solid rgba(16, 185, 129, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}>
                      <span>🔒</span>
                      <span>Zone d'activité floutée - pas de position exacte</span>
                    </div>
                    {isWalking && (
                      <div style={{ 
                        marginTop: '0.75rem', 
                        padding: '0.75rem', 
                        background: 'rgba(255, 107, 53, 0.1)', 
                        borderRadius: '8px',
                        fontSize: '0.875rem',
                        color: '#C2410C',
                        border: '1px solid rgba(255, 107, 53, 0.2)',
                        fontWeight: 600
                      }}>
                        <span aria-hidden="true">💡</span> Ouvrez la liste en bas pour liker les profils
                      </div>
                    )}
                  </div>
                </LazyPopup>
              </LazyCircle>
            )
          })}

          {/* 🗺️ CARTE = ZONES UNIQUEMENT : Zones de densité pour "Disponible aujourd'hui" */}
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
            
            // Calculer le radius en mètres basé sur la taille de la cellule
            const cellSizeDegrees = item.cell_size || 0.0018 // 200m par défaut
            // 1 degré ≈ 111km, donc cellSizeDegrees * 111000 mètres
            const radiusMeters = (cellSizeDegrees * 111000) / 2 // Rayon = demi-diamètre
            
            // Intensité basée sur le count (heatmap)
            const intensity = Math.min(1, item.count / 5) // Normaliser sur 5 personnes max
            
            // Opacité basée sur l'intensité (heatmap)
            const opacity = Math.min(0.3, 0.08 + (intensity * 0.22))
            
            const strokeWidth = Math.min(2, 0.5 + intensity * 1.5) // Largeur entre 0.5 et 2
            
            return (
              // 🔥 PHASE 1.1 : Utiliser LazyCircle et LazyPopup pour lazy loading
              <LazyCircle
                key={`density-zone-available-${zoneKey}`}
                center={[item.lat, item.lon]}
                radius={radiusMeters}
                pathOptions={{
                  color: '#F59E0B',
                  fillColor: '#F59E0B',
                  fillOpacity: opacity,
                  weight: strokeWidth,
                  dashArray: 'none', // Pas de dash, rendu heatmap fluide
                }}
              >
                <LazyPopup>
                  <div className="density-zone-popup">
                    <div style={{ fontWeight: 700, marginBottom: '0.75rem', color: '#D97706', fontSize: '1.1rem' }}>
                      <span aria-hidden="true">⚡</span> Zone d'activité disponible
                    </div>
                    <div style={{ fontSize: '0.9375rem', color: '#1F2937', marginBottom: '0.5rem', lineHeight: '1.5' }}>
                      <strong>{item.count}</strong> {item.count > 1 ? 'personnes' : 'personne'} {item.count > 1 ? 'sont' : 'est'} disponible{item.count > 1 ? 's' : ''} dans cette zone aujourd'hui
                    </div>
                    {item.users && item.users.length > 0 && (
                      <div style={{ 
                        marginTop: '0.75rem', 
                        padding: '0.75rem', 
                        background: 'rgba(245, 158, 11, 0.1)', 
                        borderRadius: '8px',
                        fontSize: '0.875rem',
                        color: '#92400E',
                        border: '1px solid rgba(245, 158, 11, 0.2)'
                      }}>
                        <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#D97706' }}>
                          Chiens dans cette zone :
                        </div>
                        {item.users.slice(0, 5).filter(user => user && user.pet_id).map((user, i) => (
                          <div key={user.pet_id || i} style={{ marginBottom: '0.375rem', paddingLeft: '0.5rem' }}>
                            <span aria-hidden="true">🐾</span> <strong>{user.pet_name || 'Chien'}</strong> avec {user.owner_name || 'Propriétaire'}
                          </div>
                        ))}
                        {item.count > 5 && (
                          <div style={{ fontStyle: 'italic', marginTop: '0.5rem', color: '#6B7280' }}>
                            + {item.count - 5} autre{item.count - 5 > 1 ? 's' : ''} dans cette zone
                          </div>
                        )}
                      </div>
                    )}
                    <div style={{ 
                      marginTop: '0.75rem', 
                      padding: '0.625rem', 
                      background: 'rgba(245, 158, 11, 0.08)', 
                      borderRadius: '6px',
                      fontSize: '0.8125rem',
                      color: '#92400E',
                      border: '1px solid rgba(245, 158, 11, 0.15)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}>
                      <span>🔒</span>
                      <span>Zone d'activité floutée - pas de position exacte</span>
                    </div>
                    {isWalking && (
                      <div style={{ 
                        marginTop: '0.75rem', 
                        padding: '0.75rem', 
                        background: 'rgba(255, 107, 53, 0.1)', 
                        borderRadius: '8px',
                        fontSize: '0.875rem',
                        color: '#C2410C',
                        border: '1px solid rgba(255, 107, 53, 0.2)',
                        fontWeight: 600
                      }}>
                        <span aria-hidden="true">💡</span> Ouvrez la liste en bas pour liker les profils
                      </div>
                    )}
                  </div>
                </LazyPopup>
              </LazyCircle>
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
            aria-label={drawerLeftOpen ? 'Fermer la liste des chiens autour de toi' : 'Ouvrir la liste des chiens autour de toi'}
            title={drawerLeftOpen ? 'Fermer la liste' : 'Voir les chiens autour de toi'}
          >
            <span className="arrow-icon">{drawerLeftOpen ? '→' : '←'}</span>
            <span className="toggle-label">Chiens autour</span>
            {hasDataInLeftDrawer && (
              <span className="toggle-badge">{availableTodayUsers.length + visibleZonesForMap.planned.length}</span>
            )}
          </button>

          {/* Panneau latéral gauche */}
          <div className={`side-drawer side-drawer-left ${drawerLeftOpen ? 'open' : ''}`}>
            <div className="side-drawer-header">
              <h3 className="side-drawer-title">
                <span aria-hidden="true">🐾</span> Chiens autour de toi
              </h3>
              <p style={{ fontSize: '0.75rem', color: '#6B7280', marginTop: '0.25rem', fontWeight: 400 }}>
                Ces chiens sont dans ton quartier. Démarre une balade pour les voir en temps réel.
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
                      <span aria-hidden="true">🌍</span> Même de villes différentes, l'intérêt mutuel sera créé ! La distance affecte seulement la compatibilité.
                    </div>
                  </div>

                  {/* 🎯 VISION PRODUIT : Matching passif - max 3 profils/jour */}
                  {passiveMatchingProfiles.length > 0 && (
                <div className="users-section">
                  <h4 className="section-title section-available">
                    Chiens souvent en balade près de toi ({passiveMatchingProfiles.length}/{PASSIVE_MATCHING_LIMIT})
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
                    <span aria-hidden="true">💡</span> Maximum {PASSIVE_MATCHING_LIMIT} profils par jour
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
                          onLike={activePetId && item.pet_id ? () => {
                            handleLikeFromMap(item.pet_id, 'map', 'deferred')
                            handlePassiveMatchingSeen(item.pet_id)
                          } : null}
                          isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                          isDisabled={!activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                          isPending={likingPetId === item.pet_id}
                          formatDuration={formatDuration}
                          likeType="deferred"
                        />
                      )
                    })}
                  </div>
                  {passiveMatchingSeenToday.size >= PASSIVE_MATCHING_LIMIT && (
                    <div style={{
                      marginTop: '1rem',
                      padding: '1rem',
                      background: 'rgba(255, 107, 53, 0.1)',
                      borderRadius: '12px',
                      border: '1px solid rgba(255, 107, 53, 0.2)',
                      textAlign: 'center'
                    }}>
                      <p style={{ margin: 0, fontSize: '0.875rem', color: '#C2410C', fontWeight: 600 }}>
                        ✅ Tu as vu {PASSIVE_MATCHING_LIMIT} profils aujourd'hui
                      </p>
                      <p style={{ margin: '0.5rem 0 0 0', fontSize: '0.8125rem', color: '#92400E' }}>
                        Reviens demain pour découvrir de nouveaux profils ou lance une balade !
                      </p>
                    </div>
                  )}
                </div>
              )}

              {/* 🔥 FIX PROD : Afficher TOUS les utilisateurs disponibles (pas seulement les 3 du matching passif) */}
              {availableTodayUsers.length > 0 && (
                <div className="users-section">
                  <h4 className="section-title section-available">
                    Chiens disponibles ({availableTodayUsers.length})
                  </h4>
                  <div className="users-items">
                    {availableTodayUsers.filter(item => item && item.pet_id && item.user_id).map((item) => {
                      // 🔥 FIX AUDIT: Protection robuste - vérifier que item est valide
                      if (!item || !item.pet_id || !item.user_id) return null
                      
                      return (
                        <MapUserListItem
                          key={`list-available-all-${item.user_id}-${item.pet_id}`}
                          item={item}
                          type="available"
                          onLike={activePetId && item.pet_id ? () => {
                            handleLikeFromMap(item.pet_id, 'map', 'deferred')
                            handlePassiveMatchingSeen(item.pet_id)
                          } : null}
                          isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                          isDisabled={!activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                          isPending={likingPetId === item.pet_id}
                          formatDuration={formatDuration}
                          likeType="deferred"
                        />
                      )
                    })}
                  </div>
                </div>
              )}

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
                Ces chiens sont en balade près de toi. Tu peux les croiser.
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
                        isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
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

      {/* 🔥 NOUVEAU : Modal de sélection du chien pour liker (si plusieurs chiens disponibles) */}
      {petSelectorOpen && availablePetsForLike.length > 0 && (
        <div className="pet-selector-modal-overlay" onClick={() => {
          setPetSelectorOpen(false)
          setPendingLike(null)
        }}>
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

