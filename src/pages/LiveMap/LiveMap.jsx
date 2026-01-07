import { useState, useEffect, useMemo, useCallback, useRef } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useOptimisticWalkStart } from '@/hooks/useOptimisticWalkStart'
import { useNavigate } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Popup, Circle, useMap } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createUserIcon } from '@/lib/leafletConfig'
import { walkStatusApi, locationApi, likeApi, walkSocialApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { geocodeCity } from '@/lib/geocoding'
import { useGeolocation } from '@/hooks/useGeolocation'
import { syncAllWalkQueries } from '@/utils/walkSync'
import LazyImage from '@/components/LazyImage/LazyImage'
import ProximityAlert from '@/components/ProximityAlert/ProximityAlert'
import MapUserPopup from '@/components/MapUserPopup/MapUserPopup'
import MapUserListItem from '@/components/MapUserListItem/MapUserListItem'
import WalkViewCounter from '@/components/WalkViewCounter/WalkViewCounter'
import WalkStreak from '@/components/WalkStreak/WalkStreak'
import SocialStats from '@/components/SocialStats/SocialStats'
import ZoneActiveBadge from '@/components/ZoneActiveBadge/ZoneActiveBadge'
import SocialHistory from '@/components/SocialHistory/SocialHistory'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import 'leaflet/dist/leaflet.css'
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

const createAvailableIcon = () => {
  return L.divIcon({
    className: 'canimeet-available-marker',
    html: `
      <div style="
        background: linear-gradient(135deg, #F59E0B 0%, #D97706 100%);
        width: 36px;
        height: 36px;
        border-radius: 50%;
        border: 3px solid white;
        box-shadow: 0 4px 12px rgba(245, 158, 11, 0.35), 0 0 0 3px rgba(245, 158, 11, 0.1);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        position: relative;
      ">🐾</div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36],
  })
}

const createPlannedIcon = () => {
  return L.divIcon({
    className: 'canimeet-planned-marker',
    html: `
      <div style="
        background: linear-gradient(135deg, #3B82F6 0%, #2563EB 100%);
        width: 36px;
        height: 36px;
        border-radius: 50%;
        border: 3px solid white;
        box-shadow: 0 4px 12px rgba(59, 130, 246, 0.35), 0 0 0 3px rgba(59, 130, 246, 0.1);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 18px;
        position: relative;
      ">📅</div>
    `,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
    popupAnchor: [0, -36],
  })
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
  const { activePetId, pets } = useActivePetStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { getCurrentPosition } = useGeolocation({ timeout: 10000 })
  
  // États pour la refonte UX/UI
  const [bounds, setBounds] = useState(null)
  const [zoom, setZoom] = useState(13)
  
  // 🔥 FIX P2 : Hook personnalisé pour optimistic update (évite duplication)
  const { performOptimisticUpdate } = useOptimisticWalkStart({
    user,
    pets,
    bounds,
    zoom
  })
  const [mapVisible, setMapVisible] = useState(true)
  const [connectionType, setConnectionType] = useState('wifi')
  const [batteryLevel, setBatteryLevel] = useState(100)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const boundsTimeoutRef = useRef(null)
  const [isGpsUpdating, setIsGpsUpdating] = useState(false) // 🔥 FIX #7 : Indicateur GPS en cours
  
  // 🔥 MODALS STABLES : États pour contrôler l'ouverture/fermeture des modals
  const [loadingModalOpen, setLoadingModalOpen] = useState(true)
  const [emptyStateModalOpen, setEmptyStateModalOpen] = useState(true) // 🔥 FIX : Initialiser à true pour être visible
  const [visibilityModalOpen, setVisibilityModalOpen] = useState(true)
  const [likesCounterModalOpen, setLikesCounterModalOpen] = useState(true)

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

  // 🔥 SYNCHRONISATION INSTANTANÉE : Query pour vérifier si l'utilisateur est en balade
  const { data: myWalkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!user && !!activePetId,
    staleTime: 0, // 🔥 SYNCHRONISATION INSTANTANÉE : Toujours considérer comme stale
    refetchInterval: isRealtimeConnected ? false : 10000, // 🔥 SYNCHRONISATION INSTANTANÉE : Désactiver polling si SSE connecté
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  // 🔥 STABILITÉ : Mémoïser le statut pour éviter les recréations d'états
  const myWalkStatus = useMemo(() => myWalkStatusData?.data || null, [myWalkStatusData?.data])
  const isWalking = useMemo(() => myWalkStatus?.status === 'walking_now', [myWalkStatus?.status])

  // 🔥 PHASE 1 : Mutation pour terminer la balade depuis l'indicateur de visibilité
  const endWalkMutation = useMutation({
    mutationFn: async (petId) => {
      return await walkStatusApi.endWalk(petId)
    },
    onMutate: async () => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Optimistic update immédiat
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', activePetId] })
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'map-data'], exact: false })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', activePetId])
      const previousMapData = queryClient.getQueryData(['walk-status', 'map-data', bounds, zoom])
      
      // Mettre à jour le statut personnel
      queryClient.setQueryData(['walk-status', 'my', activePetId], (old) => ({
        ...old,
        data: { ...old?.data, status: 'offline', start_time: null }
      }))
      
      // 🔥 FIX : Retirer l'utilisateur du cache de la carte (avec protection contre boucles infinies)
      if (user && activePetId) {
        // 🔥 FIX : Utiliser setQueryData au lieu de setQueriesData pour éviter les boucles infinies
        // Mettre à jour seulement la query active (celle avec les bounds/zoom actuels)
        const activeQueryKey = ['walk-status', 'map-data', bounds, zoom]
        queryClient.setQueryData(activeQueryKey, (oldData) => {
          if (!oldData) return oldData
          
          const walkingNow = [...(oldData?.data?.walking_now || oldData?.walking_now || [])]
          const filteredWalkingNow = walkingNow.filter(
            item => !(item.user_id === user.id && item.pet_id === activePetId)
          )
          
          // Préserver la structure des données
          if (oldData.data) {
            return {
              ...oldData,
              data: {
                ...oldData.data,
                walking_now: filteredWalkingNow
              }
            }
          } else {
            return {
              ...oldData,
              walking_now: filteredWalkingNow
            }
          }
        })
      }
      
      return { previousStatus, previousMapData }
    },
    onSuccess: async () => {
      // 🔥 PRIORITÉ 2 : Mettre à jour le streak après la fin de balade
      if (activePetId) {
        try {
          await walkSocialApi.updateStreak(activePetId)
        } catch (error) {
          logger.warn('[LiveMap] Erreur mise à jour streak:', error)
        }
      }
      
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      toast.success('Balade terminée ! 🎉', { duration: 3000, icon: '✅' })
    },
    onError: (error, variables, context) => {
      if (context?.previousStatus) {
        queryClient.setQueryData(['walk-status', 'my', activePetId], context.previousStatus)
      }
      toast.error('Erreur lors de la fin de balade', { duration: 3000 })
    }
  })

  const handleEndWalk = useCallback(() => {
    if (!activePetId || endWalkMutation.isPending) return
    endWalkMutation.mutate(activePetId)
  }, [activePetId, endWalkMutation])

  // 🔥 REFONTE UX/UI : État pour suivre les likes en cours (feedback visuel)
  // Déclaré avant la mutation pour éviter les erreurs de référence
  const [likingPetId, setLikingPetId] = useState(null)

  // 🔥 NOUVEAU : Mutation pour liker depuis la carte avec source 'map'
  const likeFromMapMutation = useMutation({
    mutationFn: async ({ toPetId, source = 'map' }) => {
      if (!activePetId) {
        throw new Error('Aucun animal actif')
      }
      return await likeApi.like({
        from_pet_id: activePetId,
        to_pet_id: toPetId,
        is_liked: true,
        source: source, // 🔥 NOUVEAU : Indiquer que le like vient de la carte/balade
      })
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
      
      // 🔥 FEEDBACK INSTANTANÉ : Gérer l'ouverture automatique du chat si c'est un match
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
                🎉 Match !
              </div>
              <div style={{ fontSize: '0.875rem', color: '#666' }}>
                Vous pouvez maintenant discuter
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
        toast.success('Like envoyé ! ❤️', {
          duration: 2000,
          icon: '❤️',
          className: 'success-feedback', // Animation de succès
        })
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
  const handleLikeFromMap = useCallback((petId, source = 'map') => {
    // 🔥 NOUVEAU : Vérifier si le chien a déjà été liké dans le matching
    if (likedPetIdsFromMatching.has(String(petId))) {
      triggerHaptic('error')
      toast.error('Vous avez déjà liké ce chien dans le matching. Vous ne pouvez plus le liker depuis la carte.', {
        duration: 4000,
        icon: 'ℹ️',
      })
      return
    }
    // 🔥 FEEDBACK INSTANTANÉ : Vérifications immédiates avec feedback visuel
    if (mapLikesToday.length >= 2) {
      triggerHaptic('error')
      toast.error('Limite de 2 likes par jour depuis la carte atteinte', {
        duration: 3000,
        icon: '⚠️',
      })
      return
    }
    if (mapLikesToday.includes(petId)) {
      triggerHaptic('error')
      toast.error('Vous avez déjà liké ce profil aujourd\'hui', {
        duration: 2000,
        icon: '✓',
      })
      return
    }
    // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback + mise à jour optimiste immédiate
    triggerHaptic('impact')
    // Mettre à jour l'état pending immédiatement (avant la mutation)
    setLikingPetId(petId)
    likeFromMapMutation.mutate({ toPetId: petId, source })
  }, [mapLikesToday, likeFromMapMutation, triggerHaptic, likedPetIdsFromMatching])
  
  // 🔥 NOUVEAU : Handler pour liker depuis la balade (source: 'walk')
  const handleLikeFromWalk = useCallback((petId) => {
    handleLikeFromMap(petId, 'walk')
  }, [handleLikeFromMap])

  // 🔥 REFONTE UX/UI : Mutation pour démarrer une balade depuis la carte
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 FIX CRITIQUE #1 : Démarrer immédiatement sans attendre GPS
      const updatePromise = walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
      })

      // 🔥 FIX CRITIQUE #1 : Récupérer GPS en arrière-plan avec indicateur visuel
      setIsGpsUpdating(true)
      getCurrentPosition()
        .then((gpsPosition) => {
          if (gpsPosition) {
            walkStatusApi.updateStatus({
              pet_id: petId,
              status: 'walking_now',
              latitude: gpsPosition.latitude,
              longitude: gpsPosition.longitude,
            }).then(() => {
              setIsGpsUpdating(false)
              // Toast discret pour confirmer la mise à jour GPS
              toast('📍 Position GPS mise à jour', {
                icon: '✅',
                duration: 2000,
              })
            }).catch((error) => {
              setIsGpsUpdating(false)
              logger.warn('[LiveMap] Erreur mise à jour GPS:', error)
            })
          } else {
            setIsGpsUpdating(false)
          }
        })
        .catch((error) => {
          setIsGpsUpdating(false)
          logger.warn('[LiveMap] GPS non disponible:', error)
        })

      return await updatePromise
    },
    onMutate: async ({ petId }) => {
      // 🔥 FIX P2 : Utiliser le hook personnalisé pour éviter duplication
      return await performOptimisticUpdate(petId)
    },
    onSuccess: () => {
      // 🔥 PHASE 6 : Haptic feedback de succès
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50])
      }
      
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      toast.success('Balade démarrée ! 🚶 Vous êtes visible sur la carte', {
        duration: 3000,
        icon: '🐾',
      })
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE #5 : Rollback visible en cas d'erreur
      if (context?.previousStatus) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousStatus)
      }
      
      // 🔥 FIX CRITIQUE #5 : Rollback aussi du cache de la carte
      if (context?.previousMapData) {
        queryClient.setQueryData(['walk-status', 'map-data'], context.previousMapData)
      }
      
      logger.error('[LiveMap] Erreur démarrage balade:', error)
      
      // 🔥 FIX : Gestion spéciale pour erreur 409 (balade déjà en cours)
      if (error?.response?.status === 409) {
        // Synchroniser l'état actuel depuis le serveur
        queryClient.invalidateQueries({ queryKey: ['walk-status', 'my', variables.petId] })
        queryClient.refetchQueries({ queryKey: ['walk-status', 'my', variables.petId] }).catch(() => {})
        
        toast.error('Une balade est déjà en cours. Terminez-la d\'abord.', {
          duration: 5000,
          icon: '⚠️',
          className: 'error-feedback',
        })
      } else {
        const errorMsg = error?.response?.data?.error || error?.message || 'Erreur lors du démarrage de la balade'
        
        // 🔥 FIX CRITIQUE #5 : Toast d'erreur amélioré
        toast.error(errorMsg, {
          duration: 6000,
          icon: '❌',
          className: 'error-feedback',
        })
      }
      
      // 🔥 FIX CRITIQUE #5 : Haptic feedback pour erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  // 🔥 REFONTE UX/UI : Handler pour démarrer une balade avec protection race condition
  const handleStartWalk = useCallback(() => {
    // 🔥 FIX CRITIQUE #3 : Empêcher les clics multiples (race condition)
    if (startWalkMutation.isPending) {
      return
    }
    
    if (!user) {
      toast.error('Connectez-vous pour démarrer une balade')
      return
    }
    
    // 🔥 FIX : Vérifier d'abord si activePetId existe avant de vérifier pets
    if (!activePetId) {
      toast.error('Sélectionnez un animal pour démarrer la balade', { icon: '🐾' })
      return
    }
    
    // 🔥 FIX : Vérifier si une balade est déjà en cours avant de démarrer (évite erreur 409)
    if (isWalking) {
      toast.error('Une balade est déjà en cours. Terminez-la d\'abord.', {
        icon: '⚠️',
        duration: 4000,
        className: 'error-feedback',
      })
      return
    }
    
    // Si activePetId existe, on peut démarrer la balade directement
    startWalkMutation.mutate({ petId: activePetId })
  }, [user, activePetId, startWalkMutation, isWalking])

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
    refetch: refetchMapData,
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
    // 🗺️ OPTIMISATION : Placeholder data pour affichage immédiat
    placeholderData: (previousData) => previousData,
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
        if (emptyStateModalOpen) {
          setEmptyStateModalOpen(false)
        }
        if (visibilityModalOpen) {
          setVisibilityModalOpen(false)
        }
      }
    }
    
    if (emptyStateModalOpen || visibilityModalOpen) {
      window.addEventListener('keydown', handleEscape)
      return () => {
        window.removeEventListener('keydown', handleEscape)
      }
    }
  }, [emptyStateModalOpen, visibilityModalOpen])

  // 🔥 STABILITÉ : Mémoïser les données pour éviter les recréations de marqueurs
  // Cela empêche les marqueurs de bouger inutilement
  const walkingNow = useMemo(() => {
    const data = Array.isArray(mapData?.data?.walking_now) ? mapData.data.walking_now : 
                 Array.isArray(mapData?.walking_now) ? mapData.walking_now : []
    // 🔥 STABILITÉ : Trier par ID pour garantir un ordre stable et éviter les recréations
    return [...data].sort((a, b) => (a.id || '').localeCompare(b.id || ''))
  }, [mapData])
  
  // 🗺️ ZONES DE DENSITÉ : Filtrer available_today pour ne garder que les zones de densité
  const availableToday = useMemo(() => {
    const data = Array.isArray(mapData?.data?.available_today) ? mapData.data.available_today : 
                 Array.isArray(mapData?.available_today) ? mapData.available_today : []
    // 🔥 STABILITÉ : Trier par ID pour garantir un ordre stable et éviter les recréations
    return [...data].sort((a, b) => (a.id || '').localeCompare(b.id || ''))
  }, [mapData])
  
  const planned = useMemo(() => {
    const data = Array.isArray(mapData?.data?.planned) ? mapData.data.planned : 
                 Array.isArray(mapData?.planned) ? mapData.planned : []
    // 🔥 STABILITÉ : Trier par ID pour garantir un ordre stable et éviter les recréations
    return [...data].sort((a, b) => (a.id || '').localeCompare(b.id || ''))
  }, [mapData])
  
  // 🔥 STABILITÉ : Mémoïser les icônes pour éviter les recréations à chaque render
  // Cela empêche les marqueurs de rebondir visuellement
  // 🗺️ ZONES D'ACTIVITÉ : Plus de markers individuels, on utilise des zones d'activité
  // const walkingNowIcon = useMemo(() => createWalkingNowIcon(), [])
  const availableIcon = useMemo(() => createAvailableIcon(), [])
  const plannedIcon = useMemo(() => createPlannedIcon(), [])
  const userIcon = useMemo(() => createUserIcon(), [])
  
  // 🔥 STABILITÉ : Mémoïser les états pour éviter les recréations d'overlays
  const isEmptyState = useMemo(() => {
    return !isLoading && walkingNow.length === 0 && availableToday.length === 0 && planned.length === 0
  }, [isLoading, walkingNow.length, availableToday.length, planned.length])
  
  // 🎯 MODAL LISTE : Visible uniquement lorsqu'on est en balade
  const hasDataForDrawer = useMemo(() => {
    // Afficher uniquement si l'utilisateur est en balade ET qu'il y a des données
    return isWalking && (walkingNow.length > 0 || availableToday.length > 0 || planned.length > 0)
  }, [isWalking, walkingNow.length, availableToday.length, planned.length])
  
  // 🔥 STABILITÉ : Mémoïser toutes les conditions d'affichage pour éviter les recréations
  const showVisibilityIndicator = useMemo(() => {
    return isWalking && !!user
  }, [isWalking, user])
  
  const showLikesCounter = useMemo(() => {
    return !!user && !!activePetId
  }, [user, activePetId])
  
  // 🎯 MODAL LISTE : showStartWalkButton non utilisé pour l'instant (CTA commenté)
  // const showStartWalkButton = useMemo(() => {
  //   return !isWalking && !!user && !!activePetId
  // }, [isWalking, user, activePetId])
  
  const showEmptyStateCTA = useMemo(() => {
    return !isWalking && !!user && !!activePetId
  }, [isWalking, user, activePetId])
  
  // 🔥 STABILITÉ : Mémoïser la classe du compteur de likes pour éviter les recréations
  const likesCounterClass = useMemo(() => {
    return `likes-counter-floating ${mapLikesToday.length >= 2 ? 'exhausted' : ''}`
  }, [mapLikesToday.length])
  
  
  // 🎯 MODAL LISTE : Ouvrir automatiquement le drawer quand on démarre une balade (une seule fois)
  const drawerAutoOpenedRef = useRef(false)
  useEffect(() => {
    // Ouvrir automatiquement uniquement si on est en balade et qu'il y a des données
    if (isWalking && !drawerAutoOpenedRef.current && (walkingNow.length > 0 || availableToday.length > 0 || planned.length > 0)) {
      // Utiliser setTimeout pour éviter les cascades de rendu
      setTimeout(() => {
        setDrawerOpen(true)
        drawerAutoOpenedRef.current = true
      }, 100)
    }
    // Réinitialiser quand on arrête la balade
    if (!isWalking) {
      drawerAutoOpenedRef.current = false
      // Utiliser setTimeout pour éviter les cascades de rendu
      setTimeout(() => {
        setDrawerOpen(false)
      }, 0)
    }
  }, [isWalking, walkingNow.length, availableToday.length, planned.length])
  
  // 🔥 FIX : Logger seulement en mode développement (éviter pollution logs production)
  useEffect(() => {
    if (import.meta.env.DEV && mapData && walkingNow.length === 0 && (availableToday.length > 0 || planned.length > 0)) {
      logger.debug('[LiveMap] walking_now vide mais autres données présentes:', {
        mapDataKeys: Object.keys(mapData || {}),
        dataKeys: Object.keys(mapData?.data || {}),
        availableToday: availableToday.length,
        planned: planned.length
      })
    }
  }, [mapData, walkingNow.length, availableToday.length, planned.length])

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

  // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur pour formater les durées
  const formatDuration = (startTime) => {
    if (!startTime) return ''
    const start = new Date(startTime)
    const now = new Date()
    const diffMinutes = Math.round((now - start) / 60000)
    if (diffMinutes < 60) return `${diffMinutes} min`
    const hours = Math.floor(diffMinutes / 60)
    const minutes = diffMinutes % 60
    return `${hours}h${minutes > 0 ? minutes : ''}`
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

  // 🔥 FEEDBACK INSTANTANÉ : Protection globale avec skeleton
  if (!user) {
    return (
      <div className="live-map-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de la carte...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement initial avec skeleton
  if (isLoading && !mapData) {
    return (
      <div className="live-map-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de la carte vivante...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Recherche des utilisateurs en balade près de vous</small>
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
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>{errorMessage}</p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                💡 <strong>Pas de panique !</strong> Vérifiez votre connexion internet et réessayez.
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
              🔄 Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="live-map-page">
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
      
      {/* 🎯 MOBILE-FIRST : Indicateur de visibilité discret */}
      {showVisibilityIndicator && visibilityModalOpen && (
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
          <button 
            className="btn-end-walk"
            onClick={handleEndWalk}
            disabled={endWalkMutation.isPending}
          >
            {endWalkMutation.isPending ? '...' : 'Terminer'}
          </button>
        </div>
      )}

      {/* 🗺️ MICRO-COPY DE SÉCURITÉ : Discret en haut */}
      <div className="map-privacy-notice">
        🔒 Nous montrons des zones actives, pas des positions exactes
      </div>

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
            <div style={{ fontWeight: 600, marginBottom: '0.25rem' }}>Chargement de votre ville...</div>
            <div style={{ fontSize: '0.875rem', color: '#6B7280' }}>
              Centrage sur {userLocation?.city || 'votre localisation'}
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
        
        {center && (
          <>
            {/* 🗺️ ZONES D'ACTIVITÉ : Zoom max fixé à 14 (jamais de position exacte) */}
            <MapContainer
            center={center}
            zoom={zoom}
            minZoom={6}
            maxZoom={14}
            style={{ height: '100%', width: '100%' }}
            {...defaultMapOptions}
          >
          <TileLayer url={osmTileUrl} {...tileLayerOptions} />
          
          {/* Centrer la carte sur la ville de l'utilisateur */}
          <MapCenter center={center} zoom={13} />
          
          <MapBoundsUpdater
            onBoundsChange={handleBoundsChange}
            onZoomChange={handleZoomChange}
          />

          {/* Marqueur utilisateur (si position GPS disponible) */}
          {userGPSLocation && (
            <Marker position={[userGPSLocation.lat, userGPSLocation.lon]} icon={userIcon}>
              <Popup>
                <div className="popup-content">
                  <div style={{ 
                    display: 'flex', 
                    alignItems: 'center', 
                    gap: '0.5rem', 
                    marginBottom: '0.5rem',
                    justifyContent: 'center'
                  }}>
                    <span style={{ fontSize: '1.5rem' }}>📍</span>
                    <strong style={{ fontSize: '1.1rem' }}>Vous êtes ici</strong>
                  </div>
                  {userLocation?.city && (
                    <div style={{ 
                      padding: '0.5rem', 
                      background: 'rgba(255, 107, 53, 0.1)', 
                      borderRadius: '8px'
                    }}>
                      <small style={{ display: 'block', fontWeight: 600, color: '#FF6B35' }}>
                        {userLocation.city}
                      </small>
                    </div>
                  )}
                </div>
              </Popup>
            </Marker>
          )}

          {/* 🎯 NIVEAUX D'AFFICHAGE : Zones d'activité pour "En balade maintenant" */}
          {/* Niveau 1 (Exploration) : Zones anonymes si pas en balade */}
          {/* Niveau 2 (Participation) : Zones avec infos minimales si en balade */}
          {walkingNow.filter(item => {
            // Validation stricte avant affichage
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180
          }).map((item, index) => {
            // Si c'est une zone de densité (type: 'density_zone')
            if (item.type === 'density_zone' && item.count) {
              // Calculer le radius en mètres basé sur la taille de la cellule
              const cellSizeDegrees = item.cell_size || 0.01
              // 1 degré ≈ 111km, donc cellSizeDegrees * 111000 mètres
              const radiusMeters = (cellSizeDegrees * 111000) / 2 // Rayon = demi-diamètre
              
              // Intensité basée sur le count
              const intensity = Math.min(1, item.count / 5) // Normaliser sur 5 personnes max
              
              // 🎯 NIVEAU 1 (Exploration) : Zones anonymes si pas en balade
              // 🎯 NIVEAU 2 (Participation) : Zones avec infos si en balade
              const isExplorationMode = !isWalking
              
              // Opacité : plus transparente en exploration, normale en participation
              const opacity = isExplorationMode 
                ? Math.min(0.2, 0.05 + (intensity * 0.15)) // Exploration : 0.05-0.2
                : Math.min(0.4, 0.15 + (intensity * 0.25)) // Participation : 0.15-0.4
              
              const strokeWidth = Math.min(3, 1 + intensity * 2) // Largeur entre 1 et 3
              
              return (
                <Circle
                  key={`walking-zone-${index}`}
                  center={[item.lat, item.lon]}
                  radius={radiusMeters}
                  pathOptions={{
                    color: '#10B981',
                    fillColor: '#10B981',
                    fillOpacity: opacity,
                    weight: strokeWidth,
                    dashArray: isExplorationMode ? '12, 8' : '8, 4', // Plus espacé en exploration
                  }}
                >
                  <Popup>
                    <div className="density-zone-popup">
                      {isExplorationMode ? (
                        // 🎯 NIVEAU 1 : Exploration - "Ah, ici il y a du monde"
                        <>
                          <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#059669' }}>
                            💚 Activité dans cette zone
                          </div>
                          <div style={{ fontSize: '0.875rem', color: '#666', marginBottom: '0.5rem' }}>
                            {item.count} {item.count > 1 ? 'personnes' : 'personne'} en balade dans cette zone
                          </div>
                          <div style={{ 
                            marginTop: '0.5rem', 
                            padding: '0.5rem', 
                            background: 'rgba(16, 185, 129, 0.1)', 
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            color: '#047857',
                            fontStyle: 'italic'
                          }}>
                            💡 Démarrez votre balade pour voir plus de détails
                          </div>
                        </>
                      ) : (
                        // 🎯 NIVEAU 2 : Participation - Infos minimales mais floutées
                        <>
                          <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#059669' }}>
                            🚶 Zone d'activité en balade
                          </div>
                          <div style={{ fontSize: '0.875rem', color: '#666', marginBottom: '0.5rem' }}>
                            {item.count} {item.count > 1 ? 'personnes en balade' : 'personne en balade'} dans cette zone
                          </div>
                          {item.users && item.users.length > 0 && (
                            <div style={{ 
                              marginTop: '0.5rem', 
                              padding: '0.5rem', 
                              background: 'rgba(16, 185, 129, 0.1)', 
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              color: '#047857'
                            }}>
                              {item.users.slice(0, 3).map((user, i) => (
                                <div key={i} style={{ marginBottom: '0.25rem' }}>
                                  {user.pet_name} avec {user.owner_name}
                                </div>
                              ))}
                              {item.count > 3 && (
                                <div style={{ fontStyle: 'italic', marginTop: '0.25rem' }}>
                                  + {item.count - 3} autre{item.count - 3 > 1 ? 's' : ''}
                                </div>
                              )}
                            </div>
                          )}
                          <div style={{ 
                            marginTop: '0.5rem', 
                            padding: '0.5rem', 
                            background: 'rgba(16, 185, 129, 0.1)', 
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            color: '#047857'
                          }}>
                            🔒 Zone d'activité, pas de position exacte
                          </div>
                        </>
                      )}
                    </div>
                  </Popup>
                </Circle>
              )
            }
            
            // Fallback : ancien format (ne devrait plus arriver, mais on garde pour compatibilité)
            return (
              <div key={`walking-${item.id || index}`}>
                <Circle
                  center={[item.lat, item.lon]}
                  radius={550} // Zone de 550m (minimum de privacy)
                  pathOptions={{
                    color: '#10B981',
                    fillColor: '#10B981',
                    fillOpacity: 0.2,
                    weight: 2,
                    dashArray: '8, 4',
                  }}
                >
                  <Popup>
                    <div className="density-zone-popup">
                      <div style={{ fontWeight: 600, marginBottom: '0.5rem' }}>
                        Zone d'activité
                      </div>
                      <div style={{ fontSize: '0.75rem', color: '#047857' }}>
                        🔒 Zone d'activité, pas de position exacte
                      </div>
                    </div>
                  </Popup>
                </Circle>
              </div>
            )
          })}

          {/* 🎯 NIVEAUX D'AFFICHAGE : Zones d'activité pour "Disponible aujourd'hui" */}
          {/* Niveau 1 (Exploration) : Zones anonymes si pas en balade */}
          {/* Niveau 2 (Participation) : Zones avec infos minimales si en balade */}
          {availableToday.filter(item => {
            // Validation stricte avant affichage
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180
          }).map((item, index) => {
            // Si c'est une zone de densité (type: 'density_zone')
            if (item.type === 'density_zone' && item.count) {
              // Calculer le radius en mètres basé sur la taille de la cellule
              const cellSizeDegrees = item.cell_size || 0.01
              // 1 degré ≈ 111km, donc cellSizeDegrees * 111000 mètres
              const radiusMeters = (cellSizeDegrees * 111000) / 2 // Rayon = demi-diamètre
              
              // Intensité basée sur le count
              const intensity = Math.min(1, item.count / 5) // Normaliser sur 5 personnes max
              
              // 🎯 NIVEAU 1 (Exploration) : Zones anonymes si pas en balade
              // 🎯 NIVEAU 2 (Participation) : Zones avec infos si en balade
              const isExplorationMode = !isWalking
              
              // Opacité : plus transparente en exploration, normale en participation
              const opacity = isExplorationMode 
                ? Math.min(0.2, 0.05 + (intensity * 0.15)) // Exploration : 0.05-0.2
                : Math.min(0.35, 0.1 + (intensity * 0.25)) // Participation : 0.1-0.35
              
              const strokeWidth = Math.min(3, 1 + intensity * 2) // Largeur entre 1 et 3
              
              return (
                <Circle
                  key={`density-zone-available-${index}`}
                  center={[item.lat, item.lon]}
                  radius={radiusMeters}
                  pathOptions={{
                    color: '#F59E0B',
                    fillColor: '#F59E0B',
                    fillOpacity: opacity,
                    weight: strokeWidth,
                    dashArray: isExplorationMode ? '12, 8' : '8, 4', // Plus espacé en exploration
                  }}
                >
                  <Popup>
                    <div className="density-zone-popup">
                      {isExplorationMode ? (
                        // 🎯 NIVEAU 1 : Exploration - "Ah, ici il y a du monde"
                        <>
                          <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#D97706' }}>
                            💛 Activité dans cette zone
                          </div>
                          <div style={{ fontSize: '0.875rem', color: '#666', marginBottom: '0.5rem' }}>
                            {item.count} {item.count > 1 ? 'personnes' : 'personne'} disponible{item.count > 1 ? 's' : ''} dans cette zone
                          </div>
                          <div style={{ 
                            marginTop: '0.5rem', 
                            padding: '0.5rem', 
                            background: 'rgba(245, 158, 11, 0.1)', 
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            color: '#92400E',
                            fontStyle: 'italic'
                          }}>
                            💡 Démarrez votre balade pour voir plus de détails
                          </div>
                        </>
                      ) : (
                        // 🎯 NIVEAU 2 : Participation - Infos minimales mais floutées
                        <>
                          <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: '#D97706' }}>
                            ⚡ Zone d'activité disponible
                          </div>
                          <div style={{ fontSize: '0.875rem', color: '#666', marginBottom: '0.5rem' }}>
                            {item.count} {item.count > 1 ? 'personnes disponibles' : 'personne disponible'} dans cette zone
                          </div>
                          {item.users && item.users.length > 0 && (
                            <div style={{ 
                              marginTop: '0.5rem', 
                              padding: '0.5rem', 
                              background: 'rgba(245, 158, 11, 0.1)', 
                              borderRadius: '4px',
                              fontSize: '0.75rem',
                              color: '#92400E'
                            }}>
                              {item.users.slice(0, 3).map((user, i) => (
                                <div key={i} style={{ marginBottom: '0.25rem' }}>
                                  {user.pet_name} avec {user.owner_name}
                                </div>
                              ))}
                              {item.count > 3 && (
                                <div style={{ fontStyle: 'italic', marginTop: '0.25rem' }}>
                                  + {item.count - 3} autre{item.count - 3 > 1 ? 's' : ''}
                                </div>
                              )}
                            </div>
                          )}
                          <div style={{ 
                            marginTop: '0.5rem', 
                            padding: '0.5rem', 
                            background: 'rgba(245, 158, 11, 0.1)', 
                            borderRadius: '4px',
                            fontSize: '0.75rem',
                            color: '#92400E'
                          }}>
                            🔒 Zone d'activité, pas de position exacte
                          </div>
                        </>
                      )}
                    </div>
                  </Popup>
                </Circle>
              )
            }
            
            // Fallback : ancien format (marker individuel avec floutage)
            return (
              <div key={`available-${item.id || index}`}>
                <Marker
                  position={[item.lat, item.lon]}
                  icon={availableIcon}
                >
                  <Popup>
                    <MapUserPopup
                      item={item}
                      type="available"
                      onLike={activePetId && item.pet_id ? () => handleLikeFromMap(item.pet_id, 'map') : null}
                      isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                      isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                      isPending={likingPetId === item.pet_id}
                      likesRemaining={mapLikesToday.length > 0 ? 2 - mapLikesToday.length : undefined}
                      formatDuration={formatDuration}
                    />
                    <div className="privacy-notice">
                      🔒 Position approximative
                    </div>
                  </Popup>
                </Marker>
                <Circle
                  center={[item.lat, item.lon]}
                  radius={100}
                  pathOptions={{
                    color: '#F59E0B',
                    fillColor: '#F59E0B',
                    fillOpacity: 0.1,
                    weight: 1,
                    dashArray: '5, 5',
                  }}
                />
              </div>
            )
          })}

          {/* Marqueurs "Balade prévue" - REFONTE UX/UI */}
          {planned.filter(item => {
            // 🔥 FIX : Validation stricte avant affichage
            return item && 
                   typeof item.lat === 'number' && 
                   typeof item.lon === 'number' &&
                   !isNaN(item.lat) && 
                   !isNaN(item.lon) &&
                   item.lat >= -90 && item.lat <= 90 &&
                   item.lon >= -180 && item.lon <= 180
          }).map((item) => (
            <Marker
              key={`planned-${item.id}`}
              position={[item.lat, item.lon]}
              icon={plannedIcon}
            >
              <Popup>
                <MapUserPopup
                  item={item}
                  type="planned"
                  onLike={activePetId && item.pet_id ? () => handleLikeFromMap(item.pet_id, 'map') : null}
                  isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                  isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                  isPending={likingPetId === item.pet_id}
                  likesRemaining={mapLikesToday.length > 0 ? 2 - mapLikesToday.length : undefined}
                  formatDuration={formatDuration}
                />
                {item.location_name && (
                  <div className="location-notice">
                    📍 {item.location_name}
                  </div>
                )}
              </Popup>
            </Marker>
          ))}
          </MapContainer>
          </>
        )}
      </div>

      {/* 🔥 MODAL STABLE : Loading modal avec position fixed */}
      {isLoading && loadingModalOpen && (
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
      )}

      {/* 🔥 MODAL STABLE : État vide avec position fixed */}
      {isEmptyState && emptyStateModalOpen && (
        <>
          {/* Overlay pour fermer en cliquant à l'extérieur */}
          <div 
            className="map-modal-overlay"
            onClick={() => setEmptyStateModalOpen(false)}
            aria-label="Fermer le modal"
          />
          <div className="map-empty-state-modal">
            <button 
              className="modal-close-btn"
              onClick={(e) => {
                e.stopPropagation()
                setEmptyStateModalOpen(false)
              }}
              aria-label="Fermer"
            >
              ×
            </button>
            <div className="map-empty-state" onClick={(e) => e.stopPropagation()}>
          <div className="empty-visual">
            <div className="empty-icon-container">
              <span className="empty-icon-main">🐕</span>
              <span className="empty-icon-secondary">🗺️</span>
            </div>
            <div className="empty-pulse-ring"></div>
          </div>
          
          <h3 className="empty-title">La carte est calme...</h3>
          <p className="empty-subtitle">Personne n'est en balade dans cette zone pour le moment</p>
          
          {/* CTA Principal */}
          {showEmptyStateCTA && (
            <div className="empty-cta-main">
              <button 
                className="btn-start-walk-hero" 
                onClick={(e) => {
                  e.stopPropagation()
                  handleStartWalk()
                }}
                disabled={startWalkMutation.isPending}
              >
                {startWalkMutation.isPending ? (
                  <>
                    <span className="spinner-small"></span>
                    <span>Démarrage...</span>
                  </>
                ) : (
                  <>
                    <span className="btn-icon-large">🚶</span>
                    <div className="btn-text-group">
                      <span className="btn-text-main">Soyez le premier !</span>
                      <span className="btn-text-sub">Démarrer ma balade maintenant</span>
                    </div>
                  </>
                )}
              </button>
              <p className="cta-hint">Votre position sera visible des autres propriétaires</p>
            </div>
          )}
          
          {/* Suggestions secondaires */}
          <div className="empty-state-suggestions">
            <div 
              className="suggestion-item" 
              onClick={(e) => {
                e.stopPropagation()
                navigate('/activities/new?type=walk')
              }}
            >
              <span className="suggestion-icon">📅</span>
              <div className="suggestion-content">
                <strong>Planifier une balade</strong>
                <p>Organisez votre sortie à l'avance</p>
              </div>
              <span className="suggestion-arrow">→</span>
            </div>
            <div 
              className="suggestion-item" 
              onClick={(e) => {
                e.stopPropagation()
                navigate('/settings#notifications')
              }}
            >
              <span className="suggestion-icon">🔔</span>
              <div className="suggestion-content">
                <strong>Activer les alertes</strong>
                <p>Soyez notifié des balades proches</p>
              </div>
              <span className="suggestion-arrow">→</span>
            </div>
          </div>
          
          {/* Message encourageant */}
          <p className="empty-encouragement">
            💡 Les balades sont plus fréquentes entre <strong>8h-10h</strong> et <strong>17h-20h</strong>
          </p>
            </div>
          </div>
        </>
      )}

      {/* 🔥 MODAL STABLE : Compteur de likes avec position fixed */}
      {showLikesCounter && likesCounterModalOpen && (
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
      )}

      {/* 🎯 MOBILE-FIRST : CTA principal "Je suis en balade" - Thumb-friendly */}
      {/* {showStartWalkButton && startWalkButtonModalOpen && (
        <button
          className="btn-start-walk-main"
          onClick={handleStartWalk}
          disabled={startWalkMutation.isPending}
          aria-label="Je suis en balade"
        >
          {startWalkMutation.isPending ? (
            <>
              <span className="spinner-small"></span>
              <span>Démarrage...</span>
            </>
          ) : (
            <>
              <span className="btn-icon">🚶</span>
              <span>Je suis en balade</span>
            </>
          )}
        </button>
      )} */}

      {/* 🔥 FIX #7 : Indicateur GPS en arrière-plan */}
      {isGpsUpdating && (
        <div className="gps-update-indicator">
          <span className="gps-icon">📍</span>
          <span className="gps-text">Mise à jour de la position GPS...</span>
        </div>
      )}

      {/* 🎯 MOBILE-FIRST : Bottom sheet responsive */}
      {hasDataForDrawer && (
        <div 
          className={`map-bottom-sheet ${drawerOpen ? 'open' : ''}`}
          onTouchStart={(e) => {
            e.currentTarget.dataset.touchStart = e.touches[0].clientY
          }}
          onTouchMove={(e) => {
            const startY = parseFloat(e.currentTarget.dataset.touchStart || '0')
            const currentY = e.touches[0].clientY
            const diff = currentY - startY
            
            if (diff > 50 && drawerOpen) {
              setDrawerOpen(false)
              e.currentTarget.dataset.touchStart = currentY
            } else if (diff < -50 && !drawerOpen) {
              setDrawerOpen(true)
              e.currentTarget.dataset.touchStart = currentY
            }
          }}
        >
          <div className="sheet-handle"></div>
          <button
            className="sheet-toggle"
            onClick={() => setDrawerOpen(!drawerOpen)}
            aria-label={drawerOpen ? 'Fermer' : 'Ouvrir'}
          >
            <span>
              {drawerOpen ? 'Masquer' : 'Voir'} {walkingNow.length + availableToday.length + planned.length} {walkingNow.length + availableToday.length + planned.length > 1 ? 'personnes' : 'personne'}
            </span>
            <span className="sheet-badge">
              {walkingNow.length + availableToday.length + planned.length}
            </span>
          </button>
        
        {drawerOpen && (
          <div className="sheet-content">
            {/* 🎯 MOBILE-FIRST : Liste simplifiée - uniquement ce qui aide à liker */}
            {(walkingNow.length > 0 || availableToday.length > 0 || planned.length > 0) && (
              <div className="walk-users-list">
                <h3 className="users-list-title">
                  🚶 À proximité
                </h3>
          
                {/* Liste des utilisateurs en balade - Triés par distance */}
                {walkingNow.length > 0 && (
                  <div className="users-section">
                    <h4 className="section-title section-walking">
                      En balade ({walkingNow.length})
                    </h4>
                    <div className="users-items">
                      {[...walkingNow]
                        .filter(item => item)
                        .sort((a, b) => (a.distance_km || 999) - (b.distance_km || 999))
                        .map((item) => (
                        <MapUserListItem
                          key={`list-walking-${item.id}`}
                          item={item}
                          type="walking"
                          onLike={activePetId && item.pet_id ? () => handleLikeFromWalk(item.pet_id) : null}
                          isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                          isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                          isPending={likingPetId === item.pet_id}
                          formatDuration={formatDuration}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Liste des utilisateurs disponibles - Triés par distance */}
                {availableToday.length > 0 && (
                  <div className="users-section">
                    <h4 className="section-title section-available">
                      Disponibles ({availableToday.length})
                    </h4>
                    <div className="users-items">
                      {[...availableToday]
                        .filter(item => item)
                        .sort((a, b) => (a.distance_km || 999) - (b.distance_km || 999))
                        .map((item) => (
                        <MapUserListItem
                          key={`list-available-${item.id}`}
                          item={item}
                          type="available"
                          onLike={activePetId && item.pet_id ? () => handleLikeFromMap(item.pet_id, 'map') : null}
                          isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                          isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                          isPending={likingPetId === item.pet_id}
                          formatDuration={formatDuration}
                        />
                      ))}
                    </div>
                  </div>
                )}

                {/* Liste des balades prévues - Triées par heure */}
                {planned.length > 0 && (
                  <div className="users-section">
                    <h4 className="section-title section-planned">
                      Prévues ({planned.length})
                    </h4>
                    <div className="users-items">
                      {[...planned]
                        .filter(item => item)
                        .sort((a, b) => {
                          if (!a.planned_time || !b.planned_time) return 0
                          return new Date(a.planned_time) - new Date(b.planned_time)
                        })
                        .map((item) => (
                        <MapUserListItem
                          key={`list-planned-${item.id}`}
                          item={item}
                          type="planned"
                          onLike={activePetId && item.pet_id ? () => handleLikeFromMap(item.pet_id, 'map') : null}
                          isLiked={item.pet_id ? (mapLikesToday.includes(item.pet_id) || likedPetIdsFromMatching.has(String(item.pet_id))) : false}
                          isDisabled={mapLikesToday.length >= 2 || !activePetId || (item.pet_id ? likedPetIdsFromMatching.has(String(item.pet_id)) : false)}
                          isPending={likingPetId === item.pet_id}
                          formatDuration={formatDuration}
                        />
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )}
    </div>
  )
}

