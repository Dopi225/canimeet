import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { walkStatusApi, locationApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useGeolocation } from '@/hooks/useGeolocation'
import { useOptimisticWalkStart } from '@/hooks/useOptimisticWalkStart'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import { isRetryableError, getErrorMessage } from '@/lib/errorUtils'
import { retryWithBackoff } from '@/lib/utils'
import { syncAllWalkQueries } from '@/utils/walkSync'
import WalkFeedbackModal from '@/components/WalkFeedbackModal/WalkFeedbackModal'
import ConfirmationModal from '@/components/ConfirmationModal/ConfirmationModal'
import './WalkQuickActions.scss'

/**
 * Centre de commande balade - Actions rapides depuis Home
 * Réutilise STRICTEMENT la logique de StartWalk.jsx
 */
export default function WalkQuickActions({ onWalkStarted, pets: petsProp }) {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const [planModalOpen, setPlanModalOpen] = useState(false)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false)
  const [lastEndedWalk, setLastEndedWalk] = useState(null)
  const [cancelConfirmModalOpen, setCancelConfirmModalOpen] = useState(false)
  const [isGpsUpdating, setIsGpsUpdating] = useState(false)
  
  // 🔥 FIX : Utiliser le hook centralisé pour GPS
  const { getCurrentPosition } = useGeolocation({
    timeout: 10000,
  })

  // Utiliser les pets passés en props (depuis Home) ou fallback sur tableau vide
  const pets = petsProp || []
  
  // 🔥 FIX P2 : Hook personnalisé pour optimistic update (évite duplication)
  const { performOptimisticUpdate } = useOptimisticWalkStart({
    user,
    pets
  })

  // 🔥 SYNCHRONISATION INSTANTANÉE : Query pour le statut de balade actuel
  const isRealtimeConnected = typeof window !== 'undefined' && window.__realtimeConnected === true
  const { data: walkStatusData } = useQuery({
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

  const currentWalkStatus = walkStatusData?.data || null

  // 🔥 NOUVEAU : Récupérer la localisation de l'utilisateur (pour fallback ville si GPS indisponible)
  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  })

  const userLocation = locationData?.data

  // Mutation pour démarrer une balade - RÉUTILISE StartWalk.jsx
  const startWalkMutation = useMutation({
    mutationFn: async () => {
      // Vérifications identiques à StartWalk
      if (!user) {
        throw new Error('Utilisateur non connecté')
      }

      if (!pets || pets.length === 0) {
        throw new Error('Aucun animal')
      }

      if (!activePetId && pets.length > 1) {
        throw new Error('Sélectionnez un animal')
      }
      
      // 🔥 OBLIGATOIRE : Vérifier que la localisation est validée AVANT de démarrer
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
        throw new Error('LOCATION_REQUIRED')
      }

      // 🔥 FIX CRITIQUE : Vérifier que l'animal actif existe toujours dans la liste
      let petId = activePetId || pets[0].id
      if (activePetId) {
        const activePetExists = pets.some(p => p.id === activePetId)
        if (!activePetExists) {
          // Si l'animal actif n'existe plus, utiliser le premier disponible
          logger.warn('[WalkQuickActions] activePetId ne correspond à aucun animal, utilisation du premier')
          petId = pets[0].id
        }
      }

      // 🔥 NOUVEAU : Préparer les données de localisation avec priorité
      let locationDataToSend = {}
      
      // Priorité 1 : Essayer GPS immédiatement (non bloquant)
      setIsGpsUpdating(true)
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
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible
        if (userLocation?.city) {
          locationDataToSend = {
            city: userLocation.city,
            country: userLocation.country || 'FR',
          }
          logger.info('[WalkQuickActions] GPS indisponible, utilisation de la ville:', userLocation.city)
        } else {
          // Priorité 3 : Utiliser l'adresse si disponible
          if (userLocation?.address) {
            locationDataToSend = {
              address: userLocation.address,
            }
            logger.info('[WalkQuickActions] GPS indisponible, utilisation de l\'adresse')
          }
          // Si rien n'est disponible, le backend utilisera la position depuis locations comme fallback
        }
        setIsGpsUpdating(false)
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
                  logger.warn('[WalkQuickActions] Erreur mise à jour GPS:', error)
                })
              }
            })
            .catch((error) => {
              logger.warn('[WalkQuickActions] GPS non disponible en arrière-plan:', error)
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
    onMutate: async () => { 
      // 🔥 FIX P2 : Utiliser le hook personnalisé pour éviter duplication
      const petId = activePetId || (pets && pets.length > 0 ? pets[0].id : null)
      if (!petId) return
      
      const result = await performOptimisticUpdate(petId)
      return { ...result, petId }
    },
    onSuccess: (data, variables) => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      // syncAllWalkQueries invalide déjà les queries et dispatche l'événement avec protection
      syncAllWalkQueries(queryClient, { wait: false })
      
      // 🔥 FIX BOUCLE : Ne pas refetch manuellement ni dispatcher - syncAllWalkQueries le fait déjà
      // Utiliser 'active' uniquement pour éviter les boucles infinies
      
      // 🔥 FIX : Message différent selon si GPS disponible ou si en queue
      const isQueued = data?.data?.is_queued
      const hasGps = variables && (variables.latitude !== undefined || variables.longitude !== undefined)
      
      if (isQueued) {
        toast.success('Balade enregistrée ! 🚶 Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📱',
          duration: 4000,
        })
      } else if (hasGps) {
        toast.success('Balade démarrée ! 🚶 Vous êtes visible sur la carte.', {
          duration: 3000,
        })
      } else {
        toast.success('Balade démarrée ! 🚶 (sans position GPS)', {
          duration: 3000,
        })
        setTimeout(() => {
          toast('💡 Activez la géolocalisation pour apparaître sur la carte', {
            duration: 4000,
            icon: '📍',
          })
        }, 1000)
      }
      
      if (onWalkStarted) onWalkStarted()
    },
    onError: (error, variables, context) => {
      // 🔥 PHASE 3.2 : Rollback visible en cas d'erreur
      if (context?.previousStatus && context?.petId) {
        queryClient.setQueryData(['walk-status', 'my', context.petId], context.previousStatus)
      }
      
      // 🔥 PHASE 3.2 : Rollback aussi du cache de la carte
      if (context?.previousMapData) {
        queryClient.setQueryData(['walk-status', 'map-data'], context.previousMapData)
      }
      
      logger.error('[WalkQuickActions] Erreur démarrage balade:', error)
      
      // 🔥 OBLIGATOIRE : Gérer l'erreur de localisation requise
      if (error?.message === 'LOCATION_REQUIRED') {
        toast.error('Configurez votre localisation avant de démarrer une balade', {
          icon: '📍',
          duration: 4000,
        })
        navigate('/location', { replace: false })
        return
      }
      
      // 🔥 PHASE 3.2 : Messages d'erreur améliorés avec retry automatique
      const errorMessage = getErrorMessage(error, 'Erreur lors du démarrage de la balade')
      const canRetry = isRetryableError(error) && error?.response?.status !== 409 // Pas de retry pour conflit
      
      if (canRetry) {
        // 🔥 PHASE 3.1 : Retry automatique avec backoff exponentiel
        toast.error(errorMessage, {
          duration: 8000,
          icon: '❌',
          action: {
            label: 'Réessayer',
            onClick: () => {
              // Retry avec backoff
              retryWithBackoff(
                () => startWalkMutation.mutateAsync(),
                3, // 3 tentatives max
                1000 // Délai initial 1s
              ).catch((retryError) => {
                toast.error(getErrorMessage(retryError, 'Échec après plusieurs tentatives'), {
                  duration: 6000,
                })
              })
            }
          }
        })
      } else {
        // Erreur non-récupérable (409, validation, etc.)
        toast.error(errorMessage, {
          duration: 6000,
          icon: '❌',
        })
      }
      
      // 🔥 PHASE 3.2 : Haptic feedback pour erreur (vibration courte)
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100]) // Vibration d'erreur
      }
    },
  })

  // Mutation pour planifier une balade
  const planWalkMutation = useMutation({
    mutationFn: async (plannedTime) => {
      if (!activePetId) {
        throw new Error('Sélectionnez un animal')
      }

      return await walkStatusApi.updateStatus({
        pet_id: activePetId,
        status: 'planned',
        planned_walk_time: plannedTime,
      })
    },
    onMutate: async (plannedTime) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', activePetId] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', activePetId])
      
      // Mise à jour optimiste
      queryClient.setQueryData(['walk-status', 'my', activePetId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'planned',
              pet_id: activePetId,
              planned_walk_time: plannedTime
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: 'planned',
            planned_walk_time: plannedTime
          }
        }
      })
      
      return { previousStatus }
    },
    onSuccess: () => {
      // 🔥 SYNCHRONISATION GLOBALE : Invalider et synchroniser toutes les queries de balades
      syncAllWalkQueries(queryClient)
      
      toast.success('Balade planifiée ! 📅')
      setPlanModalOpen(false)
    },
    onError: (error, variables, context) => {
      // 🔥 PHASE 3.2 : Rollback en cas d'erreur
      if (context?.previousStatus) {
        queryClient.setQueryData(['walk-status', 'my', activePetId], context.previousStatus)
      }
      
      logger.error('[WalkQuickActions] Erreur planification:', error)
      
      // 🔥 PHASE 3.2 : Messages d'erreur améliorés avec retry
      const errorMessage = getErrorMessage(error, 'Erreur lors de la planification')
      const canRetry = isRetryableError(error)
      
      if (canRetry) {
        toast.error(errorMessage, {
          duration: 8000,
          action: {
            label: 'Réessayer',
            onClick: () => {
              retryWithBackoff(
                () => planWalkMutation.mutateAsync(variables),
                2, // 2 tentatives max pour planification
                1000
              ).catch((retryError) => {
                toast.error(getErrorMessage(retryError, 'Échec après plusieurs tentatives'))
              })
            }
          }
        })
      } else {
        toast.error(errorMessage, { duration: 5000 })
      }
    },
  })

  // Mutation pour annuler une balade planifiée
  const cancelPlannedWalkMutation = useMutation({
    mutationFn: async () => {
      if (!activePetId) {
        throw new Error('Sélectionnez un animal')
      }

      // Vérifier qu'il y a bien une balade planifiée
      if (!currentWalkStatus || currentWalkStatus.status !== 'planned') {
        throw new Error('Aucune balade planifiée')
      }

      return await walkStatusApi.updateStatus({
        pet_id: activePetId,
        status: 'offline',
      })
    },
    onMutate: async () => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', activePetId] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', activePetId])
      
      // Mise à jour optimiste : passer à offline
      queryClient.setQueryData(['walk-status', 'my', activePetId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'offline',
              pet_id: activePetId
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
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'] })
      
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'] }).catch(() => {})
      
      toast.success('Balade planifiée annulée ✅', {
        icon: '✅',
        duration: 3000,
      })
    },
    onError: (error, variables, context) => {
      // 🔥 PHASE 3.2 : Rollback en cas d'erreur
      if (context?.previousStatus) {
        queryClient.setQueryData(['walk-status', 'my', activePetId], context.previousStatus)
      }
      
      logger.error('[WalkQuickActions] Erreur annulation:', error)
      
      // 🔥 PHASE 3.2 : Messages d'erreur améliorés avec retry
      const errorMessage = getErrorMessage(error, 'Erreur lors de l\'annulation')
      const canRetry = isRetryableError(error)
      
      if (canRetry) {
        toast.error(errorMessage, {
          duration: 8000,
          action: {
            label: 'Réessayer',
            onClick: () => {
              retryWithBackoff(
                () => cancelPlannedWalkMutation.mutateAsync(),
                2,
                1000
              ).catch((retryError) => {
                toast.error(getErrorMessage(retryError, 'Échec après plusieurs tentatives'))
              })
            }
          }
        })
      } else {
        toast.error(errorMessage, { duration: 5000 })
      }
    },
  })

  // Mutation pour terminer une balade
  const endWalkMutation = useMutation({
    mutationFn: async () => {
      if (!activePetId) {
        throw new Error('Sélectionnez un animal')
      }

      // Vérifier qu'il y a bien une balade en cours
      if (!currentWalkStatus || currentWalkStatus.status !== 'walking_now') {
        throw new Error('Aucune balade en cours')
      }

      // 🔥 FIX: endWalk attend petId directement, pas un objet
      try {
        return await walkStatusApi.endWalk(activePetId)
      } catch (error) {
        // 🔥 AUDIT 2025 : Gérer les erreurs réseau en mettant en queue offline (utilise le store)
        const { useNetworkStore } = await import('@/store/networkStore')
        const networkStatus = useNetworkStore.getState().status
        
        if (networkStatus === 'offline' || error.isOffline || (error.response === undefined && error.request)) {
          const { queueOfflineAction } = await import('@/lib/offlineQueue')
          await queueOfflineAction({
            type: 'STOP_WALK',
            petId: activePetId
          })
          // Retourner un succès simulé pour l'optimistic update
          return {
            success: true,
            data: {
              status: 'offline',
              pet_id: activePetId,
              is_queued: true
            }
          }
        }
        throw error
      }
    },
    onMutate: async () => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', activePetId] })
      await queryClient.cancelQueries({ queryKey: ['walk-history'] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', activePetId])
      
      // Mise à jour optimiste : passer à offline
      queryClient.setQueryData(['walk-status', 'my', activePetId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'offline',
              pet_id: activePetId
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: 'offline',
            start_time: null
          }
        }
      })
      
      return { previousStatus }
    },
    onSuccess: (data) => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      // syncAllWalkQueries invalide déjà les queries et dispatche l'événement avec protection
      syncAllWalkQueries(queryClient, { wait: false })
      
      // 🔥 FIX BOUCLE : Ne pas refetch manuellement ni dispatcher - syncAllWalkQueries le fait déjà
      // Utiliser 'active' uniquement pour éviter les boucles infinies
      
      // 🎉 Ouvrir le modal de feedback après la fin de la balade
      const petName = pets.find(p => p.id === activePetId)?.name || 'votre animal'
      setLastEndedWalk({
        walkHistoryId: data?.data?.walk_history_id || null,
        petName: petName
      })
      setFeedbackModalOpen(true)
      
      const isQueued = data?.data?.is_queued
      if (isQueued) {
        toast.success('Balade terminée (enregistrée) ! 🏠 Elle sera synchronisée dès que la connexion reviendra.', {
          icon: '📱',
          duration: 4000,
        })
      } else {
        toast.success('Balade terminée ! 🏠')
      }
    },
    onError: (error, _variables, context) => {
      // 🔥 PHASE 3.2 : Rollback en cas d'erreur
      if (context?.previousStatus) {
        queryClient.setQueryData(['walk-status', 'my', activePetId], context.previousStatus)
      }
      
      logger.error('[WalkQuickActions] Erreur fin de balade:', error)
      
      // 🔥 PHASE 3.2 : Messages d'erreur améliorés avec retry
      const errorMessage = getErrorMessage(error, 'Erreur lors de la fin de balade')
      const canRetry = isRetryableError(error)
      
      if (canRetry) {
        toast.error(errorMessage, {
          duration: 8000,
          action: {
            label: 'Réessayer',
            onClick: () => {
              retryWithBackoff(
                () => endWalkMutation.mutateAsync(),
                2,
                1000
              ).catch((retryError) => {
                toast.error(getErrorMessage(retryError, 'Échec après plusieurs tentatives'))
              })
            }
          }
        })
      } else {
        toast.error(errorMessage, { duration: 5000 })
      }
    },
  })

  const handleStartNow = () => {
    // 🔥 OBLIGATOIRE : Vérifier que la localisation est validée avant de démarrer une balade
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
      navigate('/location', { replace: false })
      return
    }
    
    startWalkMutation.mutate()
  }

  const handlePlanWalk = (timeString) => {
    planWalkMutation.mutate(timeString)
  }

  const handleEndWalk = () => {
    endWalkMutation.mutate()
  }

  const handleCancelPlannedWalk = () => {
    // 🔥 PHASE 2.2 : Utiliser modal de confirmation élégant
    setCancelConfirmModalOpen(true)
  }

  const handleConfirmCancel = () => {
    cancelPlannedWalkMutation.mutate()
    setCancelConfirmModalOpen(false)
  }

  // Ne pas afficher si pas d'utilisateur ou pas d'animaux
  if (!user || !pets || pets.length === 0) {
    return null
  }

  return (
    <div className="walk-quick-actions">
      {/* Affichage du statut actuel */}
      {currentWalkStatus && currentWalkStatus.status !== 'offline' && (
        <div className="walk-status-display" role="status" aria-live="polite" aria-atomic="true">
          <div className="status-header">
            <div className="status-icon" aria-hidden="true">
              {currentWalkStatus.status === 'walking_now' && '🚶'}
              {currentWalkStatus.status === 'planned' && '📅'}
              {currentWalkStatus.status === 'available_today' && '✅'}
            </div>
            <div className="status-info">
              <h3>
                {currentWalkStatus.status === 'walking_now' && 'En balade'}
                {currentWalkStatus.status === 'planned' && 'Balade planifiée'}
                {currentWalkStatus.status === 'available_today' && 'Disponible aujourd\'hui'}
              </h3>
              {currentWalkStatus.start_time && (
                <p>Démarrée à {new Date(currentWalkStatus.start_time).toLocaleTimeString('fr-FR', { 
                  hour: '2-digit', 
                  minute: '2-digit',
                  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
                })}</p>
              )}
              {currentWalkStatus.planned_walk_time && (
                <p>Prévue à {new Date(currentWalkStatus.planned_walk_time).toLocaleString('fr-FR', { 
                  hour: '2-digit', 
                  minute: '2-digit',
                  timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone
                })}</p>
              )}
            </div>
          </div>

          {/* Bouton pour terminer la balade si en cours */}
          {currentWalkStatus.status === 'walking_now' && (
            <button
              className="btn-end-walk"
              onClick={handleEndWalk}
              disabled={endWalkMutation.isPending}
              aria-label="Terminer la balade en cours"
              aria-busy={endWalkMutation.isPending}
            >
              {endWalkMutation.isPending ? '⏳ Terminaison...' : '🏠 Terminer la balade'}
            </button>
          )}

          {/* Bouton pour annuler une balade planifiée */}
          {currentWalkStatus.status === 'planned' && (
            <button
              className="btn-cancel-walk"
              onClick={handleCancelPlannedWalk}
              disabled={cancelPlannedWalkMutation.isPending}
              aria-label="Annuler la balade planifiée"
              aria-busy={cancelPlannedWalkMutation.isPending}
            >
              {cancelPlannedWalkMutation.isPending ? '⏳ Annulation...' : '❌ Annuler la balade'}
            </button>
          )}
        </div>
      )}

      <div className="walk-actions-buttons" role="group" aria-label="Actions de balade">
        <button
          className="btn-walk-now"
          onClick={handleStartNow}
          disabled={startWalkMutation.isPending || currentWalkStatus?.status === 'walking_now'}
          title={currentWalkStatus?.status === 'walking_now' ? 'Une balade est déjà en cours' : 'Je pars en balade maintenant'}
          aria-label={currentWalkStatus?.status === 'walking_now' ? 'Une balade est déjà en cours' : 'Démarrer une balade maintenant'}
          aria-busy={startWalkMutation.isPending}
          aria-disabled={startWalkMutation.isPending || currentWalkStatus?.status === 'walking_now'}
        >
          {startWalkMutation.isPending ? '⏳ Démarrage...' : '🚶 Je sors maintenant'}
        </button>

        <button
          className="btn-walk-later"
          onClick={() => setPlanModalOpen(true)}
          disabled={(!activePetId && pets.length > 1) || currentWalkStatus?.status === 'walking_now'}
          aria-label="Planifier une balade pour plus tard"
          aria-disabled={(!activePetId && pets.length > 1) || currentWalkStatus?.status === 'walking_now'}
        >
          📅 Je sors plus tard
        </button>
      </div>

      {/* Modal de planification simple */}
      {planModalOpen && (
        <WalkPlanModal
          onClose={() => setPlanModalOpen(false)}
          onPlan={handlePlanWalk}
          isPlanning={planWalkMutation.isPending}
        />
      )}

      {/* 🎉 Modal de feedback post-balade */}
      <WalkFeedbackModal
        isOpen={feedbackModalOpen}
        onClose={() => {
          setFeedbackModalOpen(false)
          setLastEndedWalk(null)
        }}
        walkHistoryId={lastEndedWalk?.walkHistoryId}
        petName={lastEndedWalk?.petName}
      />

      {/* 🔥 PHASE 2.2 : Modal de confirmation pour annulation */}
      <ConfirmationModal
        isOpen={cancelConfirmModalOpen}
        onClose={() => setCancelConfirmModalOpen(false)}
        onConfirm={handleConfirmCancel}
        title="Annuler la balade planifiée" 
        message={
          currentWalkStatus?.planned_walk_time
            ? `Êtes-vous sûr de vouloir annuler la balade planifiée pour le ${new Date(currentWalkStatus.planned_walk_time).toLocaleString('fr-FR', {
                day: 'numeric',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })} ?`
            : 'Êtes-vous sûr de vouloir annuler cette balade planifiée ?'
        }
        confirmText="Oui, annuler"
        cancelText="Non, garder"
        confirmVariant="danger"
        isLoading={cancelPlannedWalkMutation.isPending}
      />

      {/* 🔥 PHASE 2.1 : Indicateur GPS en arrière-plan */}
      {isGpsUpdating && (
        <div className="gps-update-indicator">
          <span className="gps-icon">📍</span>
          <span className="gps-text">Mise à jour de la position GPS...</span>
        </div>
      )}
    </div>
  )
}

/**
 * Modal simple de planification de balade
 */
function WalkPlanModal({ onClose, onPlan, isPlanning }) {
  const [customTime, setCustomTime] = useState('')

  const handleQuickPlan = (minutes) => {
    const time = new Date()
    time.setMinutes(time.getMinutes() + minutes)
    const timeString = time.toISOString().slice(0, 16) // Format datetime-local
    onPlan(timeString)
  }

  const handleCustomPlan = () => {
    if (customTime) {
      onPlan(customTime)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content walk-plan-modal" onClick={(e) => e.stopPropagation()}>
        <h3>Quand partez-vous en balade ? 🐾</h3>

        <div className="plan-options">
          <button
            className="plan-option"
            onClick={() => handleQuickPlan(30)}
            disabled={isPlanning}
          >
            <div className="option-icon">⏰</div>
            <div className="option-label">Dans 30 min</div>
          </button>

          <button
            className="plan-option"
            onClick={() => handleQuickPlan(60)}
            disabled={isPlanning}
          >
            <div className="option-icon">🕐</div>
            <div className="option-label">Dans 1 heure</div>
          </button>

          <button
            className="plan-option"
            onClick={() => handleQuickPlan(120)}
            disabled={isPlanning}
          >
            <div className="option-icon">🕑</div>
            <div className="option-label">Dans 2 heures</div>
          </button>
        </div>

        <div className="custom-time-section">
          <label htmlFor="custom-walk-time">Ou choisissez une heure précise :</label>
          <input
            id="custom-walk-time"
            type="datetime-local"
            value={customTime}
            onChange={(e) => setCustomTime(e.target.value)}
            min={new Date().toISOString().slice(0, 16)}
          />
          <button
            className="btn-custom-plan"
            onClick={handleCustomPlan}
            disabled={!customTime || isPlanning}
          >
            {isPlanning ? 'Planification...' : 'Planifier'}
          </button>
        </div>

        <div className="modal-actions">
          <button
            className="btn-secondary"
            onClick={onClose}
            disabled={isPlanning}
          >
            Annuler
          </button>
        </div>
      </div>
    </div>
  )
}
