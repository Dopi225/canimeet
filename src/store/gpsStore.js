import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import logger from '@/lib/logger'

const STORAGE_KEY = 'gps_store'

/**
 * Store centralisé pour gérer l'état GPS
 * 
 * États possibles :
 * - 'unknown' : État initial, pas encore vérifié
 * - 'available' : GPS disponible et permissions accordées
 * - 'denied' : Permissions refusées définitivement
 * - 'prompt' : Permissions pas encore demandées
 * - 'unavailable' : GPS non supporté par le navigateur
 * - 'error' : Erreur lors de la vérification
 */
export const useGpsStore = create( 
  persist(
    (set) => ({
      // État actuel des permissions GPS
      permissionStatus: 'unknown',
      
      // Dernière position connue
      lastPosition: null,
      
      // Timestamp de la dernière mise à jour
      lastUpdated: null,
      
      // Erreur éventuelle
      error: null,
      
      /**
       * Vérifie les permissions GPS
       */
      checkPermission: async () => {
        if (!navigator.geolocation) {
          set({ 
            permissionStatus: 'unavailable',
            error: 'La geolocalisation n\'est pas prise en charge par ton navigateur'
          })
          return 'unavailable'
        }

        if (!navigator.permissions) {
          // Fallback : on suppose que c'est 'prompt' si l'API n'est pas disponible
          set({ permissionStatus: 'prompt' })
          return 'prompt'
        }

        try {
          const result = await navigator.permissions.query({ name: 'geolocation' })
          const status = result.state // 'granted', 'denied', 'prompt'
          
          set({ 
            permissionStatus: status,
            error: null
          })
          
          return status
        } catch (error) {
          logger.warn('[gpsStore] Erreur lors de la vérification des permissions:', error)
          // Fallback : on suppose que c'est 'prompt'
          set({ 
            permissionStatus: 'prompt',
            error: null
          })
          return 'prompt'
        }
      },
      
      /**
       * Met à jour l'état des permissions
       */
      setPermissionStatus: (status) => {
        set({ permissionStatus: status, error: null })
      },
      
      /**
       * Met à jour la dernière position
       */
      setLastPosition: (position) => {
        set({ 
          lastPosition: position,
          lastUpdated: new Date().toISOString(),
          error: null
        })
      },
      
      /**
       * Met à jour l'erreur
       */
      setError: (error) => {
        set({ error })
      },
      
      /**
       * Réinitialise l'état
       */
      reset: () => {
        set({
          permissionStatus: 'unknown',
          lastPosition: null,
          lastUpdated: null,
          error: null
        })
      }
    }),
    {
      name: STORAGE_KEY,
      // Ne pas persister la position (privacy)
      partialize: (state) => ({
        permissionStatus: state.permissionStatus,
        // lastPosition: null, // Ne pas persister pour privacy
        lastUpdated: state.lastUpdated,
        error: state.error
      })
    }
  )
)
