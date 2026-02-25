import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import logger from '@/lib/logger'

const STORAGE_KEY = 'active_pet_store'

/**
 * Store centralisé pour gérer le chien actif (multi-chien)
 * 
 * Fonctionnalités :
 * - Persistance dans localStorage
 * - Mise à jour instantanée de toutes les vues
 * - Synchronisation avec React Query cache
 * - Garantit que activePet ne peut jamais être null/undefined dans l'UI
 * - Valeurs par défaut sûres pour éviter les crashes
 */
export const useActivePetStore = create(
  persist(
    (set, get) => ({
      // ID du chien actif actuel
      activePetId: null,
      
      // Données complètes du chien actif (optionnel, pour éviter les requêtes)
      // Toujours avec des valeurs par défaut pour éviter les undefined
      activePet: null,
      
      // Timestamp de la dernière mise à jour
      lastUpdated: null,
      
      /**
       * Définir le chien actif avec des données sécurisées
       * @param {number} petId - ID du chien à activer
       * @param {object} petData - Données complètes du chien (optionnel)
       */
      setActivePet: (petId, petData = null) => {
        if (!petId) {
          logger.warn('[activePetStore] Tentative de définir un activePetId null/undefined')
          return
        }
        
        // Normaliser les données pour garantir qu'elles sont toujours sûres
        const normalizedPetData = petData ? {
          id: petData.id || petId,
          name: petData.name || `Chien ${petId}`,
          profile_picture_url: petData.profile_picture_url || null,
          gender: petData.gender || null,
          age: petData.age || null,
          type: petData.type || null,
          breed: petData.breed || null,
          // Ne pas supposer que le matching est actif si l'info manque
          is_matching_active: petData.is_matching_active !== undefined ? petData.is_matching_active : false,
          user_id: petData.user_id || null,
          preferences: petData.preferences || null,
          created_at: petData.created_at || null,
          updated_at: petData.updated_at || null,
          // Préserver toutes les autres propriétés
          ...petData,
        } : null
        
        set({
          activePetId: petId,
          activePet: normalizedPetData,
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
        if (!petData || !petData.id) {
          logger.warn('[activePetStore] Tentative de mettre à jour avec des données invalides')
          return
        }
        
        const state = get()
        if (state.activePetId === petData.id) {
          // Normaliser les données pour garantir qu'elles sont toujours sûres
          const normalizedPetData = {
            id: petData.id,
            name: petData.name || state.activePet?.name || `Chien ${petData.id}`,
            profile_picture_url: petData.profile_picture_url || state.activePet?.profile_picture_url || null,
            gender: petData.gender || state.activePet?.gender || null,
            age: petData.age || state.activePet?.age || null,
            type: petData.type || state.activePet?.type || null,
            breed: petData.breed || state.activePet?.breed || null,
            is_matching_active: petData.is_matching_active !== undefined ? petData.is_matching_active : (state.activePet?.is_matching_active ?? false),
            user_id: petData.user_id || state.activePet?.user_id || null,
            preferences: petData.preferences || state.activePet?.preferences || null,
            created_at: petData.created_at || state.activePet?.created_at || null,
            updated_at: petData.updated_at || state.activePet?.updated_at || null,
            // Préserver toutes les autres propriétés
            ...petData,
          }
          
          set({
            activePet: normalizedPetData,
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
      
      /**
       * Obtenir le chien actif avec garantie de non-null (pour l'UI)
       * Retourne null seulement si vraiment aucun chien n'est actif
       * @returns {object|null}
       */
      getActivePetSafe: () => {
        const state = get()
        if (!state.activePetId) return null
        
        // Si on a des données dans le store, les retourner
        if (state.activePet && state.activePet.id === state.activePetId) {
          return state.activePet
        }
        
        // Sinon, retourner un objet minimal avec au moins l'ID
        return {
          id: state.activePetId,
          name: state.activePet?.name || `Chien ${state.activePetId}`,
          profile_picture_url: state.activePet?.profile_picture_url || null,
          gender: state.activePet?.gender || null,
          age: state.activePet?.age || null,
          type: state.activePet?.type || null,
          breed: state.activePet?.breed || null,
          // Ne jamais supposer que le chien est actif si l'info manque
          // Évite une valeur par défaut fantôme côté UI
          is_matching_active: state.activePet?.is_matching_active ?? false,
          user_id: state.activePet?.user_id || null,
          preferences: state.activePet?.preferences || null,
        }
      },
    }),
    {
      name: STORAGE_KEY,
      // Persister l'ID, le timestamp et le pet (dont préférences) pour affichage instantané après reload / réseau lent
      partialize: (state) => ({
        activePetId: state.activePetId,
        lastUpdated: state.lastUpdated,
        ...(state.activePet?.preferences != null ? { activePet: state.activePet } : {}),
      }),
    }
  )
)

