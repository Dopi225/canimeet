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
              address: geocodeResult.address || '',
            })
          } catch (error) {
            console.error('Erreur lors du géocodage:', error)
            setLocation({
              latitude: locationData.data.latitude || null,
              longitude: locationData.data.longitude || null,
              city: locationData.data.city || '',
              address: '',
            })
          } finally {
            setIsGeocoding(false)
          }
        } else {
          setLocation({
            latitude: locationData.data.latitude || null,
            longitude: locationData.data.longitude || null,
            city: locationData.data.city || '',
            address: '',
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
    updateMutation.mutate(location)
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
                  {location.address && (
                    <div className="form-group">
                      <label>Adresse</label>
                      <input
                        type="text"
                        value={location.address}
                        readOnly
                        className="readonly-input"
                        placeholder="Adresse détectée automatiquement"
                      />
                    </div>
                  )}
                  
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
              {location.address && (
                <p>
                  <strong>Adresse:</strong> {location.address}
                </p>
              )}
              {locationData.data.city && (
                <p>
                  <strong>Ville:</strong> {locationData.data.city}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

