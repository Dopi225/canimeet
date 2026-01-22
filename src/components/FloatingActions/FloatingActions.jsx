import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { locationApi } from '@/services/api'
import QuickWalkButton from '@/components/QuickWalkButton/QuickWalkButton'
import './FloatingActions.scss'

/**
 * Boutons d'actions flottants accessibles depuis partout
 * - Localisation : accès rapide à la page de configuration
 * - Balade : démarrage rapide d'une balade
 */
export default function FloatingActions() {
  // Vérifier si la localisation est configurée
  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000,
  })

  const userLocation = locationData?.data
  // const hasLocation = !!(
  //   userLocation &&
  //   (userLocation.city || (userLocation.latitude && userLocation.longitude))
  // )

  return (
    <div className="floating-actions">
      {/* Bouton localisation - toujours visible si pas configurée */}

        <Link to="/location" className="floating-action-btn floating-action-location" title="Configurer ma localisation">
          <span className="floating-action-icon">📍</span>
          <span className="floating-action-label">Localisation</span>
        </Link>

      
      {/* Bouton balade - toujours visible */}
      <div className="floating-action-walk">
        <QuickWalkButton />
      </div>
    </div>
  )
}

