import './Skeleton.scss'

/**
 * Composant Skeleton pour les listes
 * Affiche plusieurs lignes animées pendant le chargement
 */
export default function SkeletonList({ count = 3, className = '' }) {
  return (
    <div className={`skeleton-list ${className}`}>
      {Array.from({ length: count }).map((_, index) => (
        <div key={index} className="skeleton-list-item">
          <div className="skeleton-avatar-small">
            <div className="skeleton-shimmer" />
          </div>
          <div className="skeleton-list-content">
            <div className="skeleton-line skeleton-title" />
            <div className="skeleton-line skeleton-text" />
          </div>
        </div>
      ))}
    </div>
  )
}

