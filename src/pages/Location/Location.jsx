import { useState, useEffect, lazy, Suspense } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { locationApi } from '@/services/api'
import { getCurrentLocationWithAddress, reverseGeocode } from '@/lib/geocoding'
import { isGeolocationAvailable, checkLocationPermission } from '@/lib/leafletConfig'
import logger from '@/lib/logger.js'
import toast from 'react-hot-toast'
import './Location.scss'

// Lazy loading de la carte pour améliorer les performances
const LocationMap = lazy(() => import('./LocationMap'))

export default function Location() {
  const queryClient = useQueryClient()
  const [location, setLocation] = useState({ 
    latitude: null, 
    longitude: null, 
    city: '',
    address: ''
  })
  const [isGettingLocation, setIsGettingLocation] = useState(false)
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [locationPermission, setLocationPermission] = useState(null)
  const [showMap, setShowMap] = useState(false)
  const [showAddressModal, setShowAddressModal] = useState(false)
  const [tempAddress, setTempAddress] = useState('')

  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
  })

  // CORRECTION UX : Vérifier les permissions au chargement et informer l'utilisateur
  useEffect(() => {
    const checkPermissions = async () => {
      const permission = await checkLocationPermission()
      setLocationPermission(permission)
      
      // Si la permission n'a pas été accordée et qu'il n'y a pas de localisation, informer l'utilisateur
      if (permission && (permission.denied || permission.prompt)) {
        if (!locationData?.data?.latitude || !locationData?.data?.longitude) {
          // Le bouton "Utiliser ma position actuelle" redemandera automatiquement la permission
          // On peut afficher un message informatif si nécessaire
        }
      }
    }
    checkPermissions()
  }, [locationData])
 
  useEffect(() => {
    if (locationData?.data) {
      const loadAddress = async () => {
        if (locationData.data.latitude && locationData.data.longitude) {
          try {
            setIsGeocoding(true)
            const geocodeResult = await reverseGeocode(
              locationData.data.latitude,
              locationData.data.longitude
            )
            setLocation({
              latitude: locationData.data.latitude || null,
              longitude: locationData.data.longitude || null,
              city: locationData.data.city || geocodeResult.city || '',
              address: locationData.data.address || geocodeResult.address || '',
            })
          } catch (error) {
            logger.error('Erreur lors du géocodage:', error)
            setLocation({
              latitude: locationData.data.latitude || null,
              longitude: locationData.data.longitude || null,
              city: locationData.data.city || '',
              address: locationData.data.address || '',
            })
          } finally {
            setIsGeocoding(false)
          }
        } else {
          setLocation({
            latitude: locationData.data.latitude || null,
            longitude: locationData.data.longitude || null,
            city: locationData.data.city || '',
            address: locationData.data.address || '',
          })
        }
      }
      loadAddress()
    } else {
      // Si pas de localisation préenregistrée, réinitialiser le formulaire
      setLocation({
        latitude: null,
        longitude: null,
        city: '',
        address: ''
      })
    }
  }, [locationData])

  const updateMutation = useMutation({
    mutationFn: (data) => locationApi.updateLocation(data),
    onMutate: async (newLocation) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['location'] })
      
      // Snapshot des valeurs précédentes
      const previousLocation = queryClient.getQueryData(['location'])
      
      // CRITIQUE : Mise à jour optimiste IMMÉDIATE pour feedback instantané
      queryClient.setQueryData(['location'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...newLocation }
        }
      })
      
      // Mettre à jour aussi l'état local immédiatement
      setLocation(prev => ({ ...prev, ...newLocation }))
      
      return { previousLocation }
    },
    onSuccess: () => {
      toast.success('Localisation mise à jour', { duration: 2000 })
      // Invalider pour synchroniser avec le backend
      queryClient.invalidateQueries({ queryKey: ['location'], refetchType: 'active' })
      // Invalider aussi les matches potentiels car la localisation affecte le matching
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
    },
    onError: (error, variables, context) => {
      // Rollback en cas d'erreur
      if (context?.previousLocation) {
        queryClient.setQueryData(['location'], context.previousLocation)
        if (locationData?.data) {
          setLocation({
            latitude: locationData.data.latitude || null,
            longitude: locationData.data.longitude || null,
            city: locationData.data.city || '',
            address: locationData.data.address || '',
          })
        }
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })

  const getCurrentLocation = async () => {
    try {
      setIsGettingLocation(true)
      setIsGeocoding(true)
      
      // Vérifier d'abord si la géolocalisation est disponible
      if (!isGeolocationAvailable()) {
        throw new Error('La géolocalisation n\'est pas supportée par votre navigateur')
      }

      // CORRECTION UX : Vérifier les permissions avant de demander la position
      const permission = await checkLocationPermission()
      if (permission && permission.denied) {
        // Si la permission a été refusée, informer l'utilisateur qu'il doit l'activer dans les paramètres
        toast.error('Permission de géolocalisation refusée. Veuillez l\'activer dans les paramètres de votre navigateur, puis réessayez.', {
          duration: 8000,
        })
        setIsGettingLocation(false)
        setIsGeocoding(false)
        return
      }

      // Récupérer la position GPS et l'adresse en une seule fois
      // getCurrentLocationWithAddress() redemandera automatiquement la permission si nécessaire
      // getCurrentLocationWithAddress() fait déjà tout : GPS + géocodage inverse
      const result = await getCurrentLocationWithAddress()
      
      // Vérifier que nous avons au moins les coordonnées
      if (!result.latitude || !result.longitude) {
        throw new Error('Impossible de récupérer vos coordonnées GPS')
      }
      
      // Mettre à jour l'état avec les données récupérées
      setLocation({
        latitude: result.latitude,
        longitude: result.longitude,
        city: result.city || '',
        address: result.address || result.fullAddress || '',
      })
      
      // Afficher la carte après récupération
      setShowMap(true)
      
      // Afficher un message de succès
      if (result.city) {
        toast.success(`Position détectée : ${result.city}`)
      } else if (result.address) {
        toast.success(`Position détectée : ${result.address}`)
      } else {
        toast.success('Position GPS récupérée avec succès')
      }
      
      setIsGettingLocation(false)
      setIsGeocoding(false)
    } catch (error) {
      setIsGettingLocation(false)
      setIsGeocoding(false)
      
      // Message d'erreur plus clair selon le type
      let errorMessage = 'Impossible de récupérer votre position'
      
      if (error.message.includes('Permission') || error.message.includes('refusée')) {
        errorMessage = 'Permission de géolocalisation refusée. Vous pouvez saisir manuellement votre localisation.'
      } else if (error.message.includes('timeout') || error.message.includes('délai')) {
        errorMessage = 'Délai d\'attente dépassé. Vérifiez votre connexion GPS et réessayez.'
      } else if (error.message.includes('indisponible') || error.message.includes('GPS')) {
        errorMessage = 'Position GPS indisponible. Vérifiez que votre GPS est activé.'
      } else {
        errorMessage = error.message || errorMessage
      }
      
      toast.error(errorMessage, { duration: 6000 })
      logger.error('Erreur lors de la récupération de la localisation GPS:', error)
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    
    // Validation : au minimum, la ville doit être renseignée
    if (!location.city || !location.city.trim()) {
      toast.error('Veuillez renseigner au moins votre ville')
      return
    }
    
    // Préparer les données pour l'envoi
    // S'assurer que les valeurs numériques sont correctement formatées
    let finalLocation = {
      ...location,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city.trim(),
      address: location.address ? location.address.trim() : null,
    }
    
    // Si pas de coordonnées GPS mais qu'on a une ville, on peut quand même enregistrer
    // CRITIQUE : Ne pas envoyer 0,0 car le backend peut le rejeter comme invalide
    // Si on a une ville mais pas de GPS valide, on envoie null et le backend fera le géocodage
    if ((!finalLocation.latitude || !finalLocation.longitude || 
         finalLocation.latitude === 0 || finalLocation.longitude === 0) && finalLocation.city) {
      // Si on a une ville mais pas de GPS valide, on envoie null
      // Le backend fera un géocodage direct de la ville si nécessaire
      finalLocation.latitude = (finalLocation.latitude && finalLocation.latitude !== 0) 
        ? Number(finalLocation.latitude) 
        : null
      finalLocation.longitude = (finalLocation.longitude && finalLocation.longitude !== 0) 
        ? Number(finalLocation.longitude) 
        : null
      
      // Si on n'a vraiment aucune coordonnée, le backend nécessite quand même des valeurs
      // On utilisera des coordonnées par défaut (Paris) pour permettre l'enregistrement
      // Le backend pourra faire un géocodage direct de la ville
      if (!finalLocation.latitude || !finalLocation.longitude) {
        // Coordonnées par défaut (Paris) - le backend pourra les remplacer par géocodage
        finalLocation.latitude = 48.8566
        finalLocation.longitude = 2.3522
      }
      
      toast('Ville enregistrée. Les coordonnées GPS seront calculées automatiquement si possible.', {
        icon: 'ℹ️',
        duration: 4000,
      })
    } else if (!finalLocation.latitude || !finalLocation.longitude || 
               finalLocation.latitude === 0 || finalLocation.longitude === 0) {
      // Si pas de GPS valide et pas de ville, on ne peut pas enregistrer
      toast.error('Veuillez récupérer votre position GPS ou renseigner au moins votre ville')
      return
    }
    
    // Validation finale : s'assurer que les coordonnées sont dans les plages valides
    if (finalLocation.latitude < -90 || finalLocation.latitude > 90) {
      toast.error('La latitude doit être entre -90 et 90')
      return
    }
    if (finalLocation.longitude < -180 || finalLocation.longitude > 180) {
      toast.error('La longitude doit être entre -180 et 180')
      return
    }
    
    // Si l'adresse existe, afficher la modal de confirmation
    if (finalLocation.address || finalLocation.city) {
      setTempAddress(finalLocation.address || finalLocation.city)
      setShowAddressModal(true)
    } else {
      // Si pas d'adresse, enregistrer directement sans validation
      updateMutation.mutate({
        ...finalLocation,
        address_validated: false
      })
    }
  }

  const handleConfirmAddress = () => {
    // Préparer les données avec validation
    const dataToSend = {
      ...location,
      address: tempAddress,
      address_validated: true,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city ? location.city.trim() : null,
    }
    
    // Validation des coordonnées avant envoi
    if (dataToSend.latitude !== null && (dataToSend.latitude < -90 || dataToSend.latitude > 90)) {
      toast.error('La latitude doit être entre -90 et 90')
      return
    }
    if (dataToSend.longitude !== null && (dataToSend.longitude < -180 || dataToSend.longitude > 180)) {
      toast.error('La longitude doit être entre -180 et 180')
      return
    }
    
    // Si pas de coordonnées valides mais qu'on a une ville, utiliser des coordonnées par défaut
    if ((!dataToSend.latitude || dataToSend.latitude === 0) && dataToSend.city) {
      dataToSend.latitude = 48.8566 // Paris par défaut
    }
    if ((!dataToSend.longitude || dataToSend.longitude === 0) && dataToSend.city) {
      dataToSend.longitude = 2.3522 // Paris par défaut
    }
    
    updateMutation.mutate(dataToSend)
    setShowAddressModal(false)
  }

  const handleSkipAddress = () => {
    // Préparer les données avec validation
    const dataToSend = {
      ...location,
      address_validated: false,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city ? location.city.trim() : null,
    }
    
    // Validation des coordonnées avant envoi
    if (dataToSend.latitude !== null && (dataToSend.latitude < -90 || dataToSend.latitude > 90)) {
      toast.error('La latitude doit être entre -90 et 90')
      return
    }
    if (dataToSend.longitude !== null && (dataToSend.longitude < -180 || dataToSend.longitude > 180)) {
      toast.error('La longitude doit être entre -180 et 180')
      return
    }
    
    // Si pas de coordonnées valides mais qu'on a une ville, utiliser des coordonnées par défaut
    if ((!dataToSend.latitude || dataToSend.latitude === 0) && dataToSend.city) {
      dataToSend.latitude = 48.8566 // Paris par défaut
    }
    if ((!dataToSend.longitude || dataToSend.longitude === 0) && dataToSend.city) {
      dataToSend.longitude = 2.3522 // Paris par défaut
    }
    
    updateMutation.mutate(dataToSend)
    setShowAddressModal(false)
  }

  return (
    <div className="location-page">
      <div className="container">
        <h1>Ma localisation</h1>
        <p className="description">
          Partagez votre localisation pour améliorer le matching et trouver des animaux proches de vous.
        </p>

        <div className="card">
          <form onSubmit={handleSubmit} className="location-form">
            <div className="location-section">
              <h3>Localisation</h3>
              <button
                type="button"
                onClick={getCurrentLocation}
                className="btn btn-primary"
                disabled={isGettingLocation || isGeocoding}
              >
                {isGettingLocation || isGeocoding 
                  ? 'Récupération de votre position...' 
                  : '📍 Utiliser ma position actuelle'}
              </button>

              {(isGettingLocation || isGeocoding) && (
                <div className="geocoding-status">
                  {isGettingLocation && !isGeocoding && (
                    <p>📍 Récupération de votre position GPS...</p>
                  )}
                  {isGeocoding && (
                    <p>🔍 Recherche de l'adresse correspondante...</p>
                  )}
                </div>
              )}

              <div className="location-info">
                <div className="form-group">
                  <label>Ville *</label>
                  <input
                    type="text"
                    value={location.city}
                    onChange={(e) => setLocation({ ...location, city: e.target.value })}
                    placeholder="ex: Paris"
                    required
                  />
                  <small>Indiquez votre ville. La ville sera remplie automatiquement si vous utilisez la détection GPS.</small>
                </div>
                
                <div className="form-group">
                  <label>Adresse complète</label>
                  <input
                    type="text"
                    value={location.address}
                    onChange={(e) => setLocation({ ...location, address: e.target.value })}
                    placeholder="Ex: 123 Rue de la Paix, 75001 Paris"
                    className="address-input"
                  />
                  <small>Optionnel : Vérifiez et modifiez si nécessaire votre adresse complète</small>
                </div>

                {/* Afficher la carte si la position est disponible */}
                {showMap && location.latitude && location.longitude && (
                  <div className="location-map-container">
                    <Suspense fallback={<div className="map-loading">Chargement de la carte...</div>}>
                      <LocationMap
                        latitude={location.latitude}
                        longitude={location.longitude}
                        city={location.city}
                      />
                    </Suspense>
                  </div>
                )}
              </div>

              {/* CORRECTION UX : Message d'aide pour les permissions - afficher aussi si prompt */}
              {locationPermission && !locationPermission.granted && (locationPermission.denied || locationPermission.prompt) && (
                <div className="permission-help">
                  <p className="help-text">
                    {locationPermission.denied ? (
                      <>⚠️ La géolocalisation est désactivée. Activez-la dans les paramètres de votre navigateur, puis cliquez à nouveau sur "Utiliser ma position actuelle".</>
                    ) : (
                      <>📍 Cliquez sur "Utiliser ma position actuelle" pour autoriser la géolocalisation.</>
                    )}
                  </p>
                  <p className="help-text-small">
                    Vous pouvez toujours saisir manuellement votre ville ci-dessus.
                  </p>
                </div>
              )}
            </div>

            <div className="form-actions">
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending || !location.city || !location.city.trim()}
              >
                {updateMutation.isPending ? 'Enregistrement...' : 'Enregistrer la localisation'}
              </button>
            </div>
          </form>

          {locationData?.data && (
            <div className="current-location">
              <h3>Localisation actuelle</h3>
              {locationData.data.address && (
                <p>
                  <strong>Adresse:</strong> {locationData.data.address}
                  {locationData.data.address_validated && (
                    <span className="validation-badge">✓ Validée</span>
                  )}
                </p>
              )}
              {locationData.data.city && (
                <p>
                  <strong>Ville:</strong> {locationData.data.city}
                </p>
              )}
              {!locationData.data.address_validated && (
                <p className="validation-warning">
                  ⚠️ Votre adresse n'est pas encore validée. Validez-la pour voir les activités filtrées par proximité.
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal de confirmation d'adresse */}
      {showAddressModal && (
        <div className="address-modal-overlay" onClick={() => setShowAddressModal(false)}>
          <div className="address-modal" onClick={(e) => e.stopPropagation()}>
            <div className="address-modal-header">
              <h3>📍 Confirmez votre adresse</h3>
              <button 
                className="address-modal-close"
                onClick={() => setShowAddressModal(false)}
                aria-label="Fermer"
              >
                ✕
              </button>
            </div>
            <div className="address-modal-content">
              <p className="address-modal-description">
                Veuillez vérifier et confirmer votre adresse. Cette information sera utilisée pour afficher les activités proches de vous.
              </p>
              <div className="form-group">
                <label>Adresse complète *</label>
                <input
                  type="text"
                  value={tempAddress}
                  onChange={(e) => setTempAddress(e.target.value)}
                  placeholder="Ex: 123 Rue de la Paix, 75001 Paris"
                  className="address-input"
                  required
                />
              </div>
              <div className="address-modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={handleSkipAddress}
                >
                  Passer cette étape
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={handleConfirmAddress}
                  disabled={!tempAddress.trim()}
                >
                  Confirmer et enregistrer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

