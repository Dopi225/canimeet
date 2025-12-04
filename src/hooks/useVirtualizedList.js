import { useState, useEffect, useRef, useCallback } from 'react'

/**
 * Hook pour virtualiser une liste longue
 * Affiche seulement les éléments visibles + un buffer
 * 
 * @param {Array} items - Liste complète des éléments
 * @param {number} itemHeight - Hauteur estimée d'un élément (px)
 * @param {number} containerHeight - Hauteur du conteneur (px)
 * @param {number} overscan - Nombre d'éléments à rendre en plus (buffer)
 * @returns {object} { visibleItems, startIndex, endIndex, totalHeight, scrollToIndex }
 */
export function useVirtualizedList(items = [], itemHeight = 100, containerHeight = 600, overscan = 5) {
  const [scrollTop, setScrollTop] = useState(0)
  const containerRef = useRef(null)

  // Calculer les indices visibles
  const startIndex = Math.max(0, Math.floor(scrollTop / itemHeight) - overscan)
  const endIndex = Math.min(
    items.length - 1,
    Math.ceil((scrollTop + containerHeight) / itemHeight) + overscan
  )

  // Extraire les éléments visibles
  const visibleItems = items.slice(startIndex, endIndex + 1).map((item, index) => ({
    ...item,
    _virtualIndex: startIndex + index, // Index réel dans la liste complète
  }))

  // Hauteur totale de la liste
  const totalHeight = items.length * itemHeight

  // Offset pour les éléments invisibles avant
  const offsetY = startIndex * itemHeight

  // Handler de scroll
  const handleScroll = useCallback((e) => {
    setScrollTop(e.target.scrollTop)
  }, [])

  // Fonction pour scroller vers un index
  const scrollToIndex = useCallback((index) => {
    if (containerRef.current) {
      const targetScrollTop = index * itemHeight
      containerRef.current.scrollTop = targetScrollTop
      setScrollTop(targetScrollTop)
    }
  }, [itemHeight])

  // Mettre à jour le scroll quand le conteneur change
  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.addEventListener('scroll', handleScroll, { passive: true })
      return () => {
        if (containerRef.current) {
          containerRef.current.removeEventListener('scroll', handleScroll)
        }
      }
    }
  }, [handleScroll])

  return {
    visibleItems,
    startIndex,
    endIndex,
    totalHeight,
    offsetY,
    containerRef,
    scrollToIndex,
  }
}

