import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { walkStatusApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import LazyImage from '@/components/LazyImage/LazyImage'
import { getImageUrl, safeImage } from '@/lib/imageUtils'
import './NearbyWalkersWidget.scss'

/**
 * Widget "Qui est autour" - Activité locale visible
 * 
 * Justification produit : Montrer la valeur immédiate avec activité locale visible
 * Affiche les utilisateurs en balade maintenant avec distance et actions rapides
 */
export default function NearbyWalkersWidget() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const navigate = useNavigate()

  // Query pour les statuts de balade proches - TEMPS RÉEL
  const { data: nearbyWalksData, isLoading } = useQuery({
    queryKey: ['walk-status', 'nearby'],
    queryFn: () => walkStatusApi.getNearby({ status: 'walking_now', limit: 10 }),
    enabled: !!user,
    staleTime: 0,
    refetchInterval: 10000, // Refetch toutes les 10 secondes pour temps réel
    gcTime: 2 * 60 * 1000,
  })

  const nearbyWalkers = useMemo(() => {
    return nearbyWalksData?.data || []
  }, [nearbyWalksData])

  // Ne pas afficher si pas d'utilisateur
  if (!user) {
    return null
  }

  // Afficher même si vide pour montrer qu'il n'y a personne (état vide guidant)
  const hasWalkers = nearbyWalkers.length > 0

  return (
    <div className="nearby-walkers-widget">
      <div className="widget-header">
        <div className="header-content">
          <div className="header-icon">🚶</div>
          <div className="header-info">
            <h3>Qui est en balade ?</h3>
            <p className="header-subtitle">
              {isLoading ? 'Chargement...' : hasWalkers 
                ? `${nearbyWalkers.length} personne${nearbyWalkers.length > 1 ? 's' : ''} autour de vous`
                : 'Personne en balade pour le moment'}
            </p>
          </div>
        </div>
        {hasWalkers && (
          <button
            className="btn-view-map"
            onClick={() => navigate('/live-map')}
            title="Voir la carte complète"
          >
            Voir la carte
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="widget-loading">
          <div className="spinner"></div>
          <span>Recherche de balades...</span>
        </div>
      ) : hasWalkers ? (
        <div className="walkers-list">
          {nearbyWalkers.slice(0, 3).map((walker) => {
            const safeImageUrl = safeImage(walker.pet_picture)
            const imageUrl = safeImageUrl ? getImageUrl(safeImageUrl) : null

            return (
              <div key={walker.id} className="walker-item">
                <div className="walker-avatar">
                  {imageUrl ? (
                    <LazyImage
                      src={imageUrl}
                      alt={walker.pet_name || 'Animal'}
                      className="avatar-image"
                      placeholder="🐾"
                    />
                  ) : (
                    <div className="avatar-placeholder">🐾</div>
                  )}
                  <div className="walking-indicator"></div>
                </div>
                <div className="walker-info">
                  <div className="walker-name">{walker.pet_name || 'Animal'}</div>
                  <div className="walker-owner">{walker.owner_name}</div>
                  {walker.distance_km !== undefined && (
                    <div className="walker-distance">
                      📍 {walker.distance_km} km
                    </div>
                  )}
                </div>
                {activePetId && walker.pet_id && (
                  <button
                    className="btn-like-walker"
                    onClick={() => {
                      // TODO: Implémenter le like depuis le widget
                      navigate(`/matching?pet_id=${walker.pet_id}`)
                    }}
                    title="Voir le profil"
                  >
                    👁️
                  </button>
                )}
              </div>
            )
          })}
          {nearbyWalkers.length > 3 && (
            <div className="more-walkers">
              <button
                className="btn-more"
                onClick={() => navigate('/live-map')}
              >
                + {nearbyWalkers.length - 3} autre{nearbyWalkers.length - 3 > 1 ? 's' : ''} en balade
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="widget-empty">
          <div className="empty-icon">🗺️</div>
          <p className="empty-text">
            Aucune balade en cours dans votre zone
          </p>
          <button
            className="btn-start-walk"
            onClick={() => navigate('/live-map')}
          >
            Voir la carte
          </button>
        </div>
      )}
    </div>
  )
}

