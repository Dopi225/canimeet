import { MapContainer, TileLayer, Marker, Popup } from 'react-leaflet'
import { defaultMapOptions, tileLayerOptions, osmTileUrl, createUserIcon } from '@/lib/leafletConfig'
import 'leaflet/dist/leaflet.css'

export default function LocationMap({ latitude, longitude, city }) {
  if (!latitude || !longitude) {
    return null
  }

  return (
    <div className="location-map-wrapper">
      <MapContainer
        center={[latitude, longitude]}
        zoom={13}
        style={{ height: '300px', width: '100%', borderRadius: '12px' }}
        {...defaultMapOptions}
        key={`${latitude}-${longitude}`} // Force re-render si position change
      >
        <TileLayer
          url={osmTileUrl}
          {...tileLayerOptions}
        />
        <Marker
          position={[latitude, longitude]}
          icon={createUserIcon()}
        >
          <Popup>
            <strong>Votre position</strong>
            {city && (
              <>
                <br />
                {city}
              </>
            )}
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  )
}

