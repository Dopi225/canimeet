import { useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import { useInstantSync } from '@/hooks/useInstantSync'
import { usePageSync } from '@/hooks/usePageSync'
import logger from '@/lib/logger'
import './Home.scss'

export default function Home() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const { showLoader, startLoading, stopLoading } = useSmartLoader()
  
  // 🔥 INSTANTANÉ : Synchronisation automatique avec le cache React Query
  useInstantSync()
  
  // 🔥 INSTANTANÉ : Écouter les changements dans le cache pour mise à jour immédiate
  usePageSync(['pets'])

  // Query optimisée pour les pets - Configuration selon AUDIT 2025
  const {
    data: petsData,
    isLoading: isLoadingPets,
    isFetching: isFetchingPets,
    error: petsError,
    refetch: refetchPets,
  } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) { 
        throw new Error('User ID not available')
      }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true, // Refetch à la reconnexion (important)
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1, // Retry intelligent configuré globalement
    refetchInterval: false, // Pas de polling automatique (géré par realtime SSE)
    gcTime: 5 * 60 * 1000, // Cache conservé 5 minutes (pour performance)
  })

  // Mémoïsation optimisée : éviter les recalculs
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])

  // Gérer le loader intelligent - Prendre en compte isFetching pour le cache
  useEffect(() => {
    // Ne pas afficher le loader si la query n'est pas activée (pas d'utilisateur)
    if (!user || !user?.id) {
      stopLoading()
      return
    }

    // Afficher le loader seulement si on charge vraiment (pas juste du cache)
    // Si on a des données en cache, ne pas afficher le loader
    const hasCachedData = !!petsData
    const isActuallyLoading = isLoadingPets || (isFetchingPets && !hasCachedData)
    
    if (isActuallyLoading) {
      startLoading()
    } else {
      stopLoading()
    }
  }, [user, isLoadingPets, isFetchingPets, petsData, startLoading, stopLoading])

  // HOTFIX 2025-12-11: Onboarding automatique avec guards pour éviter loading loop
  // si aucun animal et que le tutoriel n'a jamais été vu, on redirige vers /onboarding
  // CRITIQUE : Attendre que les données soient disponibles (cache ou fetch) avant de vérifier
  useEffect(() => {
    // HOTFIX: Guards pour éviter loading loop si pet.image est missing
    // Ne rien faire si pas d'utilisateur
    if (!user) return
    // Ne rien faire si on est en train de charger (sans cache)
    if (isLoadingPets || (isFetchingPets && !petsData)) return
    // Ne rien faire si on a des pets (même sans images)
    if (pets.length > 0) return
    // Ne rien faire si pas de données (attendre qu'elles soient chargées)
    if (!petsData) return
    // Ne rien faire s'il y a une erreur
    if (petsError) return
    // HOTFIX: Ne pas faire dépendre le queryKey sur image value pour éviter les loops
    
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
  // Prendre en compte isFetching pour gérer le cache
  // Ne pas afficher le loader si on a des données en cache (même si isFetched est false)
  // Ne pas afficher le loader si la query n'est pas activée (pas d'utilisateur)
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
  // Afficher l'erreur seulement si on n'a pas de données en cache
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
        <div className="hero">
          <h1>Bienvenue sur CaniMeet 🐾</h1>
          <p className="hero-subtitle">
            L'application ludique et fun pour rencontrer d'autres propriétaires d'animaux
          </p>
        </div>

        <div className="quick-actions">
          <Link to="/matching" className="action-card">
            <div className="action-icon">💕</div>
            <h3>Matching</h3>
            <p>Trouvez des partenaires pour votre animal</p>
          </Link>

          <Link to="/activities" className="action-card">
            <div className="action-icon">📍</div>
            <h3>Activités & promenades</h3>
            <p>Organisez des sorties et événements près de chez vous</p>
          </Link>

          <Link to="/pets" className="action-card">
            <div className="action-icon">🐶</div>
            <h3>Mes Animaux</h3>
            <p>Gérez les profils et préférences de vos animaux</p>
          </Link>

          <Link to="/matches" className="action-card">
            <div className="action-icon">❤️</div>
            <h3>Mes Matches</h3>
            <p>Voir vos correspondances</p>
          </Link>

          <Link to="/chat" className="action-card">
            <div className="action-icon">💬</div>
            <h3>Messages</h3>
            <p>Discutez avec les propriétaires</p>
          </Link>

          <Link to="/location" className="action-card">
            <div className="action-icon">🧭</div>
            <h3>Ma localisation</h3>
            <p>Activez la localisation pour améliorer le matching</p>
          </Link>

          <Link to="/settings" className="action-card">
            <div className="action-icon">⚙️</div>
            <h3>Paramètres</h3>
            <p>Ajustez vos préférences de distance et d'âge</p>
          </Link>
        </div>

        {pets.length > 0 && (
          <div className="my-pets-section">
            <h2>Mes Animaux</h2>
            <div className="pets-grid">
              {pets.map((pet) => {
                // HOTFIX 2025-12-11: Utiliser safeImage pour éviter les erreurs si image manquante
                const safeImageUrl = safeImage(pet.profile_picture_url)
                const imageUrl = safeImageUrl ? getImageUrl(safeImageUrl) : null
                return (
                  <Link key={pet.id} to={`/pets/${pet.id}`} className="pet-card">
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
                    <p>{pet.type || 'Type non spécifié'} - {pet.breed || 'Race non spécifiée'}</p>
                  </Link>
                )
              })}
            </div>
            {pets.length >= 2 ? (
              <div className="pets-limit-message" title="Limite de 2 animaux atteinte">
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
    </div>
  )
}