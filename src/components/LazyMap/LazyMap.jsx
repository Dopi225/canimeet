import { lazy, Suspense, useLayoutEffect, useRef } from 'react'
import LightLoader from '@/components/LightLoader/LightLoader'

// 🔥 PHASE 1.1 : Lazy load Leaflet pour réduire le bundle initial de ~200KB
// Charger Leaflet dynamiquement seulement quand la carte est utilisée
const MapContainer = lazy(() => 
  import('react-leaflet').then(module => ({ default: module.MapContainer }))
)
const TileLayer = lazy(() => 
  import('react-leaflet').then(module => ({ default: module.TileLayer }))
)
const Circle = lazy(() => 
  import('react-leaflet').then(module => ({ default: module.Circle }))
)
const Marker = lazy(() => 
  import('react-leaflet').then(module => ({ default: module.Marker }))
)
const Popup = lazy(() => 
  import('react-leaflet').then(module => ({ default: module.Popup }))
)

// Export des composants pour utilisation dans LiveMap
export const LazyMapContainer = MapContainer
export const LazyTileLayer = TileLayer
export const LazyCircle = Circle
export const LazyMarker = Marker
export const LazyPopup = Popup

// useMap exporté dans un fichier séparé pour Fast Refresh

// 🔥 FIX PROD : Fonction de nettoyage synchrone pour éviter "Map container is already initialized"
// ⚠️ IMPORTANT : Ne nettoyer QUE avant l'initialisation, JAMAIS pendant le démontage
// ⚠️ CRITIQUE : Ne JAMAIS appeler remove() ici - laisser react-leaflet gérer
function cleanupLeafletContainer(containerId) {
  if (!containerId) return
  
  const containerElement = document.getElementById(containerId)
  if (!containerElement) return
  
  // 🔥 FIX PROD : Ne nettoyer QUE si le conteneur a déjà une carte initialisée
  if (!containerElement._leaflet_id && !containerElement._leaflet) {
    return // Pas de carte existante, pas besoin de nettoyer
  }
  
  try {
    // ⚠️ CRITIQUE : Ne JAMAIS appeler remove() ici
    // React-leaflet gère le remove() lors du démontage
    // On supprime seulement les propriétés pour permettre une nouvelle initialisation
    
    // Supprimer toutes les propriétés Leaflet MAIS garder le contenu HTML
    delete containerElement._leaflet_id
    delete containerElement._leaflet
    Object.keys(containerElement).forEach(key => {
      if (key.startsWith('_leaflet')) {
        delete containerElement[key]
      }
    })
    
    if (import.meta.env.DEV) {
      console.debug('[LazyMap] Propriétés Leaflet nettoyées pour:', containerId)
    }
  } catch (e) {
    // Ignorer les erreurs mais logger en dev
    if (import.meta.env.DEV) {
      console.debug('[LazyMap] Erreur nettoyage conteneur:', e)
    }
  }
}

// Composant wrapper pour MapContainer avec Suspense et nettoyage
export default function LazyMap({ children, whenCreated, id, ...props }) {
  const containerId = id || props.id || props.containerId
  const isMountedRef = useRef(true)
  const mapInstanceRef = useRef(null)
  
  // 🔥 FIX PROD : Nettoyer le conteneur de manière synchrone AVANT le rendu
  // MAIS seulement si une carte existe déjà (pour éviter de bloquer l'initialisation)
  useLayoutEffect(() => {
    if (!containerId) return
    
    // Marquer comme monté AVANT le nettoyage
    isMountedRef.current = true
    
    // Nettoyer le conteneur AVANT que MapContainer ne soit rendu
    // Mais seulement s'il a déjà une carte initialisée
    // ⚠️ IMPORTANT : Nettoyer AVANT le rendu, pas pendant le démontage
    const containerElement = document.getElementById(containerId)
    if (containerElement && (containerElement._leaflet_id || containerElement._leaflet)) {
      // Nettoyer seulement les propriétés (sans appeler remove())
      cleanupLeafletContainer(containerId)
    }
    
    // Cleanup au démontage - NE PAS nettoyer ici, laisser react-leaflet gérer
    return () => {
      isMountedRef.current = false
      mapInstanceRef.current = null
      // ⚠️ CRITIQUE : Ne PAS nettoyer ici car react-leaflet le fait déjà lors du démontage
      // Nettoyer ici causerait l'erreur "Map container is being reused by another instance"
    }
  }, [containerId])
  
  // 🔥 FIX PROD : Gérer le ref callback de react-leaflet
  // Cette fonction est appelée par react-leaflet lors de l'initialisation ET du démontage
  const handleMapRef = (instance) => {
    if (!isMountedRef.current) {
      // Si le composant est démonté, ne rien faire
      return
    }
    
    if (containerId && instance) {
      // Initialisation : stocker l'instance
      mapInstanceRef.current = instance
      
      // 🔥 FIX PROD : Vérifier si le conteneur a déjà une carte différente
      // Si oui, nettoyer proprement AVANT que react-leaflet n'essaie de réutiliser le conteneur
      try {
        const containerElement = document.getElementById(containerId)
        if (containerElement && containerElement._leaflet_id && containerElement._leaflet) {
          const existingMap = containerElement._leaflet
          // Si c'est une carte différente, nettoyer seulement les propriétés (sans remove())
          if (existingMap && existingMap !== instance) {
            if (import.meta.env.DEV) {
              console.debug('[LazyMap] Carte différente détectée, nettoyage des propriétés')
            }
            // ⚠️ CRITIQUE : Ne PAS appeler remove() - laisser react-leaflet gérer
            // On supprime seulement les références pour permettre une nouvelle initialisation
            delete containerElement._leaflet_id
            delete containerElement._leaflet
            // Nettoyer aussi toutes les autres propriétés Leaflet
            Object.keys(containerElement).forEach(key => {
              if (key.startsWith('_leaflet')) {
                delete containerElement[key]
              }
            })
          }
        }
      } catch (e) {
        // Ignorer les erreurs de nettoyage - elles ne devraient pas bloquer l'initialisation
        if (import.meta.env.DEV) {
          console.debug('[LazyMap] Erreur lors de la vérification du conteneur:', e)
        }
      }
      
      if (whenCreated && instance) {
        whenCreated(instance)
      }
    } else if (!instance && mapInstanceRef.current) {
      // Démontage : nettoyer la référence seulement
      // ⚠️ CRITIQUE : Ne PAS appeler remove() ici - react-leaflet l'a déjà fait
      mapInstanceRef.current = null
    }
  }
  
  // S'assurer que l'ID est bien passé à MapContainer
  const mapContainerProps = {
    ...props,
    id: containerId || props.id
  }
  
  return (
    <Suspense fallback={<LightLoader />}>
      <MapContainer {...mapContainerProps} ref={handleMapRef}>
        {children}
      </MapContainer>
    </Suspense> 
  )
}

