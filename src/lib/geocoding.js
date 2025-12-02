/**
 * Géocodage inverse : convertir des coordonnées GPS en adresse
 * Utilise OpenStreetMap Nominatim (gratuit, sans clé API)
 */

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
          'User-Agent': 'MattingMatch/1.0' // Requis par Nominatim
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
    console.error('Erreur de géocodage inverse:', error)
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
          
          // Convertir en adresse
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
        } catch (error) {
          // Si le géocodage échoue, retourner quand même les coordonnées
          resolve({
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            address: '',
            city: '',
            fullAddress: '',
          })
        }
      },
      (error) => {
        reject(error)
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 0,
      }
    )
  })
}

