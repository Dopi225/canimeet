import { Link } from 'react-router-dom'

/**
 * Un seul bandeau localisation pour la vue Activités (évite les répétitions carte + warning).
 */
export default function LocationPrecisionBanner({ userLocation, variant = 'default' }) {
  if (!userLocation?.latitude || !userLocation?.longitude) {
    return (
      <div className={`activities-location-banner activities-location-banner--soft ${variant === 'map' ? 'activities-location-banner--map' : ''}`}>
        <div className="activities-location-banner__icon" aria-hidden="true">
          📍
        </div>
        <div className="activities-location-banner__body">
          <p className="activities-location-banner__title">Où es-tu ?</p>
          <p className="activities-location-banner__text">Pour des distances et une carte plus justes.</p>
        </div>
        <Link to="/location" className="btn btn-sm btn-primary activities-location-banner__cta">
          Indiquer
        </Link>
      </div>
    )
  }

  if (!userLocation.address_validated) {
    return (
      <div className={`activities-location-banner activities-location-banner--accent ${variant === 'map' ? 'activities-location-banner--map' : ''}`}>
        <div className="activities-location-banner__icon" aria-hidden="true">
          ✓
        </div>
        <div className="activities-location-banner__body">
          <p className="activities-location-banner__title">Position à confirmer</p>
          <p className="activities-location-banner__text">Un clic pour affiner sur la carte.</p>
        </div>
        <Link to="/location" className="btn btn-sm btn-primary activities-location-banner__cta">
          Affiner
        </Link>
      </div>
    )
  }

  return null
}
