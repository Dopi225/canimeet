import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkSocialApi } from '@/services/api'

/**
 * Composant pour mettre à jour le badge de l'app quand la zone est active
 * Utilise l'API Badge pour les PWA
 */
export default function ZoneActiveBadge() {
  const { data: zoneData } = useQuery({
    queryKey: ['walk-zone-active'],
    queryFn: async () => {
      return await walkSocialApi.isZoneActive()
    },
    staleTime: 30000, // 30 secondes
    refetchInterval: 60000, // 1 minute
  })

  const isActive = zoneData?.data?.is_active || false
  const count = zoneData?.data?.count || 0

  useEffect(() => {
    // Vérifier si l'API Badge est disponible (PWA)
    if ('setAppBadge' in navigator) {
      if (isActive && count > 0) {
        // Afficher le badge avec le nombre de personnes en balade
        navigator.setAppBadge(count).catch(() => {
          // Erreur silencieuse si l'API n'est pas supportée
        })
      } else {
        // Retirer le badge
        navigator.clearAppBadge().catch(() => {
          // Erreur silencieuse si l'API n'est pas supportée
        })
      }
    }
  }, [isActive, count])

  // Ce composant ne rend rien visuellement
  return null
}

