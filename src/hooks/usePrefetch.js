import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useLocation } from 'react-router-dom'

/**
 * Hook pour prefetch intelligent des données
 * Améliore la performance perçue en préchargeant les données des pages probables
 */
export function usePrefetch() {
  const queryClient = useQueryClient()
  const location = useLocation()

  useEffect(() => {
    // Prefetch des routes probables selon la page actuelle
    const currentPath = location.pathname

    // Si on est sur Home, prefetch Pets et Activities
    if (currentPath === '/') {
      queryClient.prefetchQuery({
        queryKey: ['pets'],
        staleTime: 30000, // 30 secondes
      }).catch(() => {})
      
      queryClient.prefetchQuery({
        queryKey: ['activities'],
        staleTime: 9000,
      }).catch(() => {})
    }

    // Hub accueil ou matching : conversations probables ensuite
    if (currentPath === '/near-me' || currentPath === '/matching') {
      queryClient.prefetchQuery({
        queryKey: ['conversations'],
        staleTime: 9000,
      }).catch(() => {})
    }

    // Si on est sur Chat, prefetch Matches
    if (currentPath === '/chat') {
      queryClient.prefetchQuery({
        queryKey: ['matches'],
        staleTime: 30000,
      }).catch(() => {})
    }

    // Prefetch des liens dans le header/footer au hover
    const prefetchOnHover = (selector, queryKey) => {
      const elements = document.querySelectorAll(selector)
      elements.forEach((el) => {
        const handleMouseEnter = () => {
          queryClient.prefetchQuery({
            queryKey,
            staleTime: 9000,
          }).catch(() => {})
        }
        el.addEventListener('mouseenter', handleMouseEnter, { once: true })
      })
    }

    // Prefetch au hover sur les liens de navigation principaux
    prefetchOnHover('a[href="/pets"]', ['pets'])
    prefetchOnHover('a[href="/activities"]', ['activities'])
    prefetchOnHover('a[href="/near-me"]', ['activities'])
    prefetchOnHover('a[href="/matching"]', ['matching'])
    prefetchOnHover('a[href="/chat"]', ['conversations'])

    // Cleanup
    return () => {
      // Les event listeners sont automatiquement nettoyés avec { once: true }
    }
  }, [location.pathname, queryClient])
}

/**
 * Hook pour prefetch d'une route spécifique
 */
export function usePrefetchRoute(route, queryKey) {
  const queryClient = useQueryClient()

  useEffect(() => {
    // Prefetch au hover sur les liens vers cette route
    const elements = document.querySelectorAll(`a[href="${route}"]`)
    elements.forEach((el) => {
      const handleMouseEnter = () => {
        queryClient.prefetchQuery({
          queryKey,
          staleTime: 30000,
        }).catch(() => {})
      }
      el.addEventListener('mouseenter', handleMouseEnter, { once: true })
    })

    return () => {
      // Cleanup automatique avec { once: true }
    }
  }, [route, queryKey, queryClient])
}

