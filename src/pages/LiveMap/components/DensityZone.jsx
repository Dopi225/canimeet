import { memo } from 'react'
import { LazyCircle, LazyPopup } from '@/components/LazyMap/LazyMap'

/**
 * 🎨 Composant optimisé pour une zone de densité individuelle
 * Mémorisé pour éviter les re-renders inutiles
 */
const DensityZone = memo(({ 
  item, 
  zoneKey,
  formatDuration,
  isWalking,
  likedPetIdsFromMatching,
  mapLikesToday,
  activePetId,
  handleLikeFromWalk,
  handleLikeFromMap // Pour les zones "availableToday"
}) => {
  // Validation stricte
  if (!item || 
      typeof item.lat !== 'number' || 
      typeof item.lon !== 'number' ||
      isNaN(item.lat) || 
      isNaN(item.lon) ||
      item.lat < -90 || item.lat > 90 ||
      item.lon < -180 || item.lon > 180 ||
      item.type !== 'density_zone' ||
      !item.count) {
    return null
  }

  // Calculer le radius en mètres basé sur la taille de la cellule
  const cellSizeDegrees = item.cell_size || 0.0018 // 200m par défaut
  const radiusMeters = (cellSizeDegrees * 111000) / 2 // Rayon = demi-diamètre
  
  // Intensité basée sur le count (heatmap)
  const intensity = Math.min(1, item.count / 5) // Normaliser sur 5 personnes max
  
  // Opacité basée sur l'intensité (heatmap)
  const isWalkingNow = item.status === 'walking_now'
  const opacity = isWalkingNow 
    ? Math.min(0.35, 0.1 + (intensity * 0.25))
    : Math.min(0.3, 0.08 + (intensity * 0.22))
  
  const strokeWidth = Math.min(2, 0.5 + intensity * 1.5) // Largeur entre 0.5 et 2
  
  // Couleur selon le type de zone
  const color = isWalkingNow ? '#10B981' : '#F59E0B'
  const labelColor = isWalkingNow ? '#059669' : '#D97706'
  const label = isWalkingNow 
    ? '🚶 Zone d\'activité en balade' 
    : '⚡ Zone d\'activité disponible'

  return (
    <LazyCircle
      key={`density-zone-${isWalkingNow ? 'walking' : 'available'}-${zoneKey}`}
      center={[item.lat, item.lon]} 
      radius={radiusMeters}
      pathOptions={{
        color,
        fillColor: color,
        fillOpacity: opacity,
        weight: strokeWidth,
        dashArray: 'none', // Pas de dash, rendu heatmap fluide
      }}
      className="density-zone-circle"
    >
      <LazyPopup>
        <div className="density-zone-popup">
          <div style={{ fontWeight: 700, marginBottom: '0.75rem', color: labelColor, fontSize: '1.1rem' }}>
            <span aria-hidden="true">{isWalkingNow ? '🚶' : '⚡'}</span> {label}
          </div>
          <div style={{ fontSize: '0.9375rem', color: '#1F2937', marginBottom: '0.5rem', lineHeight: '1.5' }}>
            <strong>{item.count}</strong> {item.count > 1 ? 'personnes' : 'personne'} {item.count > 1 ? 'sont' : 'est'} {isWalkingNow ? 'en balade' : 'disponible'} dans cette zone
          </div>
          {item.users && item.users.length > 0 && (
            <div style={{ 
              marginTop: '0.75rem', 
              padding: '0.75rem', 
              background: `rgba(${isWalkingNow ? '16, 185, 129' : '245, 158, 11'}, 0.1)`, 
              borderRadius: '8px',
              fontSize: '0.875rem',
              color: isWalkingNow ? '#047857' : '#92400E',
              border: `1px solid rgba(${isWalkingNow ? '16, 185, 129' : '245, 158, 11'}, 0.2)`
            }}>
              <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: labelColor }}>
                Chiens dans cette zone :
              </div>
              {item.users.slice(0, 5).filter(user => user && user.pet_id).map((user, i) => {
                if (!user || !user.pet_id) return null
                
                const isMutualLike = user.pet_id && likedPetIdsFromMatching?.has?.(String(user.pet_id)) && user.has_liked_back
                const isCompatible = user.compatibility_score && user.compatibility_score >= 70
                const isAlreadySeen = user.pet_id && likedPetIdsFromMatching?.has?.(String(user.pet_id))
                const isUserLiked = user.pet_id ? (mapLikesToday?.includes?.(user.pet_id) || likedPetIdsFromMatching?.has?.(String(user.pet_id))) : false
                const isUserDisabled = !activePetId || 
                                      (user.pet_id ? likedPetIdsFromMatching?.has?.(String(user.pet_id)) : false) ||
                                      (mapLikesToday?.length >= 2 && user.pet_id && !mapLikesToday.includes(user.pet_id))
                
                return (
                  <div key={user.pet_id || i} style={{ marginBottom: '0.5rem', paddingLeft: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span>🐕 <strong>{user.pet_name || 'Chien'}</strong> avec {user.owner_name || 'Propriétaire'}</span>
                    {user.start_time && formatDuration && (
                      <span style={{ color: '#6B7280', fontSize: '0.8125rem' }}>
                        • {formatDuration(user.start_time)}
                      </span>
                    )}
                    {isMutualLike && (
                      <span style={{ 
                        fontSize: '0.75rem', 
                        padding: '0.125rem 0.375rem', 
                        backgroundColor: 'rgba(255, 107, 53, 0.15)', 
                        color: '#C2410C',
                        borderRadius: '4px',
                        fontWeight: 500
                      }}>
                        <span aria-hidden="true">❤️</span> Intérêt mutuel
                      </span>
                    )}
                    {!isMutualLike && isCompatible && (
                      <span style={{ 
                        fontSize: '0.75rem', 
                        padding: '0.125rem 0.375rem', 
                        backgroundColor: 'rgba(16, 185, 129, 0.15)', 
                        color: '#047857',
                        borderRadius: '4px',
                        fontWeight: 500
                      }}>
                        ✨ Compatible
                      </span>
                    )}
                    {!isMutualLike && !isCompatible && isAlreadySeen && (
                      <span style={{ 
                        fontSize: '0.75rem', 
                        padding: '0.125rem 0.375rem', 
                        backgroundColor: 'rgba(107, 114, 128, 0.15)', 
                        color: '#4B5563',
                        borderRadius: '4px',
                        fontWeight: 500
                      }}>
                        👁️ Déjà vu
                      </span>
                    )}
                    {activePetId && user.pet_id && (handleLikeFromWalk || handleLikeFromMap) && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          // Utiliser handleLikeFromWalk pour walkingNow, handleLikeFromMap pour availableToday
                          if (isWalkingNow && handleLikeFromWalk) {
                            handleLikeFromWalk(user.pet_id)
                          } else if (!isWalkingNow && handleLikeFromMap) {
                            handleLikeFromMap(user.pet_id, 'map', 'deferred')
                          }
                        }}
                        disabled={isUserDisabled || isUserLiked}
                        style={{
                          padding: '0.25rem 0.5rem',
                          fontSize: '0.75rem',
                          borderRadius: '6px',
                          border: 'none',
                          backgroundColor: isUserLiked ? 'rgba(16, 185, 129, 0.2)' : 'rgba(255, 107, 53, 0.15)',
                          color: isUserLiked ? '#047857' : '#C2410C',
                          cursor: isUserDisabled || isUserLiked ? 'not-allowed' : 'pointer',
                          opacity: isUserDisabled || isUserLiked ? 0.6 : 1,
                          fontWeight: 500
                        }}
                        title={isUserLiked ? 'Déjà liké' : isUserDisabled ? 'Limite atteinte' : 'Marquer ton intérêt'}
                      >
                        {isUserLiked ? '✓ Intérêt marqué' : '❤️ Intéressé'}
                      </button>
                    )}
                  </div>
                )
              })}
              {item.count > 5 && (
                <div style={{ fontStyle: 'italic', marginTop: '0.5rem', color: '#6B7280' }}>
                  + {item.count - 5} autre{item.count - 5 > 1 ? 's' : ''} dans cette zone
                </div>
              )}
            </div>
          )}
          <div style={{ 
            marginTop: '0.75rem', 
            padding: '0.625rem', 
            background: `rgba(${isWalkingNow ? '16, 185, 129' : '245, 158, 11'}, 0.08)`, 
            borderRadius: '6px',
            fontSize: '0.8125rem',
            color: labelColor,
            border: `1px solid rgba(${isWalkingNow ? '16, 185, 129' : '245, 158, 11'}, 0.15)`,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}>
            <span>🔒</span>
            <span>Zone d'activité floutée - pas de position exacte</span>
          </div>
          {isWalking && (
            <div style={{ 
              marginTop: '0.75rem', 
              padding: '0.75rem', 
              background: 'rgba(255, 107, 53, 0.1)', 
              borderRadius: '8px',
              fontSize: '0.875rem',
              color: '#C2410C',
              border: '1px solid rgba(255, 107, 53, 0.2)',
              fontWeight: 600
            }}>
              <span aria-hidden="true">💡</span> Ouvrez la liste en bas pour liker les profils
            </div>
          )}
        </div>
      </LazyPopup>
    </LazyCircle>
  )
}, (prevProps, nextProps) => {
  // Comparaison personnalisée pour éviter les re-renders inutiles
  // Re-render seulement si les props importantes changent
  return (
    prevProps.item?.lat === nextProps.item?.lat &&
    prevProps.item?.lon === nextProps.item?.lon &&
    prevProps.item?.count === nextProps.item?.count &&
    prevProps.item?.status === nextProps.item?.status &&
    prevProps.zoneKey === nextProps.zoneKey &&
    prevProps.isWalking === nextProps.isWalking &&
    prevProps.activePetId === nextProps.activePetId
  )
})

DensityZone.displayName = 'DensityZone'

export default DensityZone
