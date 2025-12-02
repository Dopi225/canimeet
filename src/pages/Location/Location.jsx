import { useState, useEffect, lazy, Suspense } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { locationApi } from '@/services/api'
import { getCurrentLocationWithAddress, reverseGeocode } from '@/lib/geocoding'
import { requestLocationPermission, isGeolocationAvailable, checkLocationPermission } from '@/lib/leafletConfig'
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

  // Vérifier les permissions au chargement
  useEffect(() => {
    const checkPermissions = async () => {
      const permission = await checkLocationPermission()
      setLocationPermission(permission)
    }
    checkPermissions()
  }, [])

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
            console.error('Erreur lors du géocodage:', error)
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
    }
  }, [locationData])

  const updateMutation = useMutation({
    mutationFn: (data) => locationApi.updateLocation(data),
    onSuccess: () => {
      toast.success('Localisation mise à jour')
      queryClient.invalidateQueries({ queryKey: ['location'] })
      // Invalider aussi les matches potentiels car la localisation affecte le matching
      queryClient.invalidateQueries({ queryKey: ['potential-matches'] })
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
    },
  })

  const getCurrentLocation = async () => {
    try {
      setIsGettingLocation(true)
      
      // Vérifier d'abord si la géolocalisation est disponible
      if (!isGeolocationAvailable()) {
        throw new Error('La géolocalisation n\'est pas supportée par votre navigateur')
      }

      // Utiliser la fonction optimisée avec gestion d'erreurs
      const position = await requestLocationPermission()
      
      setIsGeocoding(true)
      
      // Récupérer l'adresse avec géocodage inverse
      const result = await getCurrentLocationWithAddress()
      
      setLocation({
        latitude: result.latitude || position.latitude,
        longitude: result.longitude || position.longitude,
        city: result.city || '',
        address: result.address || result.fullAddress || '',
      })
      
      setIsGettingLocation(false)
      setIsGeocoding(false)
      setShowMap(true) // Afficher la carte après récupération
      
      if (result.city) {
        toast.success(`Position détectée : ${result.city}`)
      } else {
        toast.success('Position GPS récupérée')
      }
    } catch (error) {
      setIsGettingLocation(false)
      setIsGeocoding(false)
      
      // Message d'erreur plus clair selon le type
      if (error.message.includes('Permission')) {
        toast.error(
          error.message + ' Vous pouvez saisir manuellement votre localisation.',
          { duration: 6000 }
        )
      } else {
        toast.error('Impossible de récupérer votre position: ' + error.message)
      }
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!location.latitude || !location.longitude) {
      toast.error('Veuillez récupérer votre position GPS ou renseigner les coordonnées')
      return
    }
    
    // Si l'adresse existe, afficher la modal de confirmation
    if (location.address || location.city) {
      setTempAddress(location.address || location.city)
      setShowAddressModal(true)
    } else {
      // Si pas d'adresse, enregistrer directement sans validation
      updateMutation.mutate({
        ...location,
        address_validated: false
      })
    }
  }

  const handleConfirmAddress = () => {
    updateMutation.mutate({
      ...location,
      address: tempAddress,
      address_validated: true
    })
    setShowAddressModal(false)
  }

  const handleSkipAddress = () => {
    updateMutation.mutate({
      ...location,
      address_validated: false
    })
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

              {isGeocoding && (
                <p className="geocoding-status">Recherche de l'adresse...</p>
              )}

              {location.latitude && location.longitude && (
                <div className="location-info">
                  <div className="form-group">
                    <label>Adresse complète</label>
                    <input
                      type="text"
                      value={location.address}
                      onChange={(e) => setLocation({ ...location, address: e.target.value })}
                      placeholder="Ex: 123 Rue de la Paix, 75001 Paris"
                      className="address-input"
                    />
                    <small>Vérifiez et modifiez si nécessaire votre adresse complète</small>
                  </div>
                  
                  <div className="form-group">
                    <label>Ville *</label>
                    <input
                      type="text"
                      value={location.city}
                      onChange={(e) => setLocation({ ...location, city: e.target.value })}
                      placeholder="ex: Paris"
                      required
                    />
                    <small>La ville est remplie automatiquement si détectée</small>
                  </div>

                  {/* Afficher la carte si la position est disponible */}
                  {showMap && (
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
              )}

              {/* Message d'aide pour les permissions */}
              {locationPermission && !locationPermission.granted && locationPermission.denied && (
                <div className="permission-help">
                  <p className="help-text">
                    ⚠️ La géolocalisation est désactivée. Activez-la dans les paramètres de votre navigateur pour utiliser la détection automatique.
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
                disabled={updateMutation.isPending || !location.latitude || !location.longitude}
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

