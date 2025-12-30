import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { walkHistoryApi, walkStatusApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { Link } from 'react-router-dom'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './WalkHistory.scss'

export default function WalkHistory() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  
  useInstantSync()
  usePageSync(['walk-history', 'walk-status'])

  // 🔥 FIX : Écouter les événements walk-status-changed SANS créer de boucle infinie
  useEffect(() => {
    let isHandling = false // Flag pour éviter les boucles infinies
    
    const handleWalkStatusChanged = () => {
      // 🔥 FIX : Éviter les boucles infinies - ne pas refaire si déjà en cours
      if (isHandling) return
      isHandling = true
      
      // 🔥 OPTIMISATION : Invalider et refetch seulement les queries actives (sans dispatcher l'événement)
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false })
      queryClient.invalidateQueries({ queryKey: ['walk-history'] })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false })
      
      // Refetch en arrière-plan sans bloquer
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

  // Query pour l'historique avec gestion d'erreurs robuste
  const {
    data: historyData,
    isLoading: isLoadingHistory,
    error: historyError,
    refetch: refetchHistory,
  } = useQuery({
    queryKey: ['walk-history', { user_id: user?.id, pet_id: activePetId }], 
    queryFn: async () => {
      try {
        const result = await walkHistoryApi.getHistory({ pet_id: activePetId || undefined })
        // Valider la structure de la réponse
        if (!result || typeof result !== 'object') {
          throw new Error('Réponse invalide du serveur')
        }
        return result
      } catch (error) {
        logger.error('[WalkHistory] Erreur récupération historique:', error)
        throw error
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchOnWindowFocus: true,
    gcTime: 2 * 60 * 1000,
    retry: 2,
    retryDelay: 1000,
  })

  // Query pour le statut actuel avec gestion d'erreurs
  const { 
    data: myWalkStatusData,
  } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) {
        return { data: { status: 'offline' } }
      }
      try {
        const result = await walkStatusApi.getMyStatus(activePetId)
        // Valider la structure
        if (!result || !result.data) {
          return { data: { status: 'offline' } }
        }
        return result
      } catch (error) {
        logger.warn('[WalkHistory] Erreur récupération statut:', error)
        // Retourner offline en cas d'erreur plutôt que de faire échouer
        return { data: { status: 'offline' } }
      }
    },
    enabled: !!user,
    staleTime: 0,
    refetchInterval: 30000,
    gcTime: 2 * 60 * 1000,
    retry: 1,
    retryDelay: 1000,
  })

  // Mutation pour démarrer une balade
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId, status = 'walking_now', extraData = {} }) => {
      // Récupérer la position GPS si disponible
      let locationData = {}
      if (status === 'walking_now' && navigator.geolocation) {
        try {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 5000 })
          })
          locationData = {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
          }
        } catch (error) {
          logger.warn('[WalkHistory] Impossible de récupérer la position GPS:', error)
          // Continuer sans GPS
        }
      }
      
      return await walkStatusApi.updateStatus({
        pet_id: petId,
        status,
        ...locationData,
        ...extraData,
      })
    },
    onMutate: async ({ petId, status, extraData = {} }) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      
      const previousStatus = queryClient.getQueryData(['walk-status', 'my', petId])
      
      // Mise à jour optimiste
      queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: status,
              pet_id: petId,
              start_time: status === 'walking_now' ? new Date().toISOString() : null,
              ...extraData
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: status,
            start_time: status === 'walking_now' ? new Date().toISOString() : oldData.data?.start_time,
            ...extraData
          }
        }
      })
      
      return { previousStatus }
    },
    onSuccess: () => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      import('@/utils/walkSync').then(({ syncAllWalkQueries }) => {
        syncAllWalkQueries(queryClient, { wait: false })
      })
      
      toast.success('Balade démarrée ! 🚶', { icon: '🚶' })
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE : Rollback en cas d'erreur
      if (context?.previousStatus && variables?.petId) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousStatus)
      }
      
      logger.error('[WalkHistory] Erreur démarrage balade:', error)
      const errorMsg = error?.response?.data?.error || error?.message || 'Erreur lors du démarrage de la balade'
      toast.error(errorMsg)
    },
  })

  // Mutation pour terminer une balade
  const endWalkMutation = useMutation({
    mutationFn: async (petId) => {
      return await walkStatusApi.endWalk(petId)
    },
    onMutate: async (petId) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      await queryClient.cancelQueries({ queryKey: ['walk-history'] })
      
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
            start_time: null
          }
        }
      })
      
      return { previousStatus }
    },
    onSuccess: () => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      import('@/utils/walkSync').then(({ syncAllWalkQueries }) => {
        syncAllWalkQueries(queryClient, { wait: false })
      })
      
      toast.success('Balade terminée ! 🐾', { icon: '🐾' })
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE : Rollback en cas d'erreur
      if (context?.previousStatus && variables) {
        queryClient.setQueryData(['walk-status', 'my', variables], context.previousStatus)
      }
      
      logger.error('[WalkHistory] Erreur fin de balade:', error)
      const errorMsg = error?.response?.data?.error || error?.message || 'Erreur lors de la fin de balade'
      toast.error(errorMsg)
    },
  })

  // Valider et extraire les données de manière sécurisée
  // Gérer deux structures possibles :
  // 1. { data: [...], meta: { stats: {...} } } (structure standard)
  // 2. { data: { walks: [...], stats: {...} } } (structure actuelle du backend)
  let walks = []
  let stats = {}
  
  if (historyData?.data) {
    if (Array.isArray(historyData.data)) {
      // Structure standard : data est directement un array
      walks = historyData.data
      stats = historyData?.meta?.stats && typeof historyData.meta.stats === 'object' 
        ? historyData.meta.stats 
        : {}
    } else if (historyData.data.walks && Array.isArray(historyData.data.walks)) {
      // Structure alternative : data contient walks et stats
      walks = historyData.data.walks
      stats = historyData.data.stats && typeof historyData.data.stats === 'object'
        ? historyData.data.stats
        : {}
    } else if (historyData.data.data && Array.isArray(historyData.data.data)) {
      // Structure imbriquée
      walks = historyData.data.data
      stats = historyData.data.stats && typeof historyData.data.stats === 'object'
        ? historyData.data.stats
        : historyData?.meta?.stats || {}
    }
  }
  
  const myWalkStatus = myWalkStatusData?.data && typeof myWalkStatusData.data === 'object'
    ? myWalkStatusData.data
    : { status: 'offline' }

  const formatDuration = (startTime, endTime) => {
    try {
      if (!startTime || !endTime) return 'N/A'
      const start = new Date(startTime)
      const end = new Date(endTime)
      
      // Vérifier que les dates sont valides
      if (isNaN(start.getTime()) || isNaN(end.getTime())) {
        return 'N/A'
      }
      
      const diffMinutes = Math.round((end - start) / 60000)
      if (diffMinutes < 0) return 'N/A' // Durée négative = erreur
      if (diffMinutes < 60) return `${diffMinutes} min`
      const hours = Math.floor(diffMinutes / 60)
      const minutes = diffMinutes % 60
      return `${hours}h${minutes > 0 ? minutes : ''}`
    } catch (error) {
      logger.warn('[WalkHistory] Erreur format durée:', error)
      return 'N/A'
    }
  }

  // 🔥 TIMEZONE : Formater une date avec le timezone de l'utilisateur
  const formatDate = (dateString) => {
    try {
      if (!dateString) return 'N/A'
      const date = new Date(dateString)
      
      // Vérifier que la date est valide
      if (isNaN(date.getTime())) {
        return 'N/A'
      }
      
      // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur
      const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
      
      return date.toLocaleDateString('fr-FR', {
        timeZone: userTimezone,
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    } catch (error) {
      logger.warn('[WalkHistory] Erreur format date:', error)
      return 'N/A'
    }
  }
  
  const getRatingEmoji = (rating) => {
    const emojis = {
      good: '👍',
      great: '😊',
      met_someone: '🐾',
    }
    return emojis[rating] || ''
  }

  // 🔥 FEEDBACK INSTANTANÉ : Gestion d'erreur avec retry
  if (historyError && !isLoadingHistory) {
    const errorMessage = historyError?.response?.data?.error || historyError?.message || 'Impossible de charger l\'historique'
    
    return (
      <div className="walk-history-page">
        <div className="container">
          <div className="error-state">
            <div className="error-icon">⚠️</div>
            <h2>Oups, une erreur s'est produite</h2>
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
              className="btn btn-primary" 
              onClick={() => {
                // 🔥 FEEDBACK INSTANTANÉ : Retry avec feedback visuel
                if ('vibrate' in navigator) {
                  navigator.vibrate(30)
                }
                refetchHistory()
              }}
              aria-label="Réessayer de charger l'historique"
            >
              🔄 Réessayer
            </button>
            <Link to="/" className="btn btn-secondary" style={{ marginTop: '1rem', display: 'inline-block' }}>
              Retour à l'accueil
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // 🔥 FEEDBACK INSTANTANÉ : État de chargement avec skeleton
  if (isLoadingHistory) {
    return (
      <div className="walk-history-page">
        <div className="container">
          <div className="loading-state" style={{ textAlign: 'center', padding: '3rem 0' }}>
            <div className="spinner-large" style={{ margin: '0 auto' }}></div>
            <p style={{ marginTop: '1rem', marginBottom: '0.5rem', color: '#1F2937' }}>Chargement de l'historique...</p>
            <small style={{ opacity: 0.7, color: '#6B7280' }}>Cela ne prend que quelques instants</small>
          </div>
        </div>
      </div>
    )
  }

  const getStatusLabel = (status) => {
    const labels = {
      'walking_now': { emoji: '🟢', text: 'En balade maintenant', color: 'success' },
      'planned': { emoji: '🔵', text: 'Balade prévue', color: 'planned' },
      'available_today': { emoji: '🟡', text: 'Disponible aujourd\'hui', color: 'available' },
      'offline': { emoji: '⚪', text: 'Inactif', color: 'offline' },
    }
    return labels[status] || labels['offline']
  }

  const statusInfo = getStatusLabel(myWalkStatus.status)

  return (
    <div className="walk-history-page">
      <div className="container">
        <div className="page-header">
          <h1>Mes balades 🐾</h1>
          <p className="page-subtitle">Historique de vos balades et rencontres</p>
        </div>

        {/* Statut actuel - Toujours visible avec actions */}
        {activePetId ? (
          <div className="current-status-section">
            <div className="current-status-card">
              <div className="status-header">
                <h3>Mon statut actuel</h3>
                <Link to="/" className="status-link">Voir sur l'accueil →</Link>
              </div>
              <div className={`status-badge status-${statusInfo.color}`}>
                <span className="status-indicator">{statusInfo.emoji}</span>
                <span>{statusInfo.text}</span>
              </div>
              {myWalkStatus.status === 'walking_now' && myWalkStatus.start_time && (
                <>
                  <p className="status-detail">
                    {(() => {
                      try {
                        const date = new Date(myWalkStatus.start_time)
                        if (isNaN(date.getTime())) return 'Balade en cours'
                        // 🔥 TIMEZONE : Utiliser le timezone de l'utilisateur
                        const userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone
                        return `Balade commencée à ${date.toLocaleTimeString('fr-FR', { 
                          timeZone: userTimezone,
                          hour: '2-digit', 
                          minute: '2-digit' 
                        })}`
                      } catch {
                        return 'Balade en cours'
                      }
                    })()}
                  </p>
                  <button
                    className="btn btn-secondary"
                    onClick={() => {
                      // Utiliser le pet_id de la balade en cours plutôt que activePetId
                      const petIdToUse = myWalkStatus?.pet_id || activePetId
                      if (!petIdToUse) {
                        toast.error('Impossible de terminer la balade : animal introuvable')
                        return
                      }
                      endWalkMutation.mutate(petIdToUse)
                    }}
                    disabled={endWalkMutation.isPending}
                  >
                    {endWalkMutation.isPending ? 'En cours...' : 'Terminer la balade'}
                  </button>
                </>
              )}
              {myWalkStatus.status === 'planned' && myWalkStatus.planned_walk_time && (
                <>
                  <p className="status-detail">
                    {(() => {
                      try {
                        const date = new Date(myWalkStatus.planned_walk_time)
                        if (isNaN(date.getTime())) return 'Balade prévue'
                        return `Balade prévue pour ${date.toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`
                      } catch {
                        return 'Balade prévue'
                      }
                    })()}
                  </p>
                  <button
                    className="btn btn-primary"
                    onClick={() => startWalkMutation.mutate({ petId: activePetId, status: 'walking_now' })}
                    disabled={startWalkMutation.isPending}
                  >
                    {startWalkMutation.isPending ? 'En cours...' : 'Démarrer maintenant'}
                  </button>
                </>
              )}
              {myWalkStatus.status === 'available_today' && (
                <>
                  <p className="status-detail">
                    Vous êtes disponible pour rejoindre une balade
                  </p>
                  <button
                    className="btn btn-primary"
                    onClick={() => startWalkMutation.mutate({ petId: activePetId, status: 'walking_now' })}
                    disabled={startWalkMutation.isPending}
                  >
                    {startWalkMutation.isPending ? 'En cours...' : 'Je pars en balade maintenant'}
                  </button>
                </>
              )}
              {myWalkStatus.status === 'offline' && (
                <>
                  <p className="status-detail">
                    Aucune balade en cours ou planifiée
                  </p>
                  <button
                    className="btn btn-primary"
                    onClick={() => startWalkMutation.mutate({ petId: activePetId, status: 'walking_now' })}
                    disabled={startWalkMutation.isPending}
                  >
                    {startWalkMutation.isPending ? 'En cours...' : 'Je pars en balade maintenant'}
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
          <div className="current-status-section">
            <div className="current-status-card">
              <div className="status-header">
                <h3>Mon statut actuel</h3>
              </div>
              <div className="status-badge status-offline">
                <span className="status-indicator">⚪</span>
                <span>Aucun animal actif</span>
              </div>
              <p className="status-detail">
                Sélectionnez un animal pour démarrer une balade
              </p>
              <Link to="/pets" className="btn btn-primary">
                Gérer mes animaux
              </Link>
            </div>
          </div>
        )}

        {/* Statistiques - Toujours afficher si des données existent */}
        {(stats.total_walks > 0 || walks.length > 0) && (
          <div className="stats-section">
            <div className="stat-card">
              <div className="stat-value">{stats.total_walks || walks.length}</div>
              <div className="stat-label">Balades</div>
            </div>
            <div className="stat-card">
              <div className="stat-value">{stats.total_meetings || 0}</div>
              <div className="stat-label">Rencontres</div>
            </div>
            {stats.avg_duration_minutes && stats.avg_duration_minutes > 0 && (
              <div className="stat-card">
                <div className="stat-value">{Math.round(stats.avg_duration_minutes)}</div>
                <div className="stat-label">Min en moyenne</div>
              </div>
            )}
          </div>
        )}

        {/* Liste des balades */}
        {walks.length === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucune balade enregistrée</h2>
            <p>Commencez une balade pour voir votre historique ici</p>
            {activePetId && (
              <button
                className="btn btn-primary"
                onClick={() => startWalkMutation.mutate({ petId: activePetId, status: 'walking_now' })}
                disabled={startWalkMutation.isPending}
                style={{ marginTop: '1rem' }}
              >
                {startWalkMutation.isPending ? 'En cours...' : 'Je pars en balade maintenant'}
              </button>
            )}
          </div>
        ) : (
          <div className="walks-list">
            {walks.map((walk) => {
              // Valider que walk a les propriétés nécessaires
              if (!walk || !walk.id) {
                logger.warn('[WalkHistory] Balade invalide:', walk)
                return null
              }
              
              return (
                <div key={walk.id} className="walk-card">
                  <div className="walk-header">
                    <div className="walk-pet-info">
                      {walk.pet_picture ? (
                        <LazyImage
                          src={getImageUrl(walk.pet_picture)}
                          alt={walk.pet_name || 'Animal'}
                          className="pet-avatar"
                        />
                      ) : (
                        <div className="pet-avatar pet-avatar-placeholder">🐾</div>
                      )}
                      <div>
                        <h3>{walk.pet_name || 'Animal sans nom'}</h3>
                        <p className="walk-date">{formatDate(walk.start_time)}</p>
                      </div>
                    </div>
                    {walk.feedback_rating && (
                      <div className="walk-rating">
                        {getRatingEmoji(walk.feedback_rating)}
                      </div>
                    )}
                  </div>
                  
                  <div className="walk-details">
                    <div className="walk-detail-item">
                      <span className="detail-label">Durée</span>
                      <span className="detail-value">{formatDuration(walk.start_time, walk.end_time)}</span>
                    </div>
                    {walk.location_name && (
                      <div className="walk-detail-item">
                        <span className="detail-label">Lieu</span>
                        <span className="detail-value">{walk.location_name}</span>
                      </div>
                    )}
                  </div>

                  {walk.feedback_message && (
                    <div className="walk-feedback">
                      <p>{walk.feedback_message}</p>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

