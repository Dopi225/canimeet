import './Skeleton.scss'

/**
 * Composant Skeleton pour les avatars
 * Affiche un placeholder animé circulaire pendant le chargement
 */
export default function SkeletonAvatar({ size = 60, className = '' }) {
  return (
    <div 
      className={`skeleton-avatar ${className}`}
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <div className="skeleton-shimmer" />
    </div>
  )
}

