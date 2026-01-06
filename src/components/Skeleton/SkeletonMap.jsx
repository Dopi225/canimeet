import './Skeleton.scss'

/**
 * Skeleton contextuel pour la carte LiveMap
 * 🔥 PERFORMANCE : Skeleton contextuel au lieu de spinner générique
 */
export default function SkeletonMap({ message = 'Chargement de la carte...' }) {
  return (
    <div className="skeleton-map-container">
      <div className="skeleton-map-header">
        <div className="skeleton-line skeleton-title" style={{ width: '60%', marginBottom: '1rem' }} />
        <div className="skeleton-line skeleton-text" style={{ width: '80%' }} />
      </div>
      <div className="skeleton-map-content">
        <div className="skeleton-map-item" />
        <div className="skeleton-map-item" />
        <div className="skeleton-map-item" />
      </div>
      <div className="skeleton-map-footer">
        <div className="skeleton-line skeleton-text short" />
      </div>
    </div>
  )
}

