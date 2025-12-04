/**
 * Géocodage inverse : convertir des coordonnées GPS en adresse
 * Utilise OpenStreetMap Nominatim (gratuit, sans clé API)
 */ 

import logger from './logger.js'

/**
 * Convertit des coordonnées GPS en adresse complète
 * @param {number} latitude - Latitude
 * @param {number} longitude - Longitude
 * @returns {Promise<{address: string, city: string, fullAddress: string}>}
 */
export async function reverseGeocode(latitude, longitude) {
  try {
    // Utiliser OpenStreetMap Nominatim pour le géocodage inverse
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&addressdetails=1&accept-language=fr`,
      {
        headers: {
          'User-Agent': 'CaniMeet/1.0' // Requis par Nominatim
        }
      }
    )

    if (!response.ok) {
      throw new Error('Erreur lors de la récupération de l\'adresse')
    }

    const data = await response.json()
    
    if (!data || !data.address) {
      throw new Error('Adresse introuvable pour ces coordonnées')
    }

    const address = data.address
    const city = address.city || address.town || address.village || address.municipality || ''
    
    // Construire l'adresse complète
    const addressParts = []
    if (address.road) addressParts.push(address.road)
    if (address.house_number) addressParts.push(address.house_number)
    
    let fullAddress = addressParts.join(' ')
    if (fullAddress && city) {
      fullAddress += `, ${city}`
    } else if (city) {
      fullAddress = city
    } else if (addressParts.length > 0) {
      fullAddress = addressParts.join(' ')
    } else {
      fullAddress = data.display_name || 'Adresse non disponible'
    }

    return {
      address: fullAddress,
      city: city,
      fullAddress: data.display_name || fullAddress,
      postalCode: address.postcode || '',
      country: address.country || '',
    }
  } catch (error) {
    logger.error('Erreur de géocodage inverse:', error)
    throw error
  }
}

/**
 * Convertit un nom de ville en coordonnées GPS (géocodage direct)
 * @param {string} city - Nom de la ville
 * @param {string} country - Code pays optionnel (ex: 'FR')
 * @returns {Promise<{latitude: number, longitude: number, displayName: string}>}
 */
export async function geocodeCity(city, country = '') {
  try {
    if (!city || city.trim() === '') {
      throw new Error('Le nom de la ville est requis')
    }

    // Construire la requête de recherche
    const query = country ? `${city}, ${country}` : city
    const encodedQuery = encodeURIComponent(query)
    
    // Utiliser OpenStreetMap Nominatim pour le géocodage direct
    const response = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&q=${encodedQuery}&limit=1&addressdetails=1&accept-language=fr`,
      {
        headers: {
          'User-Agent': 'CaniMeet/1.0' // Requis par Nominatim
        }
      }
    )

    if (!response.ok) {
      throw new Error('Erreur lors de la récupération des coordonnées de la ville')
    }

    const data = await response.json()
    
    if (!data || !Array.isArray(data) || data.length === 0) {
      throw new Error(`Ville "${city}" introuvable`)
    }

    const result = data[0]
    const lat = parseFloat(result.lat)
    const lon = parseFloat(result.lon)

    // Vérifier que les coordonnées sont valides
    if (isNaN(lat) || isNaN(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      throw new Error('Coordonnées GPS invalides pour cette ville')
    }

    return {
      latitude: lat,
      longitude: lon,
      displayName: result.display_name || city,
    }
  } catch (error) {
    logger.error('Erreur de géocodage direct:', error)
    throw error
  }
}

/**
 * Récupère la position GPS de l'utilisateur et la convertit en adresse
 * @returns {Promise<{latitude: number, longitude: number, address: string, city: string}>}
 */
export function getCurrentLocationWithAddress() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('La géolocalisation n\'est pas supportée par votre navigateur'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const lat = position.coords.latitude
          const lng = position.coords.longitude
          
          // Vérifier que les coordonnées sont valides
          if (isNaN(lat) || isNaN(lng) || lat === 0 || lng === 0) {
            throw new Error('Coordonnées GPS invalides')
          }
          
          // Convertir en adresse avec géocodage inverse
          try {
            const geocodeResult = await reverseGeocode(lat, lng)
            
            resolve({
              latitude: lat,
              longitude: lng,
              address: geocodeResult.address,
              city: geocodeResult.city,
              fullAddress: geocodeResult.fullAddress,
              postalCode: geocodeResult.postalCode,
              country: geocodeResult.country,
            })
          } catch (geocodeError) {
            // Si le géocodage échoue, retourner quand même les coordonnées
            // L'utilisateur pourra saisir manuellement la ville
            logger.warn('Géocodage inverse échoué, coordonnées GPS retournées:', geocodeError)
            resolve({
              latitude: lat,
              longitude: lng,
              address: '',
              city: '',
              fullAddress: '',
              postalCode: '',
              country: '',
            })
          }
        } catch (error) {
          // Erreur lors du traitement de la position
          reject(error)
        }
      },
      (error) => {
        // Gérer les erreurs de géolocalisation avec des messages clairs
        let errorMessage = 'Impossible de récupérer votre position'
        
        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = 'Permission de géolocalisation refusée. Veuillez l\'activer dans les paramètres de votre navigateur.'
            break
          case error.POSITION_UNAVAILABLE:
            errorMessage = 'Position indisponible. Vérifiez que votre GPS est activé et que vous avez une connexion réseau.'
            break
          case error.TIMEOUT:
            errorMessage = 'Délai d\'attente dépassé lors de la récupération de la position. Réessayez.'
            break
          default:
            errorMessage = error.message || errorMessage
        }
        
        reject(new Error(errorMessage))
      },
      {
        enableHighAccuracy: true, // Utiliser la précision maximale
        timeout: 15000, // Augmenter le timeout à 15 secondes
        maximumAge: 60000, // Accepter une position mise en cache de moins d'1 minute
      }
    )
  })
}

