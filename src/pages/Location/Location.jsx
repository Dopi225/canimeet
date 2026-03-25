import { useState, useEffect, lazy, Suspense, useMemo, useRef } from 'react'
import { useLocation as useRouteLocation } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getCurrentLocationWithAddress, reverseGeocode, geocodeCity, suggestCities } from '@/lib/geocoding'
import { isGeolocationAvailable, checkLocationPermission } from '@/lib/leafletConfig'
import logger from '@/lib/logger.js'
import { debounce } from '@/lib/utils.js'
import toast from 'react-hot-toast'
import './Location.scss'

// Lazy loading de la carte pour améliorer les performances
const LocationMap = lazy(() => import('./LocationMap'))

export default function Location() {
  const routeLocation = useRouteLocation()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const locationQueryKey = useMemo(() => ['location', user?.id], [user?.id])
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
  const [citySuggestions, setCitySuggestions] = useState([])
  const [isSuggestingCity, setIsSuggestingCity] = useState(false)
  const isMountedRef = useRef(true)

  const debouncedCitySuggest = useMemo(
    () =>
      debounce(async (value) => {
        const trimmed = value?.trim()
        if (!trimmed || trimmed.length < 2) {
          if (isMountedRef.current) {
            setCitySuggestions([])
            setIsSuggestingCity(false)
          }
          return
        }
        if (isMountedRef.current) setIsSuggestingCity(true)
        const results = await suggestCities(trimmed, 'FR', 6)
        if (!isMountedRef.current) return
        setCitySuggestions(results)
        setIsSuggestingCity(false)
      }, 300),
    []
  )

  useEffect(() => {
    isMountedRef.current = true
    return () => { isMountedRef.current = false }
  }, [])

  // IMPORTANT : remettre à zéro le formulaire et le cache quand l'utilisateur change
  useEffect(() => {
    // Réinitialiser complètement l'état local
    setLocation({
      latitude: null,
      longitude: null,
      city: '',
      address: '',
    })
    // Supprimer toute ancienne localisation mise en cache (ancien compte sur le même appareil)
    queryClient.removeQueries({ queryKey: ['location'], exact: false })
  }, [user?.id, queryClient])

  const { data: locationData } = useQuery({
    queryKey: locationQueryKey,
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000, // 5 min : éviter qu’un refetch (GET /location en cache serveur) écrase la ville qu’on vient de sauvegarder
    refetchOnMount: false,
    refetchOnWindowFocus: false,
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

  // Localisation : synchro directe serveur, visible partout, persistante (cache RQ + localStorage) → mise à jour immédiate partout (Matching, Onboarding, etc.)
  // Pas de double saisie ni d’attente : cache mis à jour en onMutate + onSuccess, tout l’app utilise ['location', user?.id]
  const updateMutation = useMutation({
    mutationFn: (data) => locationApi.updateLocation(data),
    onSuccess: (response) => {
      // La réponse serveur contient déjà la localisation complète et normalisée (DB = vérité)
      const locationFromApi = response?.data ?? response
      
      if (locationFromApi && typeof locationFromApi === 'object') {
        // Mettre à jour immédiatement le cache React Query avec la réponse serveur
        queryClient.setQueryData(locationQueryKey, { success: true, data: locationFromApi })
        
        // Mettre à jour l'état local pour l'affichage du formulaire
        setLocation({
          latitude: locationFromApi.latitude || null,
          longitude: locationFromApi.longitude || null,
          city: locationFromApi.city || '',
          address: locationFromApi.address || '',
        })
      }
      
      toast.success('Localisation mise à jour', { duration: 2000 })
      
      // Invalider les queries qui dépendent de la localisation pour refetch immédiat
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['potential-matches'], refetchType: 'active', exact: false })
      queryClient.invalidateQueries({ queryKey: ['activities'], refetchType: 'active', exact: false })
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour', {
        duration: 4000,
      })
    },
  })

  const getCurrentLocation = async () => {
    try {
      setIsGettingLocation(true)
      setIsGeocoding(true)
      
      // Vérifier d'abord si la géolocalisation est disponible
      if (!isGeolocationAvailable()) {
        throw new Error('La geolocalisation n\'est pas prise en charge par ton navigateur')
      }

      // CORRECTION UX : Vérifier les permissions avant de demander la position
      const permission = await checkLocationPermission()
      if (permission && permission.denied) {
        // Si la permission a été refusée, informer l'utilisateur qu'il doit l'activer dans les paramètres
        toast.error('Permission de localisation refusee. Tu peux saisir ta ville manuellement.', {
          duration: 8000,
        })
        setIsGettingLocation(false)
        setIsGeocoding(false)
        return
      }

      // Récupérer la position et l'adresse en une seule fois (optionnel)
      // getCurrentLocationWithAddress() redemandera automatiquement la permission si nécessaire
      // getCurrentLocationWithAddress() fait déjà tout : GPS + géocodage inverse
      const result = await getCurrentLocationWithAddress()
      
      // Vérifier que nous avons au moins les coordonnées
      if (!result.latitude || !result.longitude) {
        throw new Error('Impossible de recuperer tes coordonnees GPS')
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
        toast.success('Position récupérée avec succès')
      }
      
      setIsGettingLocation(false)
      setIsGeocoding(false)
    } catch (error) {
      setIsGettingLocation(false)
      setIsGeocoding(false)
      
      // Message d'erreur plus clair selon le type
      let errorMessage = 'Impossible de recuperer ta position'
      
      if (error.message.includes('Permission') || error.message.includes('refusée')) {
        errorMessage = 'Permission de localisation refusee. Tu peux saisir ta ville manuellement.'
      } else if (error.message.includes('timeout') || error.message.includes('délai')) {
        errorMessage = 'Delai d\'attente depasse. Verifie ta connexion GPS et reessaie.'
      } else if (error.message.includes('indisponible') || error.message.includes('GPS')) {
        errorMessage = 'Position indisponible. Tu peux saisir ta ville manuellement.'
      } else {
        errorMessage = error.message || errorMessage
      }
      
      toast.error(errorMessage, { duration: 6000 })
      logger.error('Erreur lors de la récupération de la localisation GPS:', error)
    }
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    
    // Validation : au minimum, la ville doit être renseignée
    if (!location.city || !location.city.trim()) {
      toast.error('Renseigne au moins ta ville')
      return
    }
    
    // 🔥 OBLIGATOIRE : Géocoder automatiquement la ville/adresse pour obtenir les coordonnées
    let finalLocation = {
      ...location,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city.trim(),
      address: location.address ? location.address.trim() : null,
    }
    
    // Si pas de coordonnées GPS mais qu'on a une ville ou une adresse, géocoder automatiquement
    if ((!finalLocation.latitude || !finalLocation.longitude || 
         finalLocation.latitude === 0 || finalLocation.longitude === 0)) {
      
      // Priorité 1 : Géocoder l'adresse si disponible (plus précis)
      if (finalLocation.address && finalLocation.address.trim() !== '') {
        try {
          setIsGeocoding(true)
          toast.loading('Géocodage de l\'adresse...', { id: 'geocoding' })
          const coords = await geocodeCity(finalLocation.address, 'FR')
          if (coords && coords.latitude && coords.longitude) {
            finalLocation.latitude = Number(coords.latitude)
            finalLocation.longitude = Number(coords.longitude)
            toast.success('Adresse géocodée avec succès', { id: 'geocoding' })
            logger.info('[Location] Adresse géocodée:', { address: finalLocation.address, lat: finalLocation.latitude, lon: finalLocation.longitude })
          }
        } catch (error) {
          logger.warn('[Location] Erreur géocodage adresse, tentative avec la ville:', error)
          toast.dismiss('geocoding')
          // Si l'adresse échoue, essayer avec la ville
          if (finalLocation.city && finalLocation.city.trim() !== '') {
            try {
              setIsGeocoding(true)
              toast.loading('Géocodage de la ville...', { id: 'geocoding' })
              const coords = await geocodeCity(finalLocation.city, 'FR')
              if (coords && coords.latitude && coords.longitude) {
                finalLocation.latitude = Number(coords.latitude)
                finalLocation.longitude = Number(coords.longitude)
                toast.success('Ville géocodée avec succès', { id: 'geocoding' })
                logger.info('[Location] Ville géocodée:', { city: finalLocation.city, lat: finalLocation.latitude, lon: finalLocation.longitude })
              }
            } catch (cityError) {
              logger.error('[Location] Erreur géocodage ville:', cityError)
              toast.error('Impossible de géocoder la ville. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding', duration: 5000 })
              finalLocation.latitude = null
              finalLocation.longitude = null
            }
          } else {
            toast.error('Impossible de géocoder l\'adresse. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding', duration: 5000 })
            finalLocation.latitude = null
            finalLocation.longitude = null
          }
        } finally {
          setIsGeocoding(false)
        }
      }
      // Priorité 2 : Géocoder la ville si pas d'adresse ou si l'adresse n'a pas pu être géocodée
      else if (finalLocation.city && finalLocation.city.trim() !== '' && 
               (!finalLocation.latitude || !finalLocation.longitude)) {
        try {
          setIsGeocoding(true)
          toast.loading('Géocodage de la ville...', { id: 'geocoding' })
          const coords = await geocodeCity(finalLocation.city, 'FR')
          if (coords && coords.latitude && coords.longitude) {
            finalLocation.latitude = Number(coords.latitude)
            finalLocation.longitude = Number(coords.longitude)
            toast.success('Ville géocodée avec succès', { id: 'geocoding' })
            logger.info('[Location] Ville géocodée:', { city: finalLocation.city, lat: finalLocation.latitude, lon: finalLocation.longitude })
          }
        } catch (error) {
          logger.error('[Location] Erreur géocodage ville:', error)
          toast.error('Impossible de géocoder la ville. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding', duration: 5000 })
          finalLocation.latitude = null
          finalLocation.longitude = null
        } finally {
          setIsGeocoding(false)
        }
      }
    }
    
    // Validation finale : s'assurer que les coordonnées (si présentes) sont dans les plages valides
    if (finalLocation.latitude !== null && (finalLocation.latitude < -90 || finalLocation.latitude > 90)) {
      toast.error('La latitude doit être entre -90 et 90')
      return
    }
    if (finalLocation.longitude !== null && (finalLocation.longitude < -180 || finalLocation.longitude > 180)) {
      toast.error('La longitude doit être entre -180 et 180')
      return
    }
    
    // Si l'adresse existe, afficher la modal de confirmation
    if (finalLocation.address || finalLocation.city) {
      setTempAddress(finalLocation.address || finalLocation.city)
      setShowAddressModal(true)
      // Sauvegarder temporairement la localisation avec coordonnées pour la modal
      setLocation(prev => ({ ...prev, latitude: finalLocation.latitude, longitude: finalLocation.longitude }))
    } else {
      // Si pas d'adresse, enregistrer directement sans validation
      updateMutation.mutate({
        ...finalLocation,
        address_validated: false
      })
    }
  }

  const handleConfirmAddress = async () => {
    // Préparer les données avec validation
    let dataToSend = {
      ...location,
      address: tempAddress,
      address_validated: true,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city ? location.city.trim() : null,
    }
    
    // 🔥 OBLIGATOIRE : Si pas de coordonnées, géocoder l'adresse ou la ville
    if ((!dataToSend.latitude || !dataToSend.longitude || 
         dataToSend.latitude === 0 || dataToSend.longitude === 0)) {
      
      // Priorité 1 : Géocoder l'adresse si disponible
      if (dataToSend.address && dataToSend.address.trim() !== '') {
        try {
          setIsGeocoding(true)
          toast.loading('Géocodage de l\'adresse...', { id: 'geocoding-confirm' })
          const coords = await geocodeCity(dataToSend.address, 'FR')
          if (coords && coords.latitude && coords.longitude) {
            dataToSend.latitude = Number(coords.latitude)
            dataToSend.longitude = Number(coords.longitude)
            toast.success('Adresse géocodée avec succès', { id: 'geocoding-confirm' })
            logger.info('[Location] Adresse géocodée (confirmation):', { address: dataToSend.address, lat: dataToSend.latitude, lon: dataToSend.longitude })
          }
        } catch (error) {
          logger.warn('[Location] Erreur géocodage adresse (confirmation), tentative avec la ville:', error)
          toast.dismiss('geocoding-confirm')
          // Si l'adresse échoue, essayer avec la ville
          if (dataToSend.city && dataToSend.city.trim() !== '') {
            try {
              setIsGeocoding(true)
              toast.loading('Géocodage de la ville...', { id: 'geocoding-confirm' })
              const coords = await geocodeCity(dataToSend.city, 'FR')
              if (coords && coords.latitude && coords.longitude) {
                dataToSend.latitude = Number(coords.latitude)
                dataToSend.longitude = Number(coords.longitude)
                toast.success('Ville géocodée avec succès', { id: 'geocoding-confirm' })
                logger.info('[Location] Ville géocodée (confirmation):', { city: dataToSend.city, lat: dataToSend.latitude, lon: dataToSend.longitude })
              }
            } catch (cityError) {
              logger.error('[Location] Erreur géocodage ville (confirmation):', cityError)
              toast.error('Impossible de géocoder. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding-confirm', duration: 5000 })
              dataToSend.latitude = null
              dataToSend.longitude = null
            }
          } else {
            toast.error('Impossible de géocoder l\'adresse. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding-confirm', duration: 5000 })
            dataToSend.latitude = null
            dataToSend.longitude = null
          }
        } finally {
          setIsGeocoding(false)
        }
      }
      // Priorité 2 : Géocoder la ville si pas d'adresse
      else if (dataToSend.city && dataToSend.city.trim() !== '' && 
               (!dataToSend.latitude || !dataToSend.longitude)) {
        try {
          setIsGeocoding(true)
          toast.loading('Géocodage de la ville...', { id: 'geocoding-confirm' })
          const coords = await geocodeCity(dataToSend.city, 'FR')
          if (coords && coords.latitude && coords.longitude) {
            dataToSend.latitude = Number(coords.latitude)
            dataToSend.longitude = Number(coords.longitude)
            toast.success('Ville géocodée avec succès', { id: 'geocoding-confirm' })
            logger.info('[Location] Ville géocodée (confirmation):', { city: dataToSend.city, lat: dataToSend.latitude, lon: dataToSend.longitude })
          }
        } catch (error) {
          logger.error('[Location] Erreur géocodage ville (confirmation):', error)
          toast.error('Impossible de géocoder la ville. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding-confirm', duration: 5000 })
          dataToSend.latitude = null
          dataToSend.longitude = null
        } finally {
          setIsGeocoding(false)
        }
      }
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
    
    updateMutation.mutate(dataToSend)
    setShowAddressModal(false)
  }

  const handleSkipAddress = async () => {
    // Préparer les données avec validation
    let dataToSend = {
      ...location,
      address_validated: false,
      latitude: location.latitude ? Number(location.latitude) : null,
      longitude: location.longitude ? Number(location.longitude) : null,
      city: location.city ? location.city.trim() : null,
    }
    
    // 🔥 OBLIGATOIRE : Si pas de coordonnées, géocoder la ville
    if ((!dataToSend.latitude || !dataToSend.longitude || 
         dataToSend.latitude === 0 || dataToSend.longitude === 0) &&
        dataToSend.city && dataToSend.city.trim() !== '') {
      try {
        setIsGeocoding(true)
        toast.loading('Géocodage de la ville...', { id: 'geocoding-skip' })
        const coords = await geocodeCity(dataToSend.city, 'FR')
        if (coords && coords.latitude && coords.longitude) {
          dataToSend.latitude = Number(coords.latitude)
          dataToSend.longitude = Number(coords.longitude)
          toast.success('Ville géocodée avec succès', { id: 'geocoding-skip' })
          logger.info('[Location] Ville géocodée (skip):', { city: dataToSend.city, lat: dataToSend.latitude, lon: dataToSend.longitude })
        }
      } catch (error) {
        logger.error('[Location] Erreur géocodage ville (skip):', error)
        toast.error('Impossible de géocoder la ville. La localisation sera enregistrée sans coordonnées précises.', { id: 'geocoding-skip', duration: 5000 })
        dataToSend.latitude = null
        dataToSend.longitude = null
      } finally {
        setIsGeocoding(false)
      }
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
    
    updateMutation.mutate(dataToSend)
    setShowAddressModal(false)
  }

  return (
    <div className="location-page">
      <div className="container">
        <h1>Ma localisation</h1>
        <div className="location-intro">
          <p className="location-intro__main">
            Indique ta ville ou ta position pour voir des profils et des activites pres de chez toi. Sans localisation, le Decouvrir et les Activites ne peuvent pas fonctionner.
          </p>
          {routeLocation.state?.from === '/matching' && (
            <p className="location-intro__from-matching">
              Pour debloquer Decouvrir, enregistre ta localisation ci-dessous.
            </p>
          )}
        </div>
        <p className="description">
          Ajoutez une ville (ou une position si Tu le souhaitez) pour améliorer la pertinence du matching et des activités.
          Le matching nécessite au moins une ville.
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
                  ? 'Recuperation de ta position...'
                  : 'Utiliser ma position actuelle'}
              </button>

              {(isGettingLocation || isGeocoding) && (
                <div className="geocoding-status">
                  {isGettingLocation && !isGeocoding && (
                    <p>Recuperation de ta position...</p>
                  )}
                  {isGeocoding && (
                    <p>Recherche de l'adresse correspondante...</p>
                  )}
                </div>
              )}

              <div className="location-info">
                <div className="form-group">
                  <label>Ville</label>
                  <input
                    type="text"
                    value={location.city}
                    onChange={(e) => {
                      const nextValue = e.target.value
                      setLocation({ ...location, city: nextValue })
                      debouncedCitySuggest(nextValue)
                    }}
                    placeholder="ex: Paris"
                    required
                    list="location-city-suggestions"
                  />
                  <datalist id="location-city-suggestions">
                    {citySuggestions.map((suggestion) => (
                      <option key={`${suggestion.city}-${suggestion.postalCode}`} value={suggestion.city} label={suggestion.label} />
                    ))}
                  </datalist>
                  <small>Indique ta ville. Elle sera remplie automatiquement si tu utilises la detection GPS.</small>
                  <small>
                    {isSuggestingCity
                      ? 'Recherche de suggestions…'
                      : 'Commencez à taper pour voir des suggestions.'}
                  </small>
                </div>
                
                <div className="form-group">
                  <label>Adresse complète (optionnel)</label>
                  <input
                    type="text"
                    value={location.address}
                    onChange={(e) => setLocation({ ...location, address: e.target.value })}
                    placeholder="Ex: 123 Rue de la Paix, 75001 Paris"
                    className="address-input"
                  />
                  <small>Optionnel : verifie et modifie si besoin ton adresse complete</small>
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
                      <>La geolocalisation est desactivee. Active-la dans les parametres du navigateur, puis clique a nouveau sur "Utiliser ma position actuelle".</>
                    ) : (
                      <>Clique sur "Utiliser ma position actuelle" pour autoriser la geolocalisation.</>
                    )}
                  </p>
                  <p className="help-text-small">
                    Tu peux toujours saisir manuellement ta ville ci-dessus.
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
                  Pour des activites plus proches et des suggestions plus precises, tu peux valider ton adresse.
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
              <h3>Confirme ton adresse</h3>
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
                Verifie et confirme ton adresse. Cette information est utilisee pour afficher les activites proches de toi.
              </p>
              <div className="form-group">
                <label>Adresse complète</label>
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


