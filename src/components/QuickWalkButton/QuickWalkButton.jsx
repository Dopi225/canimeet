import { useState, useCallback, useEffect, useMemo } from 'react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { walkStatusApi, petApi, locationApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { useGeolocation } from '@/hooks/useGeolocation'
import { useOptimisticWalkStart } from '@/hooks/useOptimisticWalkStart'
import { syncAllWalkQueries } from '@/utils/walkSync'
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
 
  // 🔥 SYNCHRONISATION INSTANTANÉE : Vérifier le statut actuel de balade
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  const { data: myWalkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 0, // 🔥 SYNCHRONISATION INSTANTANÉE : Toujours considérer comme stale
    refetchInterval: isRealtimeConnected ? false : 10000, // 🔥 SYNCHRONISATION INSTANTANÉE : Désactiver polling si SSE connecté
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  })

  const myWalkStatus = myWalkStatusData?.data || null
  const isWalking = myWalkStatus?.status === 'walking_now'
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

      // 🔥 FIX CRITIQUE #1 : Démarrer immédiatement avec la localisation disponible
      // Le backend géocodera automatiquement si nécessaire (ville/adresse)
      const updatePromise = walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        ...locationDataToSend, // GPS, ville, ou adresse selon disponibilité
      })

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

      return await updatePromise
    },
    onMutate: async ({ petId }) => {
      // 🔥 FIX P2 : Utiliser le hook personnalisé pour éviter duplication
      return await performOptimisticUpdate(petId)
    },
    onSuccess: (data, variables) => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      // Haptic feedback si supporté
      if ('vibrate' in navigator) {
        navigator.vibrate(50) // Vibration légère de 50ms
      }
      
      // 🔥 FIX : Message différent selon si GPS disponible ou non
      const hasGps = variables && (variables.latitude !== undefined || variables.longitude !== undefined)
      if (hasGps) {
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
      return await walkStatusApi.endWalk(petId)
    },
    onSuccess: () => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })
      
      toast.success('Balade terminée ! Merci pour cette sortie 🐾', {
        icon: '🐾',
        duration: 3000,
      })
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
      syncAllWalkQueries(queryClient)
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement pour synchronisation immédiate
      window.dispatchEvent(new CustomEvent('walk-status-changed'))
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Forcer le refetch immédiat de toutes les queries actives
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'all' }).catch(() => {})
      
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

    // Si déjà en balade, terminer la balade
    // Utiliser le pet_id de la balade en cours plutôt que activePetId
    // car activePetId peut être null/undefined mais la balade existe toujours
    if (isWalking && myWalkStatus?.pet_id) {
      setIsProcessing(true)
      await endWalkMutation.mutateAsync({ petId: myWalkStatus.pet_id })
      return
    }
    
    // Fallback : si pas de pet_id dans myWalkStatus mais activePetId existe
    if (isWalking && activePetId) {
      setIsProcessing(true)
      await endWalkMutation.mutateAsync({ petId: activePetId })
      return
    }

    // Si pas d'utilisateur, ne rien faire
    if (!user) return

    // Si pas d'animaux, rediriger vers création
    if (!pets || pets.length === 0) {
      toast.error('Créez d\'abord un profil pour votre animal')
      return
    }

    // Si un seul animal, démarrer directement
    if (pets.length === 1) {
      setIsProcessing(true)
      await startWalkMutation.mutateAsync({ petId: pets[0].id })
      return
    }

    // Si plusieurs animaux
    if (activePetId) {
      // 🔥 FIX CRITIQUE : Vérifier que l'animal actif existe toujours dans la liste
      const activePetExists = pets.some(p => p.id === activePetId)
      if (activePetExists) {
        // Animal actif disponible, démarrer avec celui-ci
        setIsProcessing(true)
        await startWalkMutation.mutateAsync({ petId: activePetId })
      } else {
        // Si l'animal actif n'existe plus, utiliser le premier disponible
        logger.warn('[QuickWalkButton] activePetId ne correspond à aucun animal, utilisation du premier')
        setIsProcessing(true)
        await startWalkMutation.mutateAsync({ petId: pets[0].id })
      }
    } else {
      // Pas d'animal actif, demander sélection
      toast('Sélectionnez un animal pour démarrer la balade', {
        icon: '🐾',
        duration: 3000,
      })
    }
  }, [user, pets, activePetId, startWalkMutation, endWalkMutation, cancelPlannedWalkMutation, isProcessing, isWalking, isPlanned, myWalkStatus])

  // Synchroniser walkCount avec localStorage quand il change
  useEffect(() => {
    if (walkCount > 0) {
      localStorage.setItem('walk_count', walkCount.toString())
    }
  }, [walkCount])

  // Ne pas afficher si pas d'utilisateur ou pas d'animaux
  if (!user || !pets || pets.length === 0) {
    return null
  }

  return (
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
  )
}

