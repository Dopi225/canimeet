import { useState, useCallback, useRef, useEffect } from 'react'

/**
 * 🎨 UX POLISH : Hook pour animations de confirmation
 * Gère les animations légères pour likes, pass, participations, etc.
 * Utilise uniquement transform et opacity pour performance
 */
export function useConfirmationAnimation(options = {}) {
  const {
    duration = 400, // Durée de l'animation en ms
    onComplete
  } = options

  const [isAnimating, setIsAnimating] = useState(false)
  const [animationType, setAnimationType] = useState(null) // 'like' | 'pass' | 'success' | 'error'
  const timeoutRef = useRef(null)

  const triggerAnimation = useCallback((type) => {
    // Nettoyer le timeout précédent
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }

    setIsAnimating(true)
    setAnimationType(type)

    // Réinitialiser après l'animation
    timeoutRef.current = setTimeout(() => {
      setIsAnimating(false)
      setAnimationType(null)
      if (onComplete) {
        onComplete(type)
      }
    }, duration)
  }, [duration, onComplete])

  // Nettoyer au démontage
  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  return {
    isAnimating,
    animationType,
    triggerLike: () => triggerAnimation('like'),
    triggerPass: () => triggerAnimation('pass'),
    triggerSuccess: () => triggerAnimation('success'),
    triggerError: () => triggerAnimation('error'),
    triggerAnimation
  }
}

