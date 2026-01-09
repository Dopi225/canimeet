import { useCallback, useRef } from 'react'

/**
 * 🔥 PHASE 1.4 : Hook personnalisé pour gérer les bounds de la carte
 * Découpage de LiveMap pour améliorer la maintenabilité
 */
export function useMapBounds({ onBoundsChange, onZoomChange }) {
  const boundsTimeoutRef = useRef(null)
  const zoomTimeoutRef = useRef(null)

  const handleBoundsChange = useCallback((newBounds, newZoom) => {
    // Valider les bounds avant de les utiliser
    if (!newBounds || 
        typeof newBounds.north !== 'number' || typeof newBounds.south !== 'number' ||
        typeof newBounds.east !== 'number' || typeof newBounds.west !== 'number' ||
        isNaN(newBounds.north) || isNaN(newBounds.south) ||
        isNaN(newBounds.east) || isNaN(newBounds.west) ||
        newBounds.north <= newBounds.south || newBounds.east <= newBounds.west) {
      return
    }
    
    // Annuler le timeout précédent
    if (boundsTimeoutRef.current) {
      clearTimeout(boundsTimeoutRef.current)
    }
    
    // Debounce à 500ms pour réduire les requêtes API
    boundsTimeoutRef.current = setTimeout(() => {
      onBoundsChange(newBounds)
      if (onZoomChange && newZoom !== undefined) {
        onZoomChange(newZoom)
      }
    }, 500)
  }, [onBoundsChange, onZoomChange])

  const handleZoomChange = useCallback((newZoom) => {
    // Annuler le timeout précédent
    if (zoomTimeoutRef.current) {
      clearTimeout(zoomTimeoutRef.current)
    }
    
    // Debounce pour éviter trop de recalculs
    zoomTimeoutRef.current = setTimeout(() => {
      onZoomChange(newZoom)
    }, 300)
  }, [onZoomChange])

  return {
    handleBoundsChange,
    handleZoomChange,
  }
}

