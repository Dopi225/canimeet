import { useState, useCallback, useEffect } from 'react'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'
import { usePushNotifications } from '@/hooks/usePushNotifications'
import { useGeolocation } from '@/hooks/useGeolocation'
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
 */
export default function QuickWalkButton({ onWalkStarted }) { 
  const { user } = useAuthStore()
  const { activePetId, pets } = useActivePetStore()
  const queryClient = useQueryClient()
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
 
  // Vérifier le statut actuel de balade
  const { data: myWalkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 10000, // 10s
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

  // Mutation pour démarrer une balade
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 FIX CRITIQUE #1 : Démarrer immédiatement sans attendre GPS
      // Le GPS sera récupéré en arrière-plan et mis à jour ensuite
      const updatePromise = walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        // Pas de locationData initialement - sera ajouté en arrière-plan
      })

      // 🔥 PHASE 2.1 : Récupérer GPS en arrière-plan avec indicateur visuel
      // Note: L'indicateur GPS sera géré globalement si nécessaire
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
              // Toast discret pour confirmer la mise à jour GPS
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
          logger.warn('[QuickWalkButton] GPS non disponible:', error)
        })

      return await updatePromise
    },
    onMutate: async ({ petId }) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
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
      const currentUser = user
      const currentPet = pets.find(p => p.id === petId)
      
      if (currentUser && currentPet) {
        queryClient.setQueryData(['walk-status', 'map-data'], (oldData) => {
          const newWalkingNow = oldData?.data?.walking_now || []
          const userAlreadyInList = newWalkingNow.some(item => item.user_id === currentUser.id && item.pet_id === petId)
          
          if (!userAlreadyInList) {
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
              _optimistic: true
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
      }
      
      return { previousStatus, previousMapData }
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
      // 🔥 FIX CRITIQUE : Invalider ET refetch immédiatement TOUTES les queries concernées
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'nearby'] })
      
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'] }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'nearby'] }).catch(() => {})
      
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
      // Animal actif disponible, démarrer avec celui-ci
      setIsProcessing(true)
      await startWalkMutation.mutateAsync({ petId: activePetId })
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

