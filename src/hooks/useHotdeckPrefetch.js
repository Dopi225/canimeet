import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useCallback } from 'react'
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
    staleTime: 10000, // 10 secondes (plus court pour données fraîches)
    gcTime: 120000, // 2 minutes (garder plus longtemps en cache)
    retry: 2,
    retryDelay: 1000,
    // Précharger automatiquement quand on approche de la fin
    refetchOnWindowFocus: false, // Ne pas refetch au focus (économise la bande passante)
    refetchOnReconnect: true, // Refetch si reconnexion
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
   * @param {number} currentIndex Index actuel dans le buffer
   * @returns {boolean}
   */
  const isBufferLow = (currentIndex = 0) => {
    if (!prefetchData?.data) return true
    // Buffer faible si on est à moins de 30% de la fin
    const remaining = prefetchData.data.length - currentIndex
    return remaining < Math.max(buffer * 0.3, 3) // Au moins 3 profils restants
  }

  /**
   * Refetch si le buffer est faible
   * 
   * @param {number} currentIndex Index actuel dans le buffer
   */
  const refetchIfNeeded = (currentIndex = 0) => {
    if (isBufferLow(currentIndex) && !isLoading) {
      // Refetch en arrière-plan sans bloquer l'UI
      refetch().catch(() => {
        // Ignorer les erreurs silencieusement
      })
    }
  }
  
  /**
   * Précharge les prochains profils de manière proactive
   * Appelé quand l'utilisateur approche de la fin du buffer
   */
  const prefetchNext = useCallback(() => {
    if (!isLoading && !error) {
      refetchIfNeeded()
    }
  }, [isLoading, error, refetchIfNeeded])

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
    prefetchNext,
    refetch,
  }
}


