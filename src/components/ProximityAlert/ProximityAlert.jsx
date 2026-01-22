import { useState, useEffect, useMemo, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useGeolocation } from '@/hooks/useGeolocation'
import toast from 'react-hot-toast'
import './ProximityAlert.scss'

/**
 * Composant d'alerte de proximité temps réel
 * 
 * Justification produit : Rendre la carte plus "vivante" avec alertes de proximité temps réel
 * Affiche une notification si quelqu'un arrive à <200m pendant une balade 
 */
export default function ProximityAlert() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const [userPosition, setUserPosition] = useState(null)
  const [alertShown, setAlertShown] = useState(new Set())
  const prevIsWalkingRef = useRef(false)
  const { getCurrentPosition } = useGeolocation({ timeout: 5000 })

  // Query pour le statut de balade actuel
  const { data: walkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!user && !!activePetId,
    staleTime: 0,
    refetchInterval: 10000,
  })

  const isWalking = walkStatusData?.data?.status === 'walking_now'

  // Récupérer la position GPS de l'utilisateur si en balade
  useEffect(() => {
    if (!isWalking || !user) return

    const updatePosition = async () => {
      try {
        const position = await getCurrentPosition()
        if (position) {
          setUserPosition({
            lat: position.latitude,
            lon: position.longitude
          })
        }
      } catch {
        // Erreur silencieuse, on continue sans position GPS
      }
    }

    updatePosition()
    const interval = setInterval(updatePosition, 30000) // Mise à jour toutes les 30s

    return () => clearInterval(interval)
  }, [isWalking, user, getCurrentPosition])

  // Query pour les utilisateurs en balade à proximité
  const { data: nearbyData } = useQuery({
    queryKey: ['walk-status', 'nearby', 'proximity', userPosition],
    queryFn: async () => {
      if (!userPosition) return null
      return await walkStatusApi.getNearby({ 
        status: 'walking_now', 
        radius: 1, // 1km max pour proximité
        limit: 20 
      })
    },
    enabled: !!user && isWalking && !!userPosition,
    staleTime: 0,
    refetchInterval: 15000, // Refetch toutes les 15 secondes
  })

  const nearbyWalkers = useMemo(() => {
    return nearbyData?.data || []
  }, [nearbyData])

  // Calculer les distances et détecter les alertes
  useEffect(() => {
    if (!userPosition || !nearbyWalkers.length || !isWalking) return

    // Fonction pour calculer la distance en mètres
    const calculateDistance = (lat1, lon1, lat2, lon2) => {
      const R = 6371000 // Rayon de la Terre en mètres
      const dLat = (lat2 - lat1) * Math.PI / 180
      const dLon = (lon2 - lon1) * Math.PI / 180
      const a = 
        Math.sin(dLat / 2) * Math.sin(dLat / 2) +
        Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
        Math.sin(dLon / 2) * Math.sin(dLon / 2)
      const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
      return R * c
    }

    nearbyWalkers.forEach((walker) => {
      if (!walker.lat || !walker.lon) return
      
      const distance = calculateDistance(
        userPosition.lat,
        userPosition.lon,
        walker.lat,
        walker.lon
      )

      const walkerId = `${walker.user_id}_${walker.pet_id}`
      
      // Alerte si <200m et pas encore alerté
      if (distance < 200 && !alertShown.has(walkerId)) {
        setAlertShown(prev => new Set([...prev, walkerId]))
        
        toast(
          () => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontWeight: 600, fontSize: '1rem' }}>
                🚶 {walker.pet_name} est tout près !
              </div>
              <div style={{ fontSize: '0.875rem', color: '#666' }}>
                À {Math.round(distance)}m de vous
              </div>
            </div>
          ),
          {
            duration: 8000,
            icon: '📍',
            position: 'top-center',
            style: {
              background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.95), rgba(5, 150, 105, 0.95))',
              color: 'white',
            },
          }
        )
      }
    })
  }, [userPosition, nearbyWalkers, isWalking, alertShown])

  // Réinitialiser les alertes si on arrête la balade
  useEffect(() => {
    // Réinitialiser seulement si on passe de "en balade" à "pas en balade"
    if (prevIsWalkingRef.current && !isWalking) {
      // Utiliser setTimeout pour éviter les cascades de rendu
      setTimeout(() => {
        setAlertShown(new Set())
      }, 0)
    }
    prevIsWalkingRef.current = isWalking
  }, [isWalking])

  // Ce composant ne rend rien visuellement, il gère juste les alertes
  return null
}

