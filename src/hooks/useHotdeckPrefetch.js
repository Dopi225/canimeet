import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuthStore } from '../store/authStore'
import api from '../lib/api'
import { logger } from '../lib/logger'

/**
 * Hook pour prefetch de deck N+M (hotdeck)
 * 
 * Récupère limit + buffer profils pour affichage instantané après like/pass.
 * Le buffer permet d'afficher immédiatement le prochain profil sans attendre le serveur.
 */
export function useHotdeckPrefetch(petId, options = {}) {
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  
  const {
    limit = 20,
    buffer = 10,
    enabled = true,
  } = options

  const {
    data: prefetchData,
    isLoading,
    error,
    refetch,
  } = useQuery({
    queryKey: ['matches', 'prefetch', petId, limit, buffer],
    queryFn: async () => {
      if (!petId) return null
      
      const response = await api.get('/matches/potential/prefetch', {
        params: {
          limit,
          buffer,
        },
      })
      
      return response.data
    },
    enabled: enabled && !!petId && !!user,
    staleTime: 30000, // 30 secondes
    gcTime: 60000, // 1 minute
    retry: 2,
    retryDelay: 1000,
  })

  /**
   * Récupère le prochain profil depuis le buffer
   * 
   * @param {number} currentPetId ID du pet actuellement affiché
   * @returns {object|null} Prochain profil ou null
   */
  const getNextProfile = (currentPetId) => {
    if (!prefetchData?.data || !Array.isArray(prefetchData.data)) {
      return null
    }
    
    // Trouver l'index du profil actuel
    const currentIndex = prefetchData.data.findIndex(p => p.id === currentPetId)
    
    if (currentIndex === -1) {
      // Profil actuel pas dans le buffer, retourner le premier
      return prefetchData.data[0] || null
    }
    
    // Retourner le suivant
    const nextIndex = currentIndex + 1
    if (nextIndex < prefetchData.data.length) {
      return prefetchData.data[nextIndex]
    }
    
    // Plus de profils dans le buffer
    return null
  }

  /**
   * Retire un profil du buffer (après like/pass)
   * 
   * @param {number} petId ID du pet à retirer
   */
  const removeFromBuffer = (petId) => {
    queryClient.setQueryData(
      ['matches', 'prefetch', petId, limit, buffer],
      (oldData) => {
        if (!oldData?.data) return oldData
        
        return {
          ...oldData,
          data: oldData.data.filter(p => p.id !== petId),
        }
      }
    )
  }

  /**
   * Vérifie si le buffer est faible (besoin de refetch)
   * 
   * @returns {boolean}
   */
  const isBufferLow = () => {
    if (!prefetchData?.data) return true
    return prefetchData.data.length < buffer
  }

  /**
   * Refetch si le buffer est faible
   */
  const refetchIfNeeded = () => {
    if (isBufferLow()) {
      refetch()
    }
  }

  return {
    profiles: prefetchData?.data || [],
    isLoading,
    error,
    hasMore: prefetchData?.has_more ?? false,
    source: prefetchData?.source || 'unknown',
    getNextProfile,
    removeFromBuffer,
    isBufferLow,
    refetchIfNeeded,
    refetch,
  }
}

