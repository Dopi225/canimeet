/**
 * Configuration centralisée pour Leaflet - INWOOF
 * Optimisations de performance et personnalisation
 */
import L from 'leaflet'
// Imports Vite → URLs dans /assets/… en prod : évite les 404 quand le serveur renvoie index.html
// pour toutes les routes hors fichiers statiques (fallback SPA sur /leaflet/*.png).
import markerIcon2xUrl from 'leaflet/dist/images/marker-icon-2x.png'
import markerIconUrl from 'leaflet/dist/images/marker-icon.png'
import markerShadowUrl from 'leaflet/dist/images/marker-shadow.png'

delete L.Icon.Default.prototype._getIconUrl
L.Icon.Default.mergeOptions({
  iconRetinaUrl: markerIcon2xUrl,
  iconUrl: markerIconUrl,
  shadowUrl: markerShadowUrl,
})

// Configuration par défaut pour toutes les cartes INWOOF
export const defaultMapOptions = {
  zoomControl: true,
  scrollWheelZoom: true,
  doubleClickZoom: true,
  boxZoom: true,
  keyboard: true,
  dragging: true,
  touchZoom: true,
  zoomAnimation: true,
  fadeAnimation: true,
  markerZoomAnimation: true,
  maxZoom: 18,
  minZoom: 3,
}

// Options de tuiles optimisées (cache, performance)
export const tileLayerOptions = {
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  maxZoom: 19,
  // Utiliser plusieurs sous-domaines pour améliorer les performances
  subdomains: ['a', 'b', 'c'],
  // Cache des tuiles
  crossOrigin: true,
}

// URL des tuiles OpenStreetMap avec fallback
export const osmTileUrl = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
// Fallback alternatif si OpenStreetMap ne répond pas
export const osmTileUrlFallback = 'https://tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png'

// Créer une icône personnalisée INWOOF
export const createInwoofIcon = (color = '#E46A4E') => {
  return L.divIcon({
    className: 'inwoof-marker',
    html: `
      <div style="
        background-color: ${color};
        width: 30px;
        height: 30px;
        border-radius: 50% 50% 50% 0;
        transform: rotate(-45deg);
        border: 3px solid white;
        box-shadow: 0 2px 4px rgba(0,0,0,0.3);
        display: flex;
        align-items: center;
        justify-content: center;
      ">
        <span style="
          transform: rotate(45deg);
          font-size: 16px;
        ">🐾</span>
      </div>
    `,
    iconSize: [30, 30],
    iconAnchor: [15, 30],
    popupAnchor: [0, -30],
  })
}

// Créer une icône pour l'utilisateur - très visible pour indiquer clairement sa position
export const createUserIcon = () => {
  return L.divIcon({
    className: 'inwoof-user-marker',
    html: `
      <div style="
        background: linear-gradient(135deg, #E46A4E 0%, #F4A6A0 100%);
        width: 42px;
        height: 42px;
        border-radius: 50%;
        border: 4px solid white;
        box-shadow: 0 4px 16px rgba(228, 106, 78, 0.6), 0 0 0 4px rgba(228, 106, 78, 0.2);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 22px;
        position: relative;
        animation: user-marker-pulse 2s ease-in-out infinite;
      ">📍</div>
      <style>
        @keyframes user-marker-pulse {
          0%, 100% { 
            transform: scale(1);
            box-shadow: 0 4px 16px rgba(228, 106, 78, 0.6), 0 0 0 4px rgba(228, 106, 78, 0.2);
          }
          50% { 
            transform: scale(1.1);
            box-shadow: 0 6px 20px rgba(228, 106, 78, 0.8), 0 0 0 6px rgba(228, 106, 78, 0.3);
          }
        }
      </style>
    `,
    iconSize: [42, 42],
    iconAnchor: [21, 42],
    popupAnchor: [0, -42],
  })
}

// Phase 2: Créer une icône pour les utilisateurs en balade maintenant
export const createWalkingNowIcon = () => {
  return L.divIcon({
    className: 'inwoof-walking-marker',
    html: `
      <div style="
        background-color: #22c55e;
        width: 32px;
        height: 32px;
        border-radius: 50%;
        border: 3px solid white;
        box-shadow: 0 2px 6px rgba(0,0,0,0.4);
        display: flex;
        align-items: center;
        justify-content: center;
        font-size: 16px;
        animation: pulse 2s infinite;
      ">🚶</div>
      <style>
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 1; }
          50% { transform: scale(1.1); opacity: 0.8; }
        }
      </style>
    `,
    iconSize: [32, 32],
    iconAnchor: [16, 32],
    popupAnchor: [0, -32],
  })
}

// Gérer les permissions de géolocalisation avec fallback
export const requestLocationPermission = () => {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('La géolocalisation n\'est pas supportée par votre navigateur'))
      return
    }

    const options = {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 60000, // Cache 1 minute
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        })
      },
      (error) => {
        let errorMessage = 'Impossible de récupérer votre position'
        
        switch (error.code) {
          case error.PERMISSION_DENIED:
            errorMessage = 'Permission de géolocalisation refusée. Activez-la dans les paramètres de votre navigateur (icône cadenas dans la barre d\'adresse) ou saisissez votre ville manuellement.'
            break
          case error.POSITION_UNAVAILABLE:
            errorMessage = 'Position GPS indisponible. Vérifiez que votre GPS est activé et que vous êtes dans une zone avec bonne réception. Vous pouvez aussi saisir votre ville manuellement.'
            break
          case error.TIMEOUT:
            errorMessage = 'Délai d\'attente dépassé. Vérifiez votre connexion GPS et réessayez, ou saisissez votre ville manuellement.'
            break
        }
        
        reject(new Error(errorMessage)) 
      },
      options
    )
  })
}

// Vérifier si la géolocalisation est disponible
export const isGeolocationAvailable = () => {
  return 'geolocation' in navigator
}

// Vérifier si les permissions sont accordées (approximatif)
export const checkLocationPermission = async () => {
  if (!isGeolocationAvailable()) {
    return { available: false, granted: false, message: 'Géolocalisation non supportée' }
  }

  // Note: L'API Permissions n'est pas encore supportée partout
  if ('permissions' in navigator) {
    try {
      const result = await navigator.permissions.query({ name: 'geolocation' })
      return {
        available: true,
        granted: result.state === 'granted',
        prompt: result.state === 'prompt',
        denied: result.state === 'denied',
        state: result.state,
      }
    } catch {
      // Fallback si l'API n'est pas supportée
      return { available: true, granted: null, message: 'Impossible de vérifier les permissions' }
    }
  }

  return { available: true, granted: null, message: 'Vérification des permissions non disponible' }
}

