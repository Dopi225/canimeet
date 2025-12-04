import { memo, forwardRef } from 'react'
import { FixedSizeList as List } from 'react-window'
import './VirtualizedList.scss'

/**
 * Composant de liste virtualisée - AUDIT 2025
 * Rend seulement les éléments visibles pour améliorer les performances
 * 
 * @param {Array} items - Liste d'éléments à afficher
 * @param {Function} renderItem - Fonction de rendu pour chaque item
 * @param {number} itemHeight - Hauteur fixe de chaque item en pixels
 * @param {number} height - Hauteur totale de la liste en pixels
 * @param {Object} itemData - Données supplémentaires à passer à renderItem
 */
const VirtualizedList = memo(forwardRef(function VirtualizedList({
  items = [],
  renderItem,
  itemHeight = 200,
  height = 600,
  itemData = {},
  className = '',
  ...props
}, ref) {
  // Si moins de 10 items, pas besoin de virtualisation
  if (items.length < 10) {
    return (
      <div className={`virtualized-list ${className}`} style={{ height }}>
        {items.map((item, index) => renderItem({ item, index, style: {} }))}
      </div>
    )
  }

  // Fonction de rendu pour react-window
  const Row = ({ index, style }) => {
    const item = items[index]
    if (!item) return null
    
    return (
      <div style={style}>
        {renderItem({ item, index, style })}
      </div>
    )
  }

  return (
    <div className={`virtualized-list ${className}`}>
      <List
        ref={ref}
        height={height}
        itemCount={items.length}
        itemSize={itemHeight}
        width="100%"
        itemData={itemData}
        {...props}
      >
        {Row}
      </List>
    </div>
  )
}))

VirtualizedList.displayName = 'VirtualizedList'

export default VirtualizedList

