import { memo } from 'react'
import { LazyCircle, LazyPopup } from '@/components/LazyMap/LazyMap'

/**
 * 🔥 PHASE 1.4 : Composant pour afficher les zones d'activité sur la carte
 * Découpage de LiveMap pour améliorer la maintenabilité
 */
const MapZones = memo(({ 
  zones, 
  formatDuration,
  isWalking,
  onZoneClick 
}) => {
  if (!zones || zones.length === 0) return null

  return (
    <>
      {zones.filter(item => {
        // Validation stricte avant affichage
        return item && 
               typeof item.lat === 'number' && 
               typeof item.lon === 'number' &&
               !isNaN(item.lat) && 
               !isNaN(item.lon) &&
               item.lat >= -90 && item.lat <= 90 &&
               item.lon >= -180 && item.lon <= 180 &&
               item.type === 'density_zone' &&
               item.count
      }).map((item, index) => {
        // Calculer le radius en mètres basé sur la taille de la cellule
        const cellSizeDegrees = item.cell_size || 0.0018 // 200m par défaut
        const radiusMeters = (cellSizeDegrees * 111000) / 2
        
        // Intensité basée sur le count (heatmap)
        const intensity = Math.min(1, item.count / 5)
        const opacity = Math.min(0.35, 0.1 + (intensity * 0.25))
        const strokeWidth = Math.min(2, 0.5 + intensity * 1.5)
        
        // Couleur selon le type de zone
        const color = item.status === 'walking_now' ? '#10B981' : '#F59E0B'
        const labelColor = item.status === 'walking_now' ? '#059669' : '#D97706'
        const label = item.status === 'walking_now' 
          ? '🚶 Zone d\'activité en balade' 
          : '⚡ Zone d\'activité disponible'
        
        return (
          <LazyCircle
            key={`zone-${item.status}-${index}`}
            center={[item.lat, item.lon]}
            radius={radiusMeters}
            pathOptions={{
              color,
              fillColor: color,
              fillOpacity: opacity,
              weight: strokeWidth,
              dashArray: 'none',
            }}
            eventHandlers={{
              click: () => onZoneClick?.(item)
            }}
          >
            <LazyPopup>
              <div className="density-zone-popup">
                <div style={{ fontWeight: 700, marginBottom: '0.75rem', color: labelColor, fontSize: '1.1rem' }}>
                  {label}
                </div>
                <div style={{ fontSize: '0.9375rem', color: '#1F2937', marginBottom: '0.5rem', lineHeight: '1.5' }}>
                  <strong>{item.count}</strong> {item.count > 1 ? 'personnes' : 'personne'} {item.count > 1 ? 'sont' : 'est'} {item.status === 'walking_now' ? 'en balade' : 'disponible'} dans cette zone
                </div>
                {item.users && item.users.length > 0 && (
                  <div style={{ 
                    marginTop: '0.75rem', 
                    padding: '0.75rem', 
                    background: `rgba(${item.status === 'walking_now' ? '16, 185, 129' : '245, 158, 11'}, 0.1)`, 
                    borderRadius: '8px',
                    fontSize: '0.875rem',
                    color: labelColor,
                    border: `1px solid rgba(${item.status === 'walking_now' ? '16, 185, 129' : '245, 158, 11'}, 0.2)`
                  }}>
                    <div style={{ fontWeight: 600, marginBottom: '0.5rem', color: labelColor }}>
                      Chiens dans cette zone :
                    </div>
                    {item.users.slice(0, 5).map((user, i) => (
                      <div key={i} style={{ marginBottom: '0.375rem', paddingLeft: '0.5rem' }}>
                        🐕 <strong>{user.pet_name}</strong> avec {user.owner_name}
                        {user.start_time && formatDuration && (
                          <span style={{ color: '#6B7280', fontSize: '0.8125rem', marginLeft: '0.5rem' }}>
                            • {formatDuration(user.start_time)}
                          </span>
                        )}
                      </div>
                    ))}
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
                  background: `rgba(${item.status === 'walking_now' ? '16, 185, 129' : '245, 158, 11'}, 0.08)`, 
                  borderRadius: '6px',
                  fontSize: '0.8125rem',
                  color: labelColor,
                  border: `1px solid rgba(${item.status === 'walking_now' ? '16, 185, 129' : '245, 158, 11'}, 0.15)`,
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
                    💡 Ouvrez la liste en bas pour liker les profils
                  </div>
                )}
              </div>
            </LazyPopup>
          </LazyCircle>
        )
      })}
    </>
  )
})

MapZones.displayName = 'MapZones'
export default MapZones

