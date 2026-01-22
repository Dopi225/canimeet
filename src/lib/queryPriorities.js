/**
 * 🔥 PHASE 1.3 : Système de priorisation des requêtes API
 * Permet de charger les données critiques en premier pour améliorer le temps de chargement
 */

export const QUERY_PRIORITIES = {
  CRITICAL: 1,    // user, activePet - données essentielles pour l'app
  HIGH: 2,        // matches, conversations - données importantes
  MEDIUM: 3,      // pets list, activities - données secondaires
  LOW: 4,         // stats, history - données non-critiques
}

/**
 * Détermine la priorité d'une query selon sa clé
 */
export function getQueryPriority(queryKey) {
  if (!Array.isArray(queryKey)) return QUERY_PRIORITIES.MEDIUM
  
  const key = queryKey[0]
  
  // CRITICAL : Données essentielles
  if (key === 'user' || key === 'activePet' || key === 'location') {
    return QUERY_PRIORITIES.CRITICAL
  }
  
  // HIGH : Données importantes 
  if (key === 'matching' || key === 'matches' || key === 'conversations' || key === 'chat') {
    return QUERY_PRIORITIES.HIGH
  }
  
  // MEDIUM : Données secondaires
  if (key === 'pets' || key === 'activities' || key === 'walk-status') {
    return QUERY_PRIORITIES.MEDIUM
  }
  
  // LOW : Données non-critiques
  if (key === 'stats' || key === 'history' || key === 'walk-history') {
    return QUERY_PRIORITIES.LOW
  }
  
  return QUERY_PRIORITIES.MEDIUM
}

/**
 * Utilise requestIdleCallback pour prefetch différé des requêtes non-critiques
 */
export function prefetchWhenIdle(queryClient, queryKey, queryFn, options = {}) {
  if (typeof window === 'undefined') return
  
  const prefetch = () => {
    queryClient.prefetchQuery({
      queryKey,
      queryFn,
      ...options,
    }).catch(() => {
      // Ignorer les erreurs de prefetch
    })
  }
  
  // Utiliser requestIdleCallback si disponible, sinon setTimeout
  if ('requestIdleCallback' in window) {
    requestIdleCallback(prefetch, { timeout: 2000 })
  } else {
    setTimeout(prefetch, 1000)
  }
}

