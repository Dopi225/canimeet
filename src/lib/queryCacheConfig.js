/**
 * Configuration de cache pour React Query
 * Définit des stratégies de cache différentes selon le type de données
 */

/**
 * Configuration de cache pour données statiques (races, villes, etc.)
 * Ces données changent rarement, donc cache long terme
 */
export const STATIC_DATA_CACHE = {
  staleTime: 24 * 60 * 60 * 1000, // 24 heures
  gcTime: 7 * 24 * 60 * 60 * 1000, // 7 jours
  refetchOnWindowFocus: false,
  refetchOnMount: false,
  refetchOnReconnect: false,
}

/**
 * Configuration de cache pour données utilisateur (profil, settings)
 * Ces données changent occasionnellement
 */
export const USER_DATA_CACHE = {
  staleTime: 5 * 60 * 1000, // 5 minutes
  gcTime: 30 * 60 * 1000, // 30 minutes
  refetchOnWindowFocus: false, // Géré par realtime
  refetchOnMount: false,
  refetchOnReconnect: true,
}

/**
 * Configuration de cache pour données dynamiques (messages, matches, etc.)
 * Ces données changent fréquemment
 */
export const DYNAMIC_DATA_CACHE = {
  staleTime: 30 * 1000, // 30 secondes
  gcTime: 5 * 60 * 1000, // 5 minutes
  refetchOnWindowFocus: false, // Géré par realtime
  refetchOnMount: false,
  refetchOnReconnect: true,
}

/**
 * Helper pour obtenir la config de cache selon le type de données
 * @param {'static' | 'user' | 'dynamic'} type - Type de données
 * @returns {object} Configuration React Query
 */
export function getCacheConfig(type = 'dynamic') {
  switch (type) {
    case 'static':
      return STATIC_DATA_CACHE
    case 'user':
      return USER_DATA_CACHE
    case 'dynamic':
    default:
      return DYNAMIC_DATA_CACHE
  }
}

