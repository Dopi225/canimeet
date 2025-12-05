import { useState, useRef, useEffect, useCallback } from 'react'

/**
 * Hook pour gérer les loaders intelligents
 * 
 * Règles :
 * - Loader masqué si < 400ms (pas visible)
 * - Loader visible uniquement si > 400ms
 * - Pas de glitch, pas d'ancien contenu affiché
 */
export function useSmartLoader(initialState = false) {
  const [isLoading, setIsLoading] = useState(initialState)
  const [showLoader, setShowLoader] = useState(false)
  const startTimeRef = useRef(null)
  const timeoutRef = useRef(null)
  const MIN_DISPLAY_TIME = 250 // 250ms minimum avant d'afficher le loader (200-300ms pour instantanéité)

  // CRITIQUE : Utiliser une ref pour isLoading pour éviter les dépendances instables
  const isLoadingRef = useRef(initialState)
  
  // Synchroniser la ref avec l'état
  useEffect(() => {
    isLoadingRef.current = isLoading
  }, [isLoading])

  const startLoading = useCallback(() => {
    setIsLoading(true)
    isLoadingRef.current = true
    startTimeRef.current = Date.now()
    
    // Programmer l'affichage du loader après 250ms (200-300ms pour instantanéité)
    timeoutRef.current = setTimeout(() => {
      const elapsed = Date.now() - (startTimeRef.current || 0)
      // Utiliser la ref au lieu de l'état pour éviter les dépendances
      if (elapsed >= MIN_DISPLAY_TIME && isLoadingRef.current) {
        setShowLoader(true)
      }
    }, MIN_DISPLAY_TIME)
  }, []) // Plus de dépendance sur isLoading

  const stopLoading = useCallback(() => {
    setIsLoading(false)
    setShowLoader(false)
    startTimeRef.current = null
    
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
      timeoutRef.current = null
    }
  }, [])

  // Nettoyer au démontage
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  return {
    isLoading,
    showLoader,
    startLoading,
    stopLoading,
  }
}

/**
 * Hook pour gérer un loader avec une durée minimale
 * Utile pour éviter les flashs trop rapides
 */
export function useMinDurationLoader(initialState = false, minDuration = 300) {
  const [isLoading, setIsLoading] = useState(initialState)
  const startTimeRef = useRef(null)

  const startLoading = useCallback(() => {
    setIsLoading(true)
    startTimeRef.current = Date.now()
  }, [])

  const stopLoading = useCallback(() => {
    const elapsed = Date.now() - (startTimeRef.current || 0)
    const remaining = Math.max(0, minDuration - elapsed)
    
    if (remaining > 0) {
      setTimeout(() => {
        setIsLoading(false)
        startTimeRef.current = null
      }, remaining)
    } else {
      setIsLoading(false)
      startTimeRef.current = null
    }
  }, [minDuration])

  return {
    isLoading,
    startLoading,
    stopLoading,
  }
}

