/**
 * ⚡ CONFIGURATION CACHE OPTIMISÉE POUR RÉSEAU LENT
 * 
 * Stratégies adaptatives selon la qualité de connexion :
 * - Réseau rapide : staleTime court, refetch fréquent
 * - Réseau lent : staleTime long, cache agressif, prefetch intelligent
 */

import { STATIC_DATA_CACHE, USER_DATA_CACHE, DYNAMIC_DATA_CACHE } from './queryCacheConfig'

/**
 * Détecte la qualité de connexion
 */
export function getNetworkQuality() {
  if (typeof navigator === 'undefined' || !('connection' in navigator)) {
    return 'unknown'
  }
  
  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection 
  if (!connection) return 'unknown'
  
  // Détection basée sur effectiveType (4G, 3G, 2G, slow-2g)
  if (connection.effectiveType) {
    if (connection.effectiveType === '4g') return 'fast'
    if (connection.effectiveType === '3g') return 'medium'
    if (connection.effectiveType === '2g' || connection.effectiveType === 'slow-2g') return 'slow'
  }
  
  // Détection basée sur downlink (Mbps)
  if (connection.downlink) {
    if (connection.downlink >= 2) return 'fast'
    if (connection.downlink >= 0.5) return 'medium'
    return 'slow'
  }
  
  return 'unknown'
}

/**
 * Configuration cache adaptative selon réseau
 */
export function getAdaptiveCacheConfig(type = 'dynamic') {
  const networkQuality = getNetworkQuality()
  
  // Base config
  const baseConfig = type === 'static' 
    ? STATIC_DATA_CACHE 
    : type === 'user' 
    ? USER_DATA_CACHE 
    : DYNAMIC_DATA_CACHE
  
  // Adaptation selon réseau
  if (networkQuality === 'slow') {
    // Réseau lent : cache agressif, staleTime long
    return {
      ...baseConfig,
      staleTime: type === 'static' 
        ? 7 * 24 * 60 * 60 * 1000 // 7 jours pour données statiques
        : type === 'user'
        ? 30 * 60 * 1000 // 30 minutes pour données utilisateur
        : 5 * 60 * 1000, // 5 minutes pour données dynamiques
      gcTime: type === 'static'
        ? 30 * 24 * 60 * 60 * 1000 // 30 jours
        : type === 'user'
        ? 2 * 60 * 60 * 1000 // 2 heures
        : 30 * 60 * 1000, // 30 minutes
      refetchOnWindowFocus: false, // Pas de refetch automatique
      refetchOnMount: false, // Utiliser le cache
      refetchOnReconnect: true, // Refetch seulement à la reconnexion
      retry: 3, // Plus de retries pour réseau lent
    }
  } else if (networkQuality === 'medium') {
    // Réseau moyen : cache modéré
    return {
      ...baseConfig,
      staleTime: type === 'static'
        ? 24 * 60 * 60 * 1000 // 24 heures
        : type === 'user'
        ? 10 * 60 * 1000 // 10 minutes
        : 2 * 60 * 1000, // 2 minutes
      gcTime: type === 'static'
        ? 7 * 24 * 60 * 60 * 1000 // 7 jours
        : type === 'user'
        ? 60 * 60 * 1000 // 1 heure
        : 15 * 60 * 1000, // 15 minutes
      refetchOnWindowFocus: true,
      refetchOnMount: 'always',
      refetchOnReconnect: true,
      retry: 2,
    }
  } else {
    // Réseau rapide : cache minimal, données fraîches
    return baseConfig
  }
}

/**
 * Hook pour détecter les changements de qualité réseau
 */
export function useNetworkQuality() {
  if (typeof window === 'undefined') {
    return { quality: 'unknown', isSlow: false, isFast: false }
  }
  
  const quality = getNetworkQuality()
  
  return {
    quality,
    isSlow: quality === 'slow',
    isFast: quality === 'fast',
    isMedium: quality === 'medium',
  }
}

