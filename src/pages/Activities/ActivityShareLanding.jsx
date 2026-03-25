import { Link, Navigate, useNavigate, useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet'
import { useAuthStore } from '@/store/authStore'
import { getApiPathPrefix } from '@/config/env'
import { getImageUrl } from '@/lib/imageUtils'
import { createInwoofIcon, defaultMapOptions, osmTileUrl, tileLayerOptions } from '@/lib/leafletConfig'
import 'leaflet/dist/leaflet.css'
import './ActivityShareLanding.scss'

async function fetchPublicActivity(id) {
  const prefix = getApiPathPrefix()
  const response = await fetch(`${prefix}/activities/${id}/public`, { credentials: 'include' })
  if (!response.ok) {
    throw new Error('Activité indisponible')
  }
  const payload = await response.json()
  return payload?.data || null
}

const getActivityTypeLabel = (type) => {
  const labels = {
    walk: 'Promenade',
    breeding: 'Saillie',
    meetup: 'Rencontre',
    other: 'Sortie',
  }
  return labels[type] || 'Sortie'
}

function mapsDirectionsUrl(lat, lon) {
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${lat},${lon}`)}`
}

export default function ActivityShareLanding() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { isAuthenticated } = useAuthStore()

  const { data: activity, isLoading, isError } = useQuery({
    queryKey: ['activity-public', id],
    queryFn: () => fetchPublicActivity(id),
    enabled: Boolean(id),
    retry: 1,
    staleTime: 30 * 1000,
  })

  if (isAuthenticated && id) {
    return <Navigate to={`/activities/${id}`} replace />
  }

  if (isLoading) {
    return (
      <div className="activity-share-page">
        <header className="activity-share-topbar">
          <span className="activity-share-brand">INWOOF</span>
        </header>
        <div className="activity-share-card activity-share-card--loading">
          <div className="share-skeleton share-skeleton-photo" />
          <div className="share-skeleton share-skeleton-title" />
          <div className="share-skeleton share-skeleton-line" />
          <div className="share-skeleton share-skeleton-map" />
        </div>
      </div>
    )
  }

  if (isError || !activity) {
    return (
      <div className="activity-share-page">
        <header className="activity-share-topbar">
          <span className="activity-share-brand">INWOOF</span>
        </header>
        <div className="activity-share-card activity-share-empty">
          <div className="activity-share-empty__icon" aria-hidden="true" />
          <h1>Cette sortie n’est plus disponible</h1>
          <p>Elle a peut-être été retirée ou est terminée. Rejoins INWOOF pour découvrir d’autres activités près de chez toi.</p>
          <div className="activity-share-actions activity-share-actions--center">
            <Link className="btn btn-primary" to="/register">
              Créer un compte
            </Link>
            <Link className="btn btn-outline" to="/login">
              Se connecter
            </Link>
          </div>
        </div>
        <footer className="activity-share-footer">
          <Link to="/">Découvrir INWOOF</Link>
        </footer>
      </div>
    )
  }

  const hasMap = activity.location_latitude && activity.location_longitude
  const lat = Number(activity.location_latitude)
  const lon = Number(activity.location_longitude)
  const hasValidCoords =
    hasMap && !Number.isNaN(lat) && !Number.isNaN(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180

  const when = activity.activity_date
    ? new Date(activity.activity_date).toLocaleString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        hour: '2-digit',
        minute: '2-digit',
      })
    : null

  const spotsLeft = Math.max(0, (activity.max_participants || 0) - (activity.participants_count || 0))

  return (
    <div className="activity-share-page">
      <header className="activity-share-topbar">
        <span className="activity-share-brand">INWOOF</span>
        <span className="activity-share-tagline">Sorties avec les chiens</span>
      </header>

      <div className="activity-share-card">
        <div className="activity-share-hero">
          {activity.pet_picture ? (
            <img src={getImageUrl(activity.pet_picture)} alt={activity.pet_name || 'Chien organisateur'} />
          ) : (
            <div className="activity-share-fallback" aria-hidden="true">
              <span className="activity-share-fallback__emoji">🐕</span>
            </div>
          )}
          <div className="activity-share-hero__overlay">
            <span className="activity-share-type">{getActivityTypeLabel(activity.activity_type)}</span>
          </div>
        </div>

        <div className="activity-share-content">
          <h1>{activity.title}</h1>
          {when && <p className="activity-share-meta activity-share-meta--when">{when}</p>}
          {activity.location_name && (
            <p className="activity-share-meta">
              <span className="activity-share-meta__label">Lieu</span> {activity.location_name}
            </p>
          )}
          <div className="activity-share-stats">
            <span>
              {activity.participants_count} / {activity.max_participants} inscrits
            </span>
            {spotsLeft > 0 && <span className="activity-share-stats__spots">{spotsLeft} place{spotsLeft > 1 ? 's' : ''}</span>}
          </div>
        </div>

        {hasValidCoords && (
          <div className="activity-share-map">
            <p className="activity-share-map__label">Lieu sur la carte</p>
            <MapContainer
              center={[lat, lon]}
              zoom={13}
              className="activity-share-map__inner"
              style={{ height: '200px', width: '100%' }}
              {...defaultMapOptions}
              dragging={false}
              scrollWheelZoom={false}
              zoomControl={false}
              doubleClickZoom={false}
            >
              <TileLayer url={osmTileUrl} {...tileLayerOptions} />
              <Marker position={[lat, lon]} icon={createInwoofIcon('#E46A4E')}>
                <Popup>{activity.location_name || activity.title}</Popup>
              </Marker>
            </MapContainer>
            <a
              href={mapsDirectionsUrl(lat, lon)}
              className="activity-share-directions"
              target="_blank"
              rel="noopener noreferrer"
            >
              M’y rendre
            </a>
          </div>
        )}

        <div className="activity-share-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => navigate('/login', { state: { from: `/activities/${activity.id}` } })}
          >
            Rejoindre sur INWOOF
          </button>
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => navigate('/register', { state: { from: `/activities/${activity.id}` } })}
          >
            Créer un compte
          </button>
        </div>

        <p className="activity-share-trust">
          Réseau local pour balades et rencontres entre propriétaires — sans engagement, tu gères tout dans l’app.
        </p>
      </div>

      <footer className="activity-share-footer">
        <Link to="/login">Déjà membre ? Connexion</Link>
      </footer>
    </div>
  )
}
