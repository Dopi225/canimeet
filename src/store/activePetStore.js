import { create } from 'zustand'
import { persist } from 'zustand/middleware'

const STORAGE_KEY = 'active_pet_store'

/**
 * Store centralisé pour gérer le chien actif (multi-chien)
 * 
 * Fonctionnalités :
 * - Persistance dans localStorage
 * - Mise à jour instantanée de toutes les vues
 * - Synchronisation avec React Query cache
 */
export const useActivePetStore = create(
  persist(
    (set, get) => ({
      // ID du chien actif actuel
      activePetId: null,
      
      // Données complètes du chien actif (optionnel, pour éviter les requêtes)
      activePet: null,
      
      // Timestamp de la dernière mise à jour
      lastUpdated: null,
      
      /**
       * Définir le chien actif
       * @param {number} petId - ID du chien à activer
       * @param {object} petData - Données complètes du chien (optionnel)
       */
      setActivePet: (petId, petData = null) => {
        set({
          activePetId: petId,
          activePet: petData,
          lastUpdated: Date.now(),
        })
      },
      
      /**
       * Réinitialiser le chien actif
       */
      clearActivePet: () => {
        set({
          activePetId: null,
          activePet: null,
          lastUpdated: null,
        })
      },
      
      /**
       * Mettre à jour les données du chien actif
       * @param {object} petData - Nouvelles données du chien
       */
      updateActivePet: (petData) => {
        const state = get()
        if (state.activePetId === petData?.id) {
          set({
            activePet: petData,
            lastUpdated: Date.now(),
          })
        }
      },
      
      /**
       * Vérifier si un chien est actif
       * @param {number} petId - ID du chien à vérifier
       * @returns {boolean}
       */
      isActive: (petId) => {
        return get().activePetId === petId
      },
    }),
    {
      name: STORAGE_KEY,
      // Ne persister que l'ID et le timestamp (les données complètes peuvent être obsolètes)
      partialize: (state) => ({
        activePetId: state.activePetId,
        lastUpdated: state.lastUpdated,
      }),
    }
  )
)

