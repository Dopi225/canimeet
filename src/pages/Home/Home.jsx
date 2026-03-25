import { useEffect, useMemo, useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi, walkStatusApi, walkHistoryApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useSetActiveDog } from '@/hooks/useSetActiveDog'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import { syncAllWalkQueries } from '@/utils/walkSync'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import { useRealtimeConnectionStatus } from '@/hooks/useRealtimeConnectionStatus'
import { safeAddEventListener } from '@/utils/eventLoopProtection'
import logger from '@/lib/logger'
import toast from 'react-hot-toast'
import WalkFeedbackModal from '@/components/WalkFeedbackModal/WalkFeedbackModal'
import QuickWalkButton from '@/components/QuickWalkButton/QuickWalkButton'
import WalkQuickActions from '@/components/WalkQuickActions/WalkQuickActions'
import WalkImminentWidget from '@/components/WalkImminentWidget/WalkImminentWidget'
import NearbyWalkersWidget from '@/components/NearbyWalkersWidget/NearbyWalkersWidget'
import WalkStreakWidget from '@/components/WalkStreakWidget/WalkStreakWidget'
import WalkSuggestionCard from '@/components/WalkSuggestionCard/WalkSuggestionCard'
import { useWalkReminder } from '@/hooks/useWalkReminder'
import AppIcon from '@/components/icons/AppIcon'
import './Home.scss'

// Composant modal de planification rapide
function QuickWalkModal({ isOpen, onClose, petId, onStartWalk }) {
  const [walkTime, setWalkTime] = useState('now') // 'now' | '30min' | 'custom'
  const [customTime, setCustomTime] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  if (!isOpen) return null

  const handleSubmit = async () => {
    if (!petId) {
      toast.error('Veuillez sélectionner un animal')
      return
    }

    setIsSubmitting(true)
    try {
      let plannedTime = null
      if (walkTime === 'now') {
        // Démarrer la balade maintenant
        await onStartWalk(petId, 'walking_now')
      } else if (walkTime === '30min') {
        // Planifier dans 30 minutes
        const time = new Date()
        time.setMinutes(time.getMinutes() + 30)
        plannedTime = time.toISOString().slice(0, 16)
        await onStartWalk(petId, 'planned', { planned_walk_time: plannedTime })
      } else if (walkTime === 'custom' && customTime) {
        await onStartWalk(petId, 'planned', { planned_walk_time: customTime })
      }
      onClose()
    } catch (error) {
      logger.error('[QuickWalkModal] Erreur:', error)
      toast.error('Erreur lors de la planification')
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-content quick-walk-modal" onClick={(e) => e.stopPropagation()}>
        <h2>Je pars en balade</h2>
        <div className="quick-walk-options">
          <button
            className={`walk-option ${walkTime === 'now' ? 'active' : ''}`}
            onClick={() => setWalkTime('now')}
          >
            <div className="option-icon"><AppIcon name="activities" /></div>
            <div className="option-label">Maintenant</div>
            <div className="option-desc">Démarrer immédiatement</div>
          </button>

          <button
            className={`walk-option ${walkTime === '30min' ? 'active' : ''}`}
            onClick={() => setWalkTime('30min')}
          >
            <div className="option-icon"><AppIcon name="notifications" /></div>
            <div className="option-label">Dans 30 min</div>
            <div className="option-desc">Planifier pour bientôt</div>
          </button>

          <button
            className={`walk-option ${walkTime === 'custom' ? 'active' : ''}`}
            onClick={() => setWalkTime('custom')}
          >
            <div className="option-icon"><AppIcon name="onboarding" /></div>
            <div className="option-label">Heure personnalisée</div>
            <div className="option-desc">Choisir l'heure</div>
          </button>
        </div>

        {walkTime === 'custom' && (
          <div className="custom-time-input">
            <label htmlFor="custom-walk-time">Heure personnalisée</label>
            <input
              id="custom-walk-time"
              type="datetime-local"
              value={customTime}
              onChange={(e) => setCustomTime(e.target.value)}
              min={new Date().toISOString().slice(0, 16)}
            />
          </div>
        )}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-ghost"
            onClick={onClose}
            disabled={isSubmitting}
          >
            Annuler
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Planification...' : 'Confirmer'}
          </button>
        </div>
      </div>
    </div>
  )
}

export default function Home() {
  const { user } = useAuthStore()
  const { activePetId, setActivePet } = useActivePetStore()
  const setActiveMutation = useSetActiveDog()
  const [processingPetId, setProcessingPetId] = useState(null)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showLoader, startLoading, stopLoading } = useSmartLoader()

  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()

  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['pets', 'walk_status'])

  // 🔥 PHASE 1 : Rappels de balade planifiée
  useWalkReminder()

  // 🔥 FIX : Écouter les événements walk-status-changed SANS créer de boucle infinie
  useEffect(() => { 
    const handleWalkStatusChanged = () => {
      // 🔥 FIX BOUCLE : Invalider seulement les queries actives (pas de refetch manuel)
      // React Query refetch automatiquement si la query est active
      // Le système de protection garantit qu'on ne traite pas le même événement deux fois
      queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['walk-history'], refetchType: 'active' })
      queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' })
      
      // Ne PAS faire de refetchQueries manuel - l'invalidation suffit
      // Cela évite les boucles infinies
    }
    
    // 🔥 FIX BOUCLE : Utiliser safeAddEventListener pour protection automatique contre les boucles
    const cleanup = safeAddEventListener('walk-status-changed', handleWalkStatusChanged, 2000)
    
    return cleanup
  }, [queryClient])

  // États pour les modals
  const [quickWalkModalOpen, setQuickWalkModalOpen] = useState(false)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false)
  const [lastEndedWalk, setLastEndedWalk] = useState(null)

  // 🔥 Query pour les pets - INSTANTANÉ
  const {
    data: petsData,
    isLoading: isLoadingPets,
    isFetching: isFetchingPets,
    error: petsError,
    refetch: refetchPets,
  } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) throw new Error('User ID not available')
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  // 🔥 SYNCHRONISATION INSTANTANÉE : Query pour le statut de balade de l'animal actif
  // Note: Utilisé indirectement via WalkQuickActions qui affiche le statut
  const isRealtimeConnected = useRealtimeConnectionStatus()
  useQuery({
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
    gcTime: 2 * 60 * 1000,
  })

  // 🔥 Query pour les statuts de balade proches - TEMPS RÉEL
  const {
    data: nearbyWalksData,
  } = useQuery({
    queryKey: ['walk-status', 'nearby'],
    queryFn: () => walkStatusApi.getNearby(),
    refetchInterval: 10000, // 🔥 Polling 10s pour temps réel
    gcTime: 2 * 60 * 1000,
  })

  // Query pour l'historique récent des balades
  const {
    data: recentWalksData,
  } = useQuery({
    queryKey: ['walk-history', 'recent'],
    queryFn: () => walkHistoryApi.getHistory({ limit: 5 }),
    gcTime: 5 * 60 * 1000,
  })

  // Mémoïsations
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])

  // Mutation pour démarrer une balade
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId, status, options = {} }) => {
      return await walkStatusApi.updateStatus({ pet_id: petId, status, ...options })
    },
    onMutate: async ({ petId, status, options = {} }) => {
      // 🔥 FIX CRITIQUE : Mise à jour optimiste immédiate
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'nearby'] })
      
      // Snapshot des valeurs précédentes
      const previousMyStatus = queryClient.getQueryData(['walk-status', 'my', petId])
      const previousNearby = queryClient.getQueryData(['walk-status', 'nearby'])
      
      // Mise à jour optimiste : mettre à jour immédiatement le cache
      queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: status,
              pet_id: petId,
              start_time: status === 'walking_now' ? new Date().toISOString() : null,
              ...options
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: status,
            start_time: status === 'walking_now' ? new Date().toISOString() : oldData.data?.start_time,
            ...options
          }
        }
      })
      
      return { previousMyStatus, previousNearby }
    },
    onSuccess: (data, variables) => {
      // 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
      syncAllWalkQueries(queryClient, { wait: false })

      if (variables.status === 'walking_now') {
        toast.success('Balade demarree. Bonne promenade.')
        // 🔥 OPTIMISATION : Navigation immédiate, la synchronisation se fait en arrière-plan
        // Les mises à jour optimistes garantissent que l'UI est déjà à jour
        navigate('/activities')
      } else if (variables.status === 'planned') {
        toast.success('Balade planifiee.')
      }
    },
    onError: (error, variables, context) => {
      // 🔥 FIX CRITIQUE : Rollback en cas d'erreur
      if (context?.previousMyStatus) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousMyStatus) 
      }
      if (context?.previousNearby) {
        queryClient.setQueryData(['walk-status', 'nearby'], context.previousNearby)
      }
      
      logger.error('[Home] Erreur start walk:', error)
      toast.error('Erreur lors du démarrage de la balade')
    },
  })

  // Gestionnaire pour démarrer une balade
  const handleStartWalk = useCallback((petId, status, options = {}) => {
    startWalkMutation.mutate({ petId, status, options })
  }, [startWalkMutation])

  // Gérer le loader intelligent
  useEffect(() => {
    // Ne pas afficher le loader si la query n'est pas activée (pas d'utilisateur)
    if (!user || !user?.id) {
      stopLoading()
      return
    }

    // Afficher le loader seulement si on charge vraiment (pas juste du cache)
    const hasCachedData = !!petsData
    const isActuallyLoading = isLoadingPets || (isFetchingPets && !hasCachedData)

    if (isActuallyLoading) {
      startLoading()
    } else {
      stopLoading()
    }
  }, [user, isLoadingPets, isFetchingPets, petsData, startLoading, stopLoading])

  // 🔥 PHASE 4 : Onboarding progressif (non-bloquant)
  // Plus de redirection forcée - l'utilisateur découvre l'app immédiatement
  const showOnboardingHint = pets.length === 0 && petsData && !isLoadingPets && !isFetchingPets

  // Gestion du retry en cas d'erreur
  const handleRetry = useCallback(() => {
    logger.debug('[Home] Tentative de rechargement des pets')
    refetchPets()
  }, [refetchPets])

  const handleSelectActivePet = useCallback((pet) => {
    if (!pet?.id) return
    if (setActiveMutation.isPending || processingPetId === pet.id) return

    setProcessingPetId(pet.id)
    setActivePet(pet.id, pet)
    setActiveMutation.mutate(
      { petId: pet.id, isActive: true },
      {
        onSettled: () => {
          setProcessingPetId(null)
        }
      }
    )
  }, [processingPetId, setActiveMutation, setActivePet])

  // Afficher l'état de chargement avec loader intelligent
  const hasCachedData = !!petsData
  const queryEnabled = !!user && !!user?.id
  const isActuallyLoading = queryEnabled && (isLoadingPets || (isFetchingPets && !hasCachedData))

  // ✅ UX POLISH: État de chargement plus rassurant
  if (showLoader && isActuallyLoading) {
    return (
      <div className="home-page">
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

  // ✅ UX POLISH : État d'erreur plus rassurant et guidant
  if (petsError && !petsData && !isLoadingPets && !isFetchingPets) {
    return (
      <div className="home-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">Info</div>
            <h2>Problème de chargement</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
              {petsError.response?.data?.error || petsError.message || 'Une erreur est survenue lors du chargement.'}
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1', lineHeight: '1.5' }}>
                <strong>Pas de panique.</strong> Verifie ta connexion internet et reessaie. Si le probleme persiste, contacte le support.
              </p>
            </div>
            <button 
              onClick={handleRetry} 
              className="btn btn-primary"
              aria-label="Réessayer de charger les animaux"
            >
              Réessayer
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="home-page">
      <div className="container">
        {/* UX AMÉLIORÉ : Section Hero avec hiérarchie claire */}
        <div className="hero-simple-section">
          <div className="hero-emoji"><AppIcon name="pets" /></div>
          <h1>Voir qui se balade près de chez toi</h1>
          <p className="hero-subtitle">
            Découvre les balades autour de toi
          </p>
        </div>

      {/* 🔥 PHASE 1 : Widget "Balade Imminente" - Statut proéminent */}
      {user && activePetId && (
        <WalkImminentWidget />
      )}

      {/* 🔥 PHASE 2 : Widget "Qui est autour" - Activité locale */}
      <NearbyWalkersWidget />

      {/* 🔥 PHASE 3 : Widget "Streak" - Jours consécutifs */}
      {user && activePetId && (
        <WalkStreakWidget />
      )}

      {/* 🔥 PHASE 3 : Suggestion intelligente de balade */}
      {user && activePetId && (
        <WalkSuggestionCard />
      )}

      {/* 🔥 COMPAGNON DE BALADE - Centre de commande principal */}
      <div className="walk-command-center">
        <WalkQuickActions onWalkStarted={() => navigate('/activities')} pets={pets} />
      </div>

      {/* UX AMÉLIORÉ : Section Mes Animaux avec hiérarchie claire */}
      {pets.length > 0 && (
          <div className="my-pets-section">
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <h2>Mes Animaux</h2>
              {activePetId && (
                <span style={{ fontSize: '0.875rem', color: '#666', fontWeight: 500 }}>
                  {pets.find(p => p.id === activePetId)?.name || 'Animal actif'} sélectionné
                </span>
              )}
            </div>
            <p style={{ fontSize: '0.875rem', color: '#666', marginBottom: '1rem' }}>
              Choisis un animal pour utiliser l'app. 
              L'animal actif est utilisé pour les rencontres et activités.
            </p>
            <div className="pets-grid">
              {pets.map((pet) => {
                const safeImageUrl = safeImage(pet.profile_picture_url)
                const imageUrl = safeImageUrl ? getImageUrl(safeImageUrl) : null
                const isActive = pet.id === activePetId

                return (
                  <div
                    key={pet.id}
                    className={`pet-card ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      // 🔥 FEEDBACK INSTANTANÉ : Mise à jour immédiate avec feedback visuel
                      handleSelectActivePet(pet)
                      toast.success(`${pet.name} est maintenant ton animal actif`, { 
                        duration: 1000,
                        icon: 'OK',
                        className: 'success-feedback',
                      })
                      
                      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback léger
                      if ('vibrate' in navigator) {
                        navigator.vibrate(30)
                      }
                    }}
                  >
                    {imageUrl ? (
                      <LazyImage
                        src={imageUrl}
                        alt={pet.name || 'Animal'}
                        className="pet-image"
                        placeholder="pet"
                      />
                    ) : (
                      <div className="pet-image pet-placeholder">
                        <span><AppIcon name="pets" /></span>
                      </div>
                    )}
                    <h3>{pet.name || 'Sans nom'}</h3>
                    <p>{pet.type || 'Type non spécifié'}</p>
                    {isActive && <div className="active-indicator">Actif</div>}
                  </div>
                )
              })}
            </div>
            {pets.length >= 2 ? (
              <div className="pets-limit-message" style={{ 
                padding: '0.75rem', 
                backgroundColor: '#fef3c7', 
                borderRadius: '8px',
                border: '1px solid #fde047',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}>
                <span className="limit-icon">ℹ️</span>
                <span className="limit-text">
                  Limite de 2 animaux atteinte. 
                  <small style={{ display: 'block', fontSize: '0.75rem', opacity: 0.8, marginTop: '0.25rem' }}>
                    Tu peux modifier ou supprimer un animal existant pour en ajouter un autre.
                  </small>
                </span>
              </div>
            ) : (
              <Link to="/pets/new" className="btn btn-primary" style={{  marginBottom: '2rem' }}>
                Ajouter un animal
              </Link>
            )}
          </div>
        )}

      {/* 🔥 NAVIGATION RÉFLEXE - AVANT/PENDANT/APRÈS la balade */}
      <div className="reflexive-navigation">
        <div className="nav-section">
          <h2 className="nav-section-title">
            <span className="nav-icon"><AppIcon name="activities" /></span>
            Avant la balade
          </h2>
          <div className="nav-cards">
            <Link to="/activities" className="nav-card nav-card-primary">
              <div className="card-icon"><AppIcon name="location" /></div>
              <div className="card-content">
                <h3>Carte</h3>
                <p>Qui se balade maintenant ?</p>
              </div>
            </Link>

            <Link to="/activities" className="nav-card">
              <div className="card-icon"><AppIcon name="activities" /></div>
              <div className="card-content">
                <h3>Activités</h3>
                <p>Rejoindre ou créer une balade</p>
              </div>
            </Link>
          </div>
        </div>

        <div className="nav-section">
          <h2 className="nav-section-title">
            <span className="nav-icon"><AppIcon name="heart" /></span>
            Rencontres
          </h2>
          <div className="nav-cards">
            <Link to="/matching" className="nav-card nav-card-primary">
              <div className="card-icon"><AppIcon name="heart" /></div>
              <div className="card-content">
                <h3>Découvrir</h3>
                <p>Explorer les profils du quartier</p>
              </div>
            </Link>

            <Link to="/matches" className="nav-card">
              <div className="card-icon"><AppIcon name="star" /></div>
              <div className="card-content">
                <h3>Intérêts mutuels</h3>
                <p>Tes rencontres</p>
              </div>
            </Link>
          </div>
        </div>

        <div className="nav-section">
          <h2 className="nav-section-title">
            <span className="nav-icon"><AppIcon name="chat" /></span>
            Communication
          </h2>
          <div className="nav-cards">
            <Link to="/chat" className="nav-card">
              <div className="card-icon"><AppIcon name="chat" /></div>
              <div className="card-content">
                <h3>Messages</h3>
                <p>Echanger avec les proprietaires</p>
              </div>
            </Link>

            <Link to="/walk-history" className="nav-card">
              <div className="card-icon"><AppIcon name="admin" /></div>
              <div className="card-content">
                <h3>Historique</h3>
                <p>Tes balades passees</p>
              </div>
            </Link>
          </div>
        </div>
      </div>

      {/* 🔥 PHASE 4 : Contenu "Vivant" même sans profil */}
      {showOnboardingHint && (
        <div className="first-session-content">
          {/* Indicateurs de "Vivant" */}
          <div className="live-indicators">
            <div className="live-indicator">
              <span className="indicator-icon"><AppIcon name="activities" /></span>
              <div className="indicator-content">
                <span className="indicator-value">{nearbyWalksData?.data?.length || 0}</span>
                <span className="indicator-label">en balade maintenant</span>
              </div>
            </div>
            <div className="live-indicator">
              <span className="indicator-icon"><AppIcon name="location" /></span>
              <div className="indicator-content">
                <span className="indicator-value">{recentWalksData?.data?.data?.length || 0}</span>
                <span className="indicator-label">balades récentes</span>
              </div>
            </div>
          </div>

          {/* Call-to-action engageant */}
          <div className="onboarding-cta">
            <div className="cta-icon"><AppIcon name="community" /></div>
            <h2>Rejoins la communaute INWOOF</h2>
            <p>Cree le profil de ton animal pour decouvrir des compagnons de balade autour de toi</p>
            <Link to="/pets/new" className="btn btn-primary btn-large">
              <span className="btn-icon"><AppIcon name="star" /></span>
              Créer mon premier profil
            </Link>
            <Link to="/activities" className="btn btn-ghost">
              <span className="btn-icon"><AppIcon name="location" /></span>
              Découvrir la carte en mode visiteur
            </Link>
          </div>

          {/* Activités publiques visibles */}
          {nearbyWalksData?.data && nearbyWalksData.data.length > 0 && (
            <div className="public-activities">
              <h3>Activite en temps reel</h3>
              <div className="activities-list">
                {nearbyWalksData.data.slice(0, 3).map((walk, index) => (
                  <div key={index} className="activity-item">
                    <span className="activity-icon"><AppIcon name="pets" /></span>
                    <div className="activity-info">
                      <span className="activity-text">
                        Un {walk.pet_type || 'animal'} est en balade
                      </span>
                      <span className="activity-time">
                        {walk.distance ? `a ${Math.round(walk.distance)}km` : 'pres de toi'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
      </div>

      {/* Modal de planification rapide */}
      <QuickWalkModal
        isOpen={quickWalkModalOpen}
        onClose={() => setQuickWalkModalOpen(false)}
        petId={activePetId}
        onStartWalk={handleStartWalk}
      />

      {/* Phase 2: Modal de feedback post-balade */}
      <WalkFeedbackModal
        isOpen={feedbackModalOpen}
        onClose={() => {
          setFeedbackModalOpen(false)
          setLastEndedWalk(null)
        }}
        walkHistoryId={lastEndedWalk?.walkHistoryId}
        petName={lastEndedWalk?.petName}
      />

      {/* 🔥 BOUTON FLOTTANT "JE SORTS" - COMPAGNON DE BALADE RÉFLEXE */}
      {/* <QuickWalkButton /> */}
    </div>
  )
}
