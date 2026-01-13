import { create } from 'zustand'
import logger from '@/lib/logger'

/**
 * Store centralisé pour gérer l'état réseau
 * 
 * États possibles :
 * - 'online' : Réseau disponible et rapide
 * - 'slow' : Réseau disponible mais lent
 * - 'offline' : Pas de connexion
 * - 'unknown' : État initial, pas encore vérifié
 */
export const useNetworkStore = create((set) => {
  // Vérifier l'état initial
  const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
  
  return {
    // État actuel du réseau
    status: initialOnline ? 'online' : 'offline', 
    
    // Dernière vérification
    lastCheck: new Date().toISOString(),
    
    // Indicateur de réseau lent (basé sur les timeouts)
    isSlow: false,
    
    /**
     * Met à jour l'état du réseau
     */
    setStatus: (status) => {
      set({ 
        status,
        lastCheck: new Date().toISOString()
      })
      
      logger.debug('[networkStore] État réseau mis à jour:', status)
    },
    
    /**
     * Marque le réseau comme lent
     */
    setSlow: (isSlow) => {
      set({ isSlow })
      
      if (isSlow) {
        logger.warn('[networkStore] Réseau détecté comme lent')
      }
    },
    
    /**
     * Vérifie l'état actuel du réseau
     */
    checkStatus: () => {
      if (typeof navigator === 'undefined') {
        set({ status: 'unknown' })
        return 'unknown'
      }
      
      const isOnline = navigator.onLine
      const currentStatus = isOnline ? 'online' : 'offline'
      
      set({ 
        status: currentStatus,
        lastCheck: new Date().toISOString()
      })
      
      return currentStatus
    },
    
    /**
     * Réinitialise l'état
     */
    reset: () => {
      const initialOnline = typeof navigator !== 'undefined' ? navigator.onLine : true
      set({
        status: initialOnline ? 'online' : 'offline',
        lastCheck: new Date().toISOString(),
        isSlow: false
      })
    }
  }
})

// Écouter les événements réseau
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    useNetworkStore.getState().setStatus('online')
    useNetworkStore.getState().setSlow(false)
  })
  
  window.addEventListener('offline', () => {
    useNetworkStore.getState().setStatus('offline')
  })
}
