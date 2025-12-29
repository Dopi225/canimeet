import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useGeolocation } from '@/hooks/useGeolocation'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import { isRetryableError, getErrorMessage } from '@/lib/errorUtils'
import { retryWithBackoff } from '@/lib/utils'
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

  // Query pour le statut de balade actuel
  const { data: walkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 0,
    refetchInterval: 10000, // Refetch toutes les 10 secondes
    refetchOnWindowFocus: true,
  })

  const currentWalkStatus = walkStatusData?.data || null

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

      const petId = activePetId || pets[0].id

      // 🔥 FIX CRITIQUE #1 : Démarrer immédiatement sans attendre GPS
      // Le GPS sera récupéré en arrière-plan et mis à jour ensuite
      const updatePromise = walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        // Pas de locationData initialement - sera ajouté en arrière-plan
      })

      // 🔥 PHASE 2.1 : Récupérer GPS en arrière-plan avec indicateur visuel
      setIsGpsUpdating(true)
      getCurrentPosition()
        .then((gpsPosition) => {
          if (gpsPosition) {
            // Mettre à jour le statut avec la position GPS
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
              logger.warn('[WalkQuickActions] Erreur mise à jour GPS:', error)
            })
          } else {
            setIsGpsUpdating(false)
          }
        })
        .catch((error) => {
          setIsGpsUpdating(false)
          logger.warn('[WalkQuickActions] GPS non disponible:', error)
        })

      return await updatePromise
    },
    onMutate: async () => { 
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      const petId = activePetId || (pets && pets.length > 0 ? pets[0].id : null)
      if (!petId) return
      
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'map-data'] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', petId])
      const previousMapData = queryClient.getQueryData(['walk-status', 'map-data'])
      
      // 🔥 FIX CRITIQUE #2 : Mise à jour optimiste du statut
      queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'walking_now',
              pet_id: petId,
              start_time: new Date().toISOString()
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: 'walking_now',
            start_time: new Date().toISOString()
          }
        }
      })
      
      // 🔥 FIX CRITIQUE #2 : Ajouter l'utilisateur actuel dans le cache de la carte
      // Pour qu'il apparaisse immédiatement sur la carte
      queryClient.setQueryData(['walk-status', 'map-data'], (oldData) => {
        const currentUser = user
        const currentPet = pets.find(p => p.id === petId)
        
        if (!currentUser || !currentPet) return oldData
        
        const newWalkingNow = oldData?.data?.walking_now || []
        const userAlreadyInList = newWalkingNow.some(item => item.user_id === currentUser.id && item.pet_id === petId)
        
        if (!userAlreadyInList) {
          // Ajouter l'utilisateur actuel avec position approximative (sera mise à jour avec GPS)
          newWalkingNow.unshift({
            id: `${currentUser.id}_${petId}`,
            user_id: currentUser.id,
            pet_id: petId,
            lat: null, // Sera mis à jour quand GPS disponible
            lon: null,
            pet_name: currentPet.name,
            owner_name: `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim(),
            start_time: new Date().toISOString(),
            privacy_level: 'exact',
            _optimistic: true // Marqueur pour indiquer que c'est optimiste
          })
        }
        
        return {
          ...oldData,
          data: {
            ...oldData?.data,
            walking_now: newWalkingNow
          }
        }
      })
      
      return { previousStatus, previousMapData, petId }
    },
    onSuccess: (data, variables) => {
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'nearby'] })
      
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'nearby'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
      
      // 🔥 FIX : Message différent selon si GPS disponible
      const hasGps = variables && (variables.latitude !== undefined || variables.longitude !== undefined)
      if (hasGps) {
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
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'] })
      
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'] }).catch(() => {})
      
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
      return await walkStatusApi.endWalk(activePetId)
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
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'nearby'] })
      
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'nearby'] }).catch(() => {})
      
      // 🎉 Ouvrir le modal de feedback après la fin de la balade
      const petName = pets.find(p => p.id === activePetId)?.name || 'votre animal'
      setLastEndedWalk({
        walkHistoryId: data?.data?.walk_history_id || null,
        petName: petName
      })
      setFeedbackModalOpen(true)
      
      toast.success('Balade terminée ! 🏠')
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
