import './Skeleton.scss'

/**
 * Composant Skeleton pour les cartes de profil (matching)
 * Affiche un placeholder animé pendant le chargement
 */
export default function SkeletonCard({ className = '' }) {
  return (
    <div className={`skeleton-card ${className}`}>
      <div className="skeleton-card-image">
        <div className="skeleton-shimmer" />
      </div>
      <div className="skeleton-card-content">
        <div className="skeleton-line skeleton-title" />
        <div className="skeleton-line skeleton-subtitle" />
        <div className="skeleton-line skeleton-text" />
        <div className="skeleton-line skeleton-text short" />
      </div>
    </div>
  )
}

