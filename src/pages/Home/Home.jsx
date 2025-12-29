import { useEffect, useMemo, useCallback, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi, walkStatusApi, walkHistoryApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import logger from '@/lib/logger'
import toast from 'react-hot-toast'
import WalkFeedbackModal from '@/components/WalkFeedbackModal/WalkFeedbackModal'
import QuickWalkButton from '@/components/QuickWalkButton/QuickWalkButton'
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
        <h2>Je pars en balade 🐾</h2>
        <div className="quick-walk-options">
          <button
            className={`walk-option ${walkTime === 'now' ? 'active' : ''}`}
            onClick={() => setWalkTime('now')}
          >
            <div className="option-icon">🚶</div>
            <div className="option-label">Maintenant</div>
            <div className="option-desc">Démarrer immédiatement</div>
          </button>

          <button
            className={`walk-option ${walkTime === '30min' ? 'active' : ''}`}
            onClick={() => setWalkTime('30min')}
          >
            <div className="option-icon">⏰</div>
            <div className="option-label">Dans 30 min</div>
            <div className="option-desc">Planifier pour bientôt</div>
          </button>

          <button
            className={`walk-option ${walkTime === 'custom' ? 'active' : ''}`}
            onClick={() => setWalkTime('custom')}
          >
            <div className="option-icon">📅</div>
            <div className="option-label">Heure personnalisée</div>
            <div className="option-desc">Choisir l'heure</div>
          </button>
        </div>

        {walkTime === 'custom' && (
          <div className="custom-time-input">
            <label htmlFor="custom-walk-time">Choisir l'heure :</label>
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
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { showLoader, startLoading, stopLoading } = useSmartLoader()

  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()

  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['pets', 'walk_status'])

  // États pour les modals
  const [quickWalkModalOpen, setQuickWalkModalOpen] = useState(false)
  const [feedbackModalOpen, setFeedbackModalOpen] = useState(false)
  const [lastEndedWalk, setLastEndedWalk] = useState(null)

  // Query pour les pets - AMÉLIORATION INSTANTANÉITÉ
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
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 5 * 60 * 1000,
  })

  // Query pour le statut de balade de l'animal actif - AMÉLIORATION INSTANTANÉITÉ
  const {
    data: myWalkStatusData,
  } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!activePetId,
    staleTime: 0,
    refetchInterval: 15000, // 🔥 AMÉLIORATION : Refetch toutes les 15 secondes (au lieu de 30)
    refetchOnWindowFocus: true, // 🔥 AJOUT : Refetch immédiat au retour sur l'app
    gcTime: 2 * 60 * 1000,
  })

  // Query pour les statuts de balade proches
  const {
    data: nearbyWalksData,
  } = useQuery({
    queryKey: ['walk-status', 'nearby'],
    queryFn: () => walkStatusApi.getNearby(),
    staleTime: 30000, // 30s
    refetchInterval: 30000,
    gcTime: 2 * 60 * 1000,
  })

  // Query pour l'historique récent des balades
  const {
    data: recentWalksData,
  } = useQuery({
    queryKey: ['walk-history', 'recent'],
    queryFn: () => walkHistoryApi.getHistory({ limit: 5 }),
    staleTime: 5 * 60 * 1000, // 5 minutes
    gcTime: 10 * 60 * 1000, // 10 minutes
  })

  // Mémoïsations
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])
  const myWalkStatus = useMemo(() => myWalkStatusData?.data || null, [myWalkStatusData])
  const nearbyWalks = useMemo(() => nearbyWalksData?.data || [], [nearbyWalksData])
  const recentWalks = useMemo(() => recentWalksData?.data?.data || [], [recentWalksData])



  // Mutation pour démarrer une balade
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId, status, options = {} }) => {
      return await walkStatusApi.updateStatus(petId, status, options)
    },
    onSuccess: (data, variables) => {
      // Invalider les queries pour mettre à jour immédiatement
      queryClient.invalidateQueries({ queryKey: ['walk-status'] })
      queryClient.invalidateQueries({ queryKey: ['pets'] })

      if (variables.status === 'walking_now') {
        toast.success('Balade démarrée ! Bonne promenade 🐾')
        navigate('/live-map')
      } else if (variables.status === 'planned') {
        toast.success('Balade planifiée ! 📅')
      }
    },
    onError: (error) => {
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

  // Onboarding automatique lors de la première utilisation
  useEffect(() => {
    // Ne rien faire si pas d'utilisateur
    if (!user) return
    // Ne rien faire si on est en train de charger (sans cache)
    if (isLoadingPets || (isFetchingPets && !petsData)) return
    // Ne rien faire si on a des pets
    if (pets.length > 0) return
    // Ne rien faire si pas de données (attendre qu'elles soient chargées)
    if (!petsData) return
    // Ne rien faire s'il y a une erreur
    if (petsError) return

    try {
      const hasSeen = localStorage.getItem('hasSeenOnboarding') === 'true'
      if (!hasSeen) {
        logger.debug('[Home] Redirection vers onboarding - premier animal')
        // Utiliser setTimeout pour éviter les erreurs de navigation pendant le rendu
        setTimeout(() => {
          try {
            navigate('/onboarding', { replace: true })
          } catch (navError) {
            logger.error('[Home] Erreur lors de la navigation vers onboarding:', navError)
          }
        }, 0)
      }
    } catch (error) {
      // Ignorer les erreurs de stockage
      logger.warn('[Home] Erreur lors de la vérification onboarding:', error)
    }
  }, [user, petsData, pets.length, isLoadingPets, isFetchingPets, petsError, navigate])

  // Gestion du retry en cas d'erreur
  const handleRetry = useCallback(() => {
    logger.debug('[Home] Tentative de rechargement des pets')
    refetchPets()
  }, [refetchPets])

  // Afficher l'état de chargement avec loader intelligent
  const hasCachedData = !!petsData
  const queryEnabled = !!user && !!user?.id
  const isActuallyLoading = queryEnabled && (isLoadingPets || (isFetchingPets && !hasCachedData))

  if (showLoader && isActuallyLoading) {
    return (
      <div className="home-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  // Afficher l'état d'erreur avec possibilité de retry
  if (petsError && !petsData && !isLoadingPets && !isFetchingPets) {
    return (
      <div className="home-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Erreur lors du chargement</h2>
            <p>{petsError.response?.data?.error || petsError.message || 'Impossible de charger vos animaux'}</p>
            <button onClick={handleRetry} className="btn btn-primary">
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
        {/* Section Hero simple et claire */}
        <div className="hero-simple-section">
          <div className="hero-emoji">🐾</div>
          <h1>Canimeet</h1>
          <p className="hero-subtitle">
            Connectez-vous avec d'autres propriétaires d'animaux
          </p>
        </div>

        {/* Centre de commande balade - Actions principales */}
        <WalkQuickActions onWalkStarted={() => navigate('/live-map')} />

        {/* Section Mes Animaux - Simplifiée */}
        {pets.length > 0 && (
          <div className="my-pets-section">
            <h2>Mes Animaux</h2>
            <div className="pets-grid">
              {pets.map((pet) => {
                const safeImageUrl = safeImage(pet.profile_picture_url)
                const imageUrl = safeImageUrl ? getImageUrl(safeImageUrl) : null
                const isActive = pet.id === activePetId

                return (
                  <div
                    key={pet.id}
                    className={`pet-card ${isActive ? 'active' : ''}`}
                    onClick={() => setActivePet(pet.id)}
                  >
                    {imageUrl ? (
                      <LazyImage
                        src={imageUrl}
                        alt={pet.name || 'Animal'}
                        className="pet-image"
                        placeholder="🐾"
                      />
                    ) : (
                      <div className="pet-image pet-placeholder">
                        <span>🐾</span>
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
              <div className="pets-limit-message">
                <span className="limit-icon">⚠️</span>
                <span className="limit-text">Limite de 2 animaux atteinte</span>
              </div>
            ) : (
              <Link to="/pets/new" className="btn btn-primary">
                Ajouter un animal
              </Link>
            )}
          </div>
        )}

        {/* Section Actions principales - Simplifiées */}
        <div className="main-actions-section">
          <h2>Actions principales</h2>
          <div className="main-actions-grid">
            <Link to="/matching" className="main-action-card">
              <div className="action-icon">💕</div>
              <h3>Matching</h3>
              <p>Trouvez des partenaires pour votre animal</p>
            </Link>

            <Link to="/live-map" className="main-action-card">
              <div className="action-icon">🗺️</div>
              <h3>Carte Vivante</h3>
              <p>Voir qui est en balade autour de vous</p>
            </Link>

            <Link to="/activities" className="main-action-card">
              <div className="action-icon">📍</div>
              <h3>Activités</h3>
              <p>Organisez des promenades et événements</p>
            </Link>

            <Link to="/matches" className="main-action-card">
              <div className="action-icon">❤️</div>
              <h3>Mes Matches</h3>
              <p>Voir vos correspondances</p>
            </Link>
          </div>
        </div>

        {/* Section Actions secondaires - Collapsées */}
        <div className="secondary-actions-section">
          <details className="actions-details">
            <summary className="actions-summary">
              <span>Autres actions</span>
              <span className="expand-icon">▼</span>
            </summary>
            <div className="secondary-actions-grid">
              <Link to="/chat" className="secondary-action-card">
                <div className="action-icon">💬</div>
                <span>Messages</span>
              </Link>

              <Link to="/settings" className="secondary-action-card">
                <div className="action-icon">⚙️</div>
                <span>Paramètres</span>
              </Link>

              <Link to="/walk-history" className="secondary-action-card">
                <div className="action-icon">📊</div>
                <span>Historique</span>
              </Link>
            </div>
          </details>
        </div>

        {pets.length === 0 && petsData && !isLoadingPets && !isFetchingPets && (
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Commencez par créer un profil pour votre animal</h2>
            <p>Ajoutez votre premier animal pour commencer à matcher !</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer un profil animal
            </Link>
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
      <QuickWalkButton />
    </div>
  )
}
