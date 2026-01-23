import { useQuery } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'

/**
 * 🔥 PHASE 1.4 : Hook personnalisé pour récupérer les données de la carte
 * Découpage de LiveMap pour améliorer la maintenabilité
 */
export function useMapData(bounds, zoom, enabled, isRealtimeConnected, calculateRefreshInterval) {
  return useQuery({
    queryKey: ['walk-status', 'map-data', bounds, zoom],
    queryFn: () => {
      // Si bounds pas encore défini, utiliser bounds par défaut (France entière)
      const queryBounds = bounds || {
        north: 51.5,
        south: 41.0,
        east: 10.0,
        west: -5.0
      }
      return walkStatusApi.getMapData({
        north: queryBounds.north,
        south: queryBounds.south,
        east: queryBounds.east,
        west: queryBounds.west,
        zoom: zoom || 6,
      })
    },
    enabled: enabled && !!bounds,
    staleTime: 2000, // Cache de 2s pour Time to Interactive < 3s
    refetchInterval: isRealtimeConnected ? false : calculateRefreshInterval,
    refetchOnWindowFocus: false,
    refetchOnReconnect: true,
    refetchOnMount: false,
    retry: 1,
    gcTime: 2 * 60 * 1000, // Garder en cache 2 minutes
    placeholderData: (previousData) => previousData,
  })
}

