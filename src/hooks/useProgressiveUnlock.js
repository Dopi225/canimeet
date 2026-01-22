/**
 * 🎯 TICKET 7 : Déblocage progressif des features complexes
 * 
 * Débloque les features après usage réel :
 * - Filtres avancés : après 5 likes envoyés
 * - Stats : après 3 balades
 * - Historique : après 2 balades
 * - Premium features : après 1 match
 */

import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkHistoryApi, likeApi, matchApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

export function useProgressiveUnlock() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()

  // Récupérer les données d'usage
  const { data: likesData } = useQuery({
    queryKey: ['sent-likes', activePetId],
    queryFn: () => likeApi.getSentLikes(),
    enabled: !!user && !!activePetId,
    staleTime: 5 * 60 * 1000,
  })

  const { data: matchesData } = useQuery({
    queryKey: ['matches'],
    queryFn: () => matchApi.getMatches(),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  })

  const { data: walkHistoryData } = useQuery({
    queryKey: ['walk-history', 'recent'],
    queryFn: () => walkHistoryApi.getHistory({ limit: 10 }),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
  })

  // Calculer les déblocages
  const unlocks = useMemo(() => {
    const likesCount = likesData?.data?.data?.length || likesData?.data?.length || 0
    const matchesCount = matchesData?.data?.data?.length || matchesData?.data?.length || 0
    const walksCount = walkHistoryData?.data?.data?.length || walkHistoryData?.data?.length || 0

    return {
      // Filtres avancés : après 5 likes
      advancedFilters: likesCount >= 5, 
      
      // Stats : après 3 balades
      stats: walksCount >= 3,
      
      // Historique : après 2 balades
      history: walksCount >= 2,
      
      // Premium features : après 1 match
      premium: matchesCount >= 1,
      
      // Matching classique : après 1 balade
      matching: walksCount >= 1,
      
      // Activités : après 1 match
      activities: matchesCount >= 1,
    }
  }, [likesData, matchesData, walkHistoryData])

  return unlocks
}

