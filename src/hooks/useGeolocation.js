import { useState, useCallback, useEffect } from 'react'
import logger from '@/lib/logger'
import { useGpsStore } from '@/store/gpsStore'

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

  // 🔥 AUDIT 2025 : Utiliser le store GPS centralisé 
  const { 
    permissionStatus, 
    checkPermission: checkPermissionStore, 
    setPermissionStatus, 
    setLastPosition, 
    setError: setErrorStore 
  } = useGpsStore()

  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [position, setPosition] = useState(null)

  // 🔥 AUDIT 2025 : Vérifier les permissions au montage si nécessaire
  useEffect(() => {
    if (permissionStatus === 'unknown') {
      checkPermissionStore()
    }
  }, [permissionStatus, checkPermissionStore])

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
   * 🔥 AUDIT 2025 : Vérifie les permissions GPS avant de demander la position
   * Utilise le store centralisé
   */
  const checkPermission = useCallback(async () => {
    const status = await checkPermissionStore()
    return {
      status,
      canAsk: status === 'prompt' || status === 'unknown'
    }
  }, [checkPermissionStore])

  /**
   * Récupère la position GPS actuelle
   * 🔥 AUDIT 2025 : Vérifie les permissions avant de demander
   */
  const getCurrentPosition = useCallback(async () => {
    if (!navigator.geolocation) {
      const errorMsg = 'La géolocalisation n\'est pas supportée par votre navigateur'
      setError(errorMsg)
      if (onError) onError(new Error(errorMsg))
      return null
    }

    // 🔥 AUDIT 2025 : Vérifier les permissions avant de demander (utilise le store)
    const permission = await checkPermission()
    if (permission.status === 'denied') {
      const errorMsg = 'Permission de géolocalisation refusée définitivement. Activez-la dans les paramètres de votre navigateur (icône cadenas dans la barre d\'adresse) ou utilisez votre ville manuellement.'
      setError(errorMsg)
      setErrorStore(errorMsg)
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

      // 🔥 AUDIT 2025 : Mettre à jour le store GPS
      setLastPosition(coords)
      setPermissionStatus('available')
      setError(null)
      setErrorStore(null)
      
      setPosition(coords)
      if (onSuccess) onSuccess(coords)
      return coords
    } catch (err) {
      let errorMessage = 'Impossible de récupérer votre position GPS'
      
      // 🔥 AUDIT 2025 : Messages d'erreur plus clairs avec solutions proposées et codes d'erreur détaillés
      if (err.code === 1) {
        // Permission refusée
        errorMessage = 'Permission de géolocalisation refusée. Activez-la dans les paramètres de votre navigateur (icône cadenas dans la barre d\'adresse) ou utilisez votre ville manuellement.'
      } else if (err.code === 2) {
        // Position indisponible
        errorMessage = 'Position GPS indisponible. Vérifiez que votre GPS est activé et que vous êtes dans une zone avec bonne réception. Vous pouvez aussi utiliser votre ville manuellement.'
      } else if (err.code === 3) {
        // Timeout
        errorMessage = 'Timeout : La récupération de la position a pris trop de temps. Vérifiez votre connexion GPS et réessayez, ou utilisez votre ville manuellement.'
      } else if (err.message) {
        errorMessage = err.message 
      }
      
      // 🔥 AUDIT 2025 : Enrichir l'erreur avec des informations utiles
      const enrichedError = new Error(errorMessage)
      enrichedError.code = err.code
      enrichedError.originalError = err
      enrichedError.canRetry = err.code !== 1 // Ne pas retry si permission refusée
      enrichedError.suggestedAction = err.code === 1 ? 'open_settings' : err.code === 3 ? 'retry' : 'use_city'

      // 🔥 AUDIT 2025 : Mettre à jour le store GPS avec l'erreur
      if (err.code === 1) {
        setPermissionStatus('denied')
      }
      setErrorStore(errorMessage)
      
      logger.warn('[useGeolocation] Erreur GPS:', err)
      setError(errorMessage)
      if (onError) onError(enrichedError || new Error(errorMessage))
      return null
    } finally {
      setIsLoading(false)
    }
  }, [timeout, enableHighAccuracy, maximumAge, validateCoordinates, onError, onSuccess, checkPermission, setErrorStore, setLastPosition, setPermissionStatus])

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
    checkPermission, // 🔥 AUDIT 2025 : Exposer la fonction de vérification des permissions
  }
}

