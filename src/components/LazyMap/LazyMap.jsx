import { lazy, Suspense } from 'react'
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

// Composant wrapper pour MapContainer avec Suspense
export default function LazyMap({ children, ...props }) {
  return (
    <Suspense fallback={<LightLoader />}>
      <MapContainer {...props}>
        {children}
      </MapContainer>
    </Suspense> 
  )
}

