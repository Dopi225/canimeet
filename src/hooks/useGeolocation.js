import { useState, useCallback } from 'react'
import logger from '@/lib/logger'

/**
 * Hook réutilisable pour gérer la géolocalisation GPS
 * 
 * ✅ FIX : Centralise la logique GPS avec :
 * - Validation des coordonnées
 * - Gestion d'erreur robuste
 * - Timeout configurable
 * - Feedback utilisateur
 */
export function useGeolocation(options = {}) {
  const {
    timeout = 10000, // 10s par défaut
    enableHighAccuracy = true,
    maximumAge = 60000, // 1 minute de cache
    onError = null,
    onSuccess = null,
  } = options

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [position, setPosition] = useState(null)

  /**
   * Valide les coordonnées GPS
   */
  const validateCoordinates = useCallback((lat, lon) => {
    if (lat === null || lon === null || lat === undefined || lon === undefined) {
      return { valid: false, error: 'Coordonnées manquantes' }
    }

    const latitude = Number(lat)
    const longitude = Number(lon)

    if (isNaN(latitude) || isNaN(longitude)) {
      return { valid: false, error: 'Coordonnées invalides (NaN)' }
    }

    if (latitude < -90 || latitude > 90) {
      return { valid: false, error: 'Latitude doit être entre -90 et 90' }
    }

    if (longitude < -180 || longitude > 180) {
      return { valid: false, error: 'Longitude doit être entre -180 et 180' }
    }

    return { valid: true, latitude, longitude }
  }, [])

  /**
   * Récupère la position GPS actuelle
   */
  const getCurrentPosition = useCallback(async () => {
    if (!navigator.geolocation) {
      const errorMsg = 'La géolocalisation n\'est pas supportée par votre navigateur'
      setError(errorMsg)
      if (onError) onError(new Error(errorMsg))
      return null
    }

    setIsLoading(true)
    setError(null)

    try {
      const position = await new Promise((resolve, reject) => {
        // Timeout pour éviter que ça bloque indéfiniment
        const timeoutId = setTimeout(() => {
          reject(new Error('Timeout : La récupération de la position GPS a pris trop de temps'))
        }, timeout)

        navigator.geolocation.getCurrentPosition(
          (pos) => {
            clearTimeout(timeoutId)
            resolve(pos)
          },
          (err) => {
            clearTimeout(timeoutId)
            reject(err)
          },
          {
            enableHighAccuracy,
            maximumAge,
            timeout: timeout - 1000, // Laisse un peu de marge pour le timeout JS
          }
        )
      })

      // Valider les coordonnées
      const lat = position.coords.latitude
      const lon = position.coords.longitude
      const validation = validateCoordinates(lat, lon)

      if (!validation.valid) {
        throw new Error(validation.error)
      }

      const coords = {
        latitude: validation.latitude,
        longitude: validation.longitude,
        accuracy: position.coords.accuracy || null,
        timestamp: position.timestamp || Date.now(),
      }

      setPosition(coords)
      if (onSuccess) onSuccess(coords)
      return coords
    } catch (err) {
      let errorMessage = 'Impossible de récupérer votre position GPS'
      
      // Messages d'erreur plus clairs selon le type d'erreur
      if (err.code === 1) {
        errorMessage = 'Permission de géolocalisation refusée. Activez-la dans les paramètres de votre navigateur.'
      } else if (err.code === 2) {
        errorMessage = 'Position GPS indisponible. Vérifiez votre connexion et réessayez.'
      } else if (err.code === 3) {
        errorMessage = 'Timeout : La récupération de la position a pris trop de temps.'
      } else if (err.message) {
        errorMessage = err.message
      }

      logger.warn('[useGeolocation] Erreur GPS:', err)
      setError(errorMessage)
      if (onError) onError(new Error(errorMessage))
      return null
    } finally {
      setIsLoading(false)
    }
  }, [timeout, enableHighAccuracy, maximumAge, validateCoordinates, onError, onSuccess])

  /**
   * Réinitialise l'état
   */
  const reset = useCallback(() => {
    setError(null)
    setPosition(null)
    setIsLoading(false)
  }, [])

  return {
    getCurrentPosition,
    isLoading,
    error,
    position,
    reset,
    validateCoordinates,
  }
}

