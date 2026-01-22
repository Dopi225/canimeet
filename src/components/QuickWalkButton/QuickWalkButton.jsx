import { useState, useCallback, useEffect, useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { walkStatusApi, petApi, locationApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { useGeolocation } from '@/hooks/useGeolocation'
import { useOptimisticWalkStart } from '@/hooks/useOptimisticWalkStart'
import { syncAllWalkQueries } from '@/utils/walkSync'
import LazyImage from '@/components/LazyImage/LazyImage'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './QuickWalkButton.scss'

/**
 * Bouton flottant "Je Sors" - Quick Action en 1 clic
 * 
 * Objectif : Réduire la friction pour démarrer une balade
 * - 1 clic si animal actif disponible
 * - Sélection rapide si plusieurs animaux
 * - Visible en permanence (flottant)
 * 
 * 🔥 FIX : Charge les pets depuis React Query au lieu du store
 */
export default function QuickWalkButton({ onWalkStarted }) { 
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  
  // 🔥 FIX CRITIQUE : Charger les pets depuis React Query (le store n'a pas de propriété pets)
  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) return { data: [] }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })
  
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])
  
  // 🔥 FIX P2 : Hook personnalisé pour optimistic update (évite duplication)
  const { performOptimisticUpdate } = useOptimisticWalkStart({
    user,
    pets
  })
  const { isInstallable, isInstalled, promptInstall } = useInstallPrompt()
  const { isSubscribed, subscribe, isLoading: isPushLoading } = usePushNotifications()
  const [isProcessing, setIsProcessing] = useState(false)
  
  // 🔥 NOUVEAU : État pour gérer la sélection des chiens pour la balade
  const [petSelectorOpen, setPetSelectorOpen] = useState(false)
  
  // 🔥 FIX AUDIT: État pour feedback GPS pendant démarrage balade
  const [isGpsUpdating, setIsGpsUpdating] = useState(false)
  
  // 🔥 FIX : Utiliser le hook centralisé pour GPS
  const { getCurrentPosition } = useGeolocation({
    timeout: 10000,
    onError: (error) => {
      // Feedback utilisateur si GPS échoue
      logger.warn('[QuickWalkButton] GPS error:', error)
    },
  })
  
  // Initialiser walkCount depuis localStorage (initialisation lazy)
  const [walkCount, setWalkCount] = useState(() => {
    const savedCount = localStorage.getItem('walk_count')
    return savedCount ? parseInt(savedCount, 10) : 0
  })
 
  // 🔥 NOUVEAU : Récupérer TOUTES les balades actives (plusieurs chiens possibles)
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  const { data: allMyWalksData } = useQuery({
    queryKey: ['walk-status', 'my', 'all'],
    queryFn: async () => {
      if (!user) return { data: [] }
      return await walkStatusApi.getAllMyWalks()
    },
    enabled: !!user,
    staleTime: 0,
    refetchInterval: isRealtimeConnected ? false : 10000,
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

  // 🔥 COMPATIBILITÉ : Garder myWalkStatus pour le chien actif (si existe)
  const { data: myWalkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 0,
    refetchInterval: isRealtimeConnected ? false : 10000,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  const myWalkStatus = myWalkStatusData?.data || null
  const isPlanned = myWalkStatus?.status === 'planned'

  // Query pour les personnes en balade à proximité (badge contextuel)
  const { data: nearbyData } = useQuery({
    queryKey: ['walk-status', 'nearby', { radius: 2 }],
    queryFn: async () => {
      return await walkStatusApi.getNearby({ 
        status: 'walking_now', 
        radius: 2, 
        limit: 10 
      })
    },
    enabled: !!user && !isWalking,
    staleTime: 30000, // 30s
  })

  const nearbyCount = nearbyData?.data?.length || 0

  // 🔥 NOUVEAU : Récupérer la localisation de l'utilisateur (pour fallback ville si GPS indisponible)
  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  })

  const userLocation = locationData?.data

  // Mutation pour démarrer une balade
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 NOUVEAU : Préparer les données de localisation avec priorité
      let locationDataToSend = {}
      
      // 🔥 FIX AUDIT: Feedback visuel pendant récupération GPS
      setIsGpsUpdating(true)
      
      // Priorité 1 : Essayer GPS immédiatement (non bloquant)
      try {
        const gpsPosition = await getCurrentPosition()
        if (gpsPosition) {
          locationDataToSend = {
            latitude: gpsPosition.latitude,
            longitude: gpsPosition.longitude,
          }
          setIsGpsUpdating(false)
        } else {
          throw new Error('GPS non disponible')
        }
      } catch {
        setIsGpsUpdating(false)
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible
        if (userLocation?.city) {
          locationDataToSend = {
            city: userLocation.city,
            country: userLocation.country || 'FR',
          }
          logger.info('[QuickWalkButton] GPS indisponible, utilisation de la ville:', userLocation.city)
        } else {
          // Priorité 3 : Utiliser l'adresse si disponible
          if (userLocation?.address) {
            locationDataToSend = {
              address: userLocation.address,
            }
            logger.info('[QuickWalkButton] GPS indisponible, utilisation de l\'adresse')
          }
          // Si rien n'est disponible, le backend utilisera la position depuis locations comme fallback
        }
      }

      // 🔥 FIX CRITIQUE #1 : Démarrer immédiatement avec la localisation disponible
      // Le backend géocodera automatiquement si nécessaire (ville/adresse)
      try {
        const updatePromise = walkStatusApi.updateStatus({
          pet_id: petId,
          status: 'walking_now',
          ...locationDataToSend, // GPS, ville, ou adresse selon disponibilité
        })
        const result = await updatePromise
        
        // 🔥 PHASE 2.1 : Si GPS n'était pas disponible au démarrage, essayer de le récupérer en arrière-plan
        if (!locationDataToSend.latitude && !locationDataToSend.longitude) {
          getCurrentPosition()
            .then((gpsPosition) => {
              if (gpsPosition) {
                // Mettre à jour le statut avec la position GPS (plus précise)
                walkStatusApi.updateStatus({
                  pet_id: petId,
                  status: 'walking_now',
                  latitude: gpsPosition.latitude,
                  longitude: gpsPosition.longitude,
                }).then(() => {
                  toast('📍 Position GPS mise à jour', {
                    icon: '✅',
                    duration: 2000,
                  })
                }).catch((error) => {
                  logger.warn('[QuickWalkButton] Erreur mise à jour GPS:', error)
                })
              }
            })
            .catch((error) => {
              logger.warn('[QuickWalkButton] GPS non disponible en arrière-plan:', error)
            })
        }
        
        return result
      } catch (error) {
        // 🔥 AUDIT 2025 : Gérer les erreurs réseau en mettant en queue offline (utilise le store)
        const { useNetworkStore } = await import('@/store/networkStore')
        const networkStatus = useNetworkStore.getState().status
        
        if (networkStatus === 'offline' || error.isOffline || (error.response === undefined && error.request)) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          await queueOfflineAction({
            type: 'START_WALK',
            petId: petId,
            locationData: locationDataToSend
          })
          // Retourner un succès simulé pour l'optimistic update
          return {
            success: true,
            data: {
              status: 'walking_now',
              pet_id: petId,
              is_queued: true
            }
          }
        }
        throw error
      }

    },
    onMutate: async ({ petId }) => {
      // 🔥 FIX P2 : Utiliser le hook personnalisé pour éviter duplication
      return await performOptimisticUpdate(petId)
    },
    onSuccess: (data, variables) => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      // 🔥 FIX AUDIT: Forcer refetch immédiat de la carte pour voir l'utilisateur apparaître
      // syncAllWalkQueries dispatche déjà l'événement, mais on force aussi un refetch immédiat
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' }).catch(() => {})
      
      // Haptic feedback si supporté
      if ('vibrate' in navigator) {
        navigator.vibrate(50) // Vibration légère de 50ms
      }
      
      // 🔥 FIX : Message différent selon si GPS disponible ou non ou si en queue
      const isQueued = data?.data?.is_queued
      const hasGps = variables && (variables.latitude !== undefined || variables.longitude !== undefined)
      
      if (isQueued) {
        toast.success('Balade enregistrée ! 🚶 Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📱',
          duration: 4000,
        })
      } else if (hasGps) {
        toast.success('Balade démarrée ! 🚶✨ Vous êtes visible sur la carte.', {
          icon: '🚶',
          duration: 3000,
        })
      } else {
        toast.success('Balade démarrée ! 🚶 (sans position GPS)', {
          icon: '🚶',
          duration: 3000,
        })
        // Avertir que sans GPS, l'utilisateur ne sera pas visible sur la carte
        setTimeout(() => {
          toast('💡 Activez la géolocalisation pour apparaître sur la carte', {
            duration: 4000,
            icon: '📍',
          })
        }, 1000)
      }
      
      // Incrémenter le compteur d'utilisation
      const newCount = walkCount + 1
      setWalkCount(newCount)
      localStorage.setItem('walk_count', newCount.toString())
      
      // Proposer l'installation après 2-3 utilisations
      if (newCount >= 2 && newCount <= 3 && isInstallable && !isInstalled) {
        setTimeout(() => {
          toast(
            (t) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                <div>Installez CaniMeet pour démarrer une balade en 1 clic depuis votre écran d'accueil</div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={async () => {
                      const accepted = await promptInstall()
                      if (accepted) {
                        toast.dismiss(t.id)
                        toast.success('Installation en cours...')
                      }
                    }}
                    style={{
                      padding: '8px 16px',
                      background: '#FF6B35',
                      color: 'white',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                    }}
                  >
                    Installer
                  </button>
                  <button
                    onClick={() => toast.dismiss(t.id)}
                    style={{
                      padding: '8px 16px',
                      background: 'transparent',
                      color: 'white',
                      border: '1px solid white',
                      borderRadius: '8px',
                      cursor: 'pointer',
                    }}
                  >
                    Plus tard
                  </button>
                </div>
              </div>
            ),
            {
              duration: 10000,
              icon: '📱',
            }
          )
        }, 2000) // Attendre 2 secondes après le succès
      }
      
      // Proposer les notifications push après 2-3 utilisations
      const pushDismissed = localStorage.getItem('push_notifications_dismissed') === 'true'
      if (newCount >= 2 && newCount <= 3 && !isSubscribed && !pushDismissed && !isPushLoading) {
        setTimeout(() => {
          toast(
            (t) => (
              <div style={{ 
                display: 'flex', 
                flexDirection: 'column', 
                gap: '12px',
                maxWidth: '320px'
              }}>
                <div style={{ 
                  fontWeight: 'bold', 
                  fontSize: '1.1rem',
                  marginBottom: '4px',
                  color: '#FF6B35'
                }}>
                  🔔 Activez les notifications
                </div>
                <div style={{ 
                  fontSize: '0.95rem',
                  lineHeight: '1.4',
                  color: '#333'
                }}>
                  Soyez alerté quand quelqu'un est en balade près de chez vous
                </div>
                <div style={{ 
                  display: 'flex', 
                  gap: '8px', 
                  marginTop: '8px' 
                }}>
                  <button
                    onClick={async () => {
                      const success = await subscribe()
                      if (success) {
                        toast.dismiss(t.id)
                        toast.success('Notifications activées ! 🎉')
                      }
                    }}
                    style={{
                      padding: '10px 20px',
                      background: '#FF6B35',
                      color: 'white',
                      border: 'none',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      fontWeight: 'bold',
                      flex: 1,
                      fontSize: '0.95rem',
                    }}
                  >
                    Activer
                  </button>
                  <button
                    onClick={() => {
                      toast.dismiss(t.id)
                      localStorage.setItem('push_notifications_dismissed', 'true')
                    }}
                    style={{
                      padding: '10px 20px',
                      background: 'transparent',
                      color: '#666',
                      border: '1px solid #ddd',
                      borderRadius: '8px',
                      cursor: 'pointer',
                      flex: 1,
                      fontSize: '0.95rem',
                    }}
                  >
                    Plus tard
                  </button>
                </div>
              </div>
            ),
            {
              duration: 12000,
              icon: '🔔',
              style: {
                padding: '16px',
              }
            }
          )
        }, 2000) // Attendre 2 secondes après le succès
      }
      
      if (onWalkStarted) {
        onWalkStarted()
      }
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE #5 : Rollback visible en cas d'erreur
      if (context?.previousStatus && variables?.petId) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousStatus)
      }
      
      // 🔥 FIX CRITIQUE #5 : Rollback aussi du cache de la carte
      if (context?.previousMapData) {
        queryClient.setQueryData(['walk-status', 'map-data'], context.previousMapData)
      }
      
      logger.error('[QuickWalkButton] Erreur démarrage balade:', error)
      
      // 🔥 OBLIGATOIRE : Gérer l'erreur de localisation requise
      if (error?.message === 'LOCATION_REQUIRED') {
        toast.error('Configurez votre localisation avant de démarrer une balade', {
          icon: '📍',
          duration: 4000,
        })
        navigate('/location', { replace: false })
        return
      }
      
      // 🔥 FIX CRITIQUE #5 : Messages d'erreur plus clairs avec animation
      let errorMessage = 'Erreur lors du démarrage de la balade'
      if (error?.response?.status === 409) {
        errorMessage = 'Une balade est déjà en cours. Terminez-la d\'abord.'
      } else if (error?.response?.data?.error) {
        errorMessage = error.response.data.error
      } else if (error?.message) {
        errorMessage = error.message
      }
      
      // 🔥 FIX CRITIQUE #5 : Toast d'erreur avec icône et durée plus longue
      toast.error(errorMessage, {
        duration: 6000,
        icon: '❌',
        style: {
          animation: 'shake 0.5s ease-in-out',
        },
      })
      
      // 🔥 FIX CRITIQUE #5 : Haptic feedback pour erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
    onSettled: () => {
      setIsProcessing(false)
    },
  })

  // Handler pour terminer la balade
  const endWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      try {
        return await walkStatusApi.endWalk(petId)
      } catch (error) {
        // 🔥 AUDIT 2025 : Gérer les erreurs réseau en mettant en queue offline
        if (!navigator.onLine || error.isOffline || (error.response === undefined && error.request)) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          await queueOfflineAction({
            type: 'STOP_WALK',
            petId: petId
          })
          // Retourner un succès simulé pour l'optimistic update
          return {
            success: true,
            data: {
              status: 'offline',
              pet_id: petId,
              is_queued: true
            }
          }
        }
        throw error
      }
    },
    onSuccess: (data) => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      // 🔥 FIX AUDIT: Forcer refetch immédiat de la carte pour que l'utilisateur disparaisse
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' }).catch(() => {})
      
      const isQueued = data?.data?.is_queued
      if (isQueued) {
        toast.success('Balade terminée (enregistrée) ! 🐾 Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📱',
          duration: 4000,
        })
      } else {
        toast.success('Balade terminée ! Merci pour cette sortie 🐾', {
          icon: '🐾',
          duration: 3000,
        })
      }
    },
    onError: (error) => {
      logger.error('[QuickWalkButton] Erreur fin de balade:', error)
      toast.error('Erreur lors de la fin de balade')
    },
    onSettled: () => {
      setIsProcessing(false)
    },
  })

  // 🔥 NOUVEAU : Mutation pour annuler une balade planifiée
  const cancelPlannedWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      if (!petId) {
        throw new Error('Pet ID requis')
      }

      // Vérifier qu'il y a bien une balade planifiée
      if (!myWalkStatus || myWalkStatus.status !== 'planned') {
        throw new Error('Aucune balade planifiée')
      }

      return await walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'offline',
      })
    },
    onMutate: async ({ petId }) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', petId])
      
      // Mise à jour optimiste : passer à offline
      queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'offline',
              pet_id: petId
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: 'offline',
            planned_walk_time: null
          }
        }
      })
      
      return { previousStatus }
    },
    onSuccess: () => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries SANS délai
      // syncAllWalkQueries invalide déjà les queries et dispatche l'événement avec protection
      syncAllWalkQueries(queryClient)
      
      // 🔥 FIX BOUCLE : Ne pas refetch manuellement ni dispatcher - syncAllWalkQueries le fait déjà
      // Utiliser 'active' uniquement pour éviter les boucles infinies
      
      toast.success('Balade planifiée annulée ✅', {
        icon: '✅',
        duration: 3000,
      })
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE : Rollback en cas d'erreur
      if (context?.previousStatus && variables?.petId) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousStatus)
      }
      
      logger.error('[QuickWalkButton] Erreur annulation balade planifiée:', error)
      
      // 🔥 FIX : Messages d'erreur plus clairs
      let errorMessage = 'Erreur lors de l\'annulation'
      if (error?.response?.data?.error) {
        errorMessage = error.response.data.error
      } else if (error?.message) {
        errorMessage = error.message
      }
      
      toast.error(errorMessage, {
        duration: 5000,
      })
    },
    onSettled: () => {
      setIsProcessing(false)
    },
  })

  const handleClick = useCallback(async () => {
    if (isProcessing) return

    // 🔥 NOUVEAU : Si balade planifiée, proposer d'annuler
    if (isPlanned && myWalkStatus?.pet_id) {
      // Demander confirmation avant d'annuler
      const confirmed = window.confirm(
        `Annuler la balade planifiée pour ${myWalkStatus.planned_walk_time ? new Date(myWalkStatus.planned_walk_time).toLocaleString('fr-FR') : 'cette balade'} ?`
      )
      if (confirmed) {
        setIsProcessing(true)
        await cancelPlannedWalkMutation.mutateAsync({ petId: myWalkStatus.pet_id })
      }
      return
    }
    
    // Fallback : si pas de pet_id dans myWalkStatus mais activePetId existe et balade planifiée
    if (isPlanned && activePetId) {
      const confirmed = window.confirm('Annuler la balade planifiée ?')
      if (confirmed) {
        setIsProcessing(true)
        await cancelPlannedWalkMutation.mutateAsync({ petId: activePetId })
      }
      return
    }

    // Si pas d'utilisateur, ne rien faire
    if (!user) return
    
    // Si pas d'animaux, rediriger vers création
    if (!pets || pets.length === 0) {
      toast.error('Créez d\'abord un profil pour votre animal')
      return
    }
    
    // 🔥 OBLIGATOIRE : Vérifier que la localisation est validée avant de démarrer une balade
    // Conditions : address_validated = true OU coordonnées GPS valides (pas 0,0) OU ville configurée
    const hasValidLocation = (() => {
      if (userLocation?.address_validated === true) return true
      
      // Vérifier coordonnées GPS valides (pas 0,0)
      if (userLocation?.latitude != null && userLocation?.longitude != null) {
        const lat = Number(userLocation.latitude)
        const lon = Number(userLocation.longitude)
        if (!isNaN(lat) && !isNaN(lon) && 
            lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
            !(lat === 0 && lon === 0)) {
          return true
        }
      }
      
      // Vérifier ville configurée
      if (userLocation?.city && userLocation.city.trim() !== '') {
        return true
      }
      
      return false
    })()
    
    if (!hasValidLocation) {
      toast.error('Configurez votre localisation avant de démarrer une balade', {
        icon: '📍',
        duration: 4000,
      })
      // Rediriger vers la page de configuration de localisation
      navigate('/location', { replace: false })
      return
    }
    
    // 🔥 NOUVEAU : Si déjà en balade avec au moins un chien, empêcher de démarrer une nouvelle balade
    // Il faut d'abord terminer la balade en cours avant de pouvoir en démarrer une nouvelle
    if (isWalking && myActiveWalks.length > 0) {
      // Si plusieurs chiens en balade, proposer de tous les arrêter
      if (myActiveWalks.length > 1) {
        const confirmed = window.confirm(
          `Vous êtes déjà en balade avec ${myActiveWalks.length} chien${myActiveWalks.length > 1 ? 's' : ''}. ` +
          `Terminez la balade en cours avant d'en démarrer une nouvelle. ` +
          `Voulez-vous terminer toutes les balades en cours ?`
        )
        if (confirmed) {
          setIsProcessing(true)
          // Terminer toutes les balades en cours
          const endPromises = myActiveWalks.map(walk => 
            endWalkMutation.mutateAsync({ petId: walk.pet_id })
          )
          await Promise.all(endPromises)
          setIsProcessing(false)
        }
      } else {
        // Un seul chien en balade, proposer de l'arrêter
        const confirmed = window.confirm(
          'Vous êtes déjà en balade. Terminez la balade en cours avant d\'en démarrer une nouvelle. Voulez-vous terminer la balade actuelle ?'
        )
        if (confirmed) {
          setIsProcessing(true)
          await endWalkMutation.mutateAsync({ petId: myActiveWalks[0].pet_id })
          setIsProcessing(false)
        }
      }
      return
    }
    
    // 🔥 NOUVEAU : Filtrer les chiens disponibles pour la balade (actifs uniquement)
    const availablePets = pets.filter(pet => {
      if (!pet.is_active) return false
      return true
    })
    
    // Si aucun chien disponible
    if (availablePets.length === 0) {
      toast.error('Aucun chien actif disponible', {
        icon: '⚠️',
        duration: 3000,
      })
      return
    }
    
    // 🔥 NOUVEAU : Si un seul chien disponible, démarrer automatiquement
    if (availablePets.length === 1) {
      setIsProcessing(true)
      await startWalkMutation.mutateAsync({ petId: availablePets[0].id })
      return
    }
    
    // 🔥 NOUVEAU : Si plusieurs chiens disponibles, ouvrir le sélecteur
    if (availablePets.length > 1) {
      setPetSelectorOpen(true)
      return
    }
  }, [user, pets, myActiveWalks, startWalkMutation, isProcessing, isPlanned, isWalking, activePetId, myWalkStatus, cancelPlannedWalkMutation, endWalkMutation, userLocation, navigate])

  // Synchroniser walkCount avec localStorage quand il change
  useEffect(() => {
    if (walkCount > 0) {
      localStorage.setItem('walk_count', walkCount.toString())
    }
  }, [walkCount])
  
  // 🔥 NOUVEAU : Handler pour démarrer une balade avec un ou plusieurs chiens sélectionnés
  const handleStartWalkWithPets = useCallback(async (selectedPetIds) => {
    if (!selectedPetIds || selectedPetIds.length === 0) {
      toast.error('Sélectionnez au moins un chien', { icon: '⚠️' })
      return
    }
    
    setIsProcessing(true)
    setPetSelectorOpen(false)
    
    try {
      // 🔥 NOUVEAU : Préparer les données de localisation une seule fois (partagée pour tous les chiens)
      let locationDataToSend = {}
      
      // Priorité 1 : Essayer GPS immédiatement (non bloquant)
      try {
        const gpsPosition = await getCurrentPosition()
        if (gpsPosition) {
          locationDataToSend = {
            latitude: gpsPosition.latitude,
            longitude: gpsPosition.longitude,
          }
        } else {
          throw new Error('GPS non disponible')
        }
      } catch {
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible
        if (userLocation?.city) {
          locationDataToSend = {
            city: userLocation.city,
            country: userLocation.country || 'FR',
          }
          logger.info('[QuickWalkButton] GPS indisponible, utilisation de la ville:', userLocation.city)
        } else {
          // Priorité 3 : Utiliser l'adresse si disponible
          if (userLocation?.address) {
            locationDataToSend = {
              address: userLocation.address,
            }
            logger.info('[QuickWalkButton] GPS indisponible, utilisation de l\'adresse')
          }
          // Si rien n'est disponible, le backend utilisera la position depuis locations comme fallback
        }
      }
      
      // 🔥 NOUVEAU : Démarrer une balade pour chaque chien sélectionné (en parallèle)
      const promises = selectedPetIds.map(petId => 
        walkStatusApi.updateStatus({
          pet_id: petId,
          status: 'walking_now',
          ...locationDataToSend, // Position partagée pour tous les chiens
        })
      )
      
      await Promise.all(promises)
      
      // Synchroniser toutes les queries
      syncAllWalkQueries(queryClient, { wait: false })
      
      // Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate(50)
      }
      
      // Message de succès
      const petCount = selectedPetIds.length
      toast.success(
        `Balade démarrée avec ${petCount} chien${petCount > 1 ? 's' : ''} ! 🚶✨`,
        {
          icon: '🚶',
          duration: 3000,
        }
      )
      
      // Si GPS n'était pas disponible, essayer de le récupérer en arrière-plan
      if (!locationDataToSend.latitude && !locationDataToSend.longitude) {
        getCurrentPosition()
          .then((gpsPosition) => {
            if (gpsPosition) {
              // Mettre à jour le statut avec la position GPS pour tous les chiens
              const updatePromises = selectedPetIds.map(petId =>
                walkStatusApi.updateStatus({
                  pet_id: petId,
                  status: 'walking_now',
                  latitude: gpsPosition.latitude,
                  longitude: gpsPosition.longitude,
                })
              )
              Promise.all(updatePromises).then(() => {
                toast('📍 Position GPS mise à jour', {
                  icon: '✅',
                  duration: 2000,
                })
              }).catch((error) => {
                logger.warn('[QuickWalkButton] Erreur mise à jour GPS:', error)
              })
            }
          })
          .catch((error) => {
            logger.warn('[QuickWalkButton] GPS non disponible en arrière-plan:', error)
          })
      }
      
    } catch (error) {
      logger.error('[QuickWalkButton] Erreur démarrage balade multiple:', error)
      toast.error('Erreur lors du démarrage de la balade', {
        icon: '❌',
        duration: 3000,
      })
    } finally {
      setIsProcessing(false)
    }
  }, [getCurrentPosition, userLocation, queryClient])
  
  // 🔥 NOUVEAU : Chiens disponibles pour la balade (pour le modal)
  // Note: On ne filtre plus les chiens déjà en balade car on empêche de démarrer une nouvelle balade si une est en cours
  // Tous les chiens actifs sont disponibles (mais on ne peut pas démarrer si une balade est déjà en cours)
  const availablePetsForWalk = useMemo(() => {
    return pets.filter(pet => {
      if (!pet.is_active) return false
      return true
    })
  }, [pets])

  // Ne pas afficher si pas d'utilisateur ou pas d'animaux
  if (!user || !pets || pets.length === 0) {
    return null
  }

  return (
    <>
    <button
      className={`quick-walk-button ${isProcessing ? 'processing' : ''} ${isWalking ? 'walking' : ''} ${isPlanned ? 'planned' : ''}`}
      onClick={handleClick}
      disabled={isProcessing}
      aria-label={
        isPlanned ? 'Annuler la balade planifiée' : 
        isWalking ? 'Terminer la balade' : 
        'Démarrer une balade'
      }
      aria-busy={isProcessing}
      title={
        isPlanned ? 'Annuler la balade planifiée' :
        isWalking ? 'Terminer la balade' : 
        'Je pars en balade maintenant'
      }
    >
      <span className="button-icon">
        {isProcessing ? '⏳' : isPlanned ? '❌' : isWalking ? '✓' : '🚶'}
      </span>
      <span className="button-text">
        {isProcessing ? 'En cours...' : isPlanned ? 'Annuler' : isWalking ? 'Terminer' : 'Je sors'}
      </span>
      {/* Badge contextuel : nombre de personnes en balade à proximité */}
      {!isWalking && !isPlanned && nearbyCount > 0 && (
        <span 
          className="button-badge" 
          title={`${nearbyCount} personne${nearbyCount > 1 ? 's' : ''} en balade près de chez vous`}
        > 
          {nearbyCount}
        </span>
      )}
      
      {/* 🔥 NOUVEAU : Badge pour balade planifiée */}
      {isPlanned && myWalkStatus?.planned_walk_time && (
        <span 
          className="button-badge planned-badge" 
          title={`Balade planifiée le ${new Date(myWalkStatus.planned_walk_time).toLocaleString('fr-FR')}`}
        >
          📅
        </span>
      )}
    </button>
    
      {/* 🔥 FIX AUDIT: Indicateur GPS en arrière-plan */}
      {isGpsUpdating && (
        <div className="gps-update-indicator">
          <span className="gps-icon">📍</span>
          <span className="gps-text">Récupération de votre position...</span>
        </div>
      )}
      
      {/* 🔥 NOUVEAU : Modal de sélection des chiens pour la balade */}
      {petSelectorOpen && availablePetsForWalk.length > 0 && (
        <div className="pet-walk-selector-modal-overlay" onClick={() => setPetSelectorOpen(false)}>
          <div className="pet-walk-selector-modal" onClick={(e) => e.stopPropagation()}>
            <div className="pet-walk-selector-header">
              <h3>Avec quel(s) chien(s) partir en balade ?</h3>
              <button
                className="pet-walk-selector-close"
                onClick={() => setPetSelectorOpen(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="pet-walk-selector-content">
              <p className="pet-walk-selector-subtitle">
                Sélectionnez un ou plusieurs chiens
              </p>
              <PetWalkSelector
                pets={availablePetsForWalk}
                onConfirm={handleStartWalkWithPets}
                onCancel={() => setPetSelectorOpen(false)}
              />
            </div>
          </div>
        </div>
      )}
    </>
  )
}

// 🔥 NOUVEAU : Composant de sélection des chiens (avec checkboxes)
function PetWalkSelector({ pets, onConfirm, onCancel }) {
  const [selectedPetIds, setSelectedPetIds] = useState([])
  
  const togglePet = useCallback((petId) => {
    setSelectedPetIds(prev => {
      if (prev.includes(petId)) {
        return prev.filter(id => id !== petId)
      } else {
        return [...prev, petId]
      }
    })
  }, [])
  
  const handleConfirm = useCallback(() => {
    if (selectedPetIds.length === 0) {
      toast.error('Sélectionnez au moins un chien', { icon: '⚠️' })
      return
    }
    onConfirm(selectedPetIds)
  }, [selectedPetIds, onConfirm])
  
  return (
    <div className="pet-walk-selector">
      <div className="pet-walk-selector-list">
        {pets.map((pet) => (
          <label
            key={pet.id}
            className={`pet-walk-selector-item ${selectedPetIds.includes(pet.id) ? 'selected' : ''}`}
          >
            <input
              type="checkbox"
              checked={selectedPetIds.includes(pet.id)}
              onChange={() => togglePet(pet.id)}
              className="pet-walk-selector-checkbox"
            />
            <div className="pet-walk-selector-avatar">
              {pet.profile_picture_url ? (
                <LazyImage
                  src={getImageUrl(safeImage(pet.profile_picture_url))}
                  alt={pet.name || 'Animal'}
                  className="pet-walk-selector-image"
                  placeholder="🐾"
                />
              ) : (
                <div className="pet-walk-selector-placeholder">🐾</div>
              )}
            </div>
            <div className="pet-walk-selector-info">
              <div className="pet-walk-selector-name">{pet.name || 'Animal'}</div>
            </div>
          </label>
        ))}
      </div>
      <div className="pet-walk-selector-actions">
        <button
          className="pet-walk-selector-cancel"
          onClick={onCancel}
        >
          Annuler
        </button>
        <button
          className="pet-walk-selector-confirm"
          onClick={handleConfirm}
          disabled={selectedPetIds.length === 0}
        >
          Démarrer ({selectedPetIds.length})
        </button>
      </div>
    </div>
  )
}

