import { create } from 'zustand'
import { persist } from 'zustand/middleware'

const STORAGE_KEY = 'activity_participation_store'

/**
 * Store centralisé pour gérer les participations aux activités
 * 
 * Fonctionnalités :
 * - Persistance dans localStorage
 * - Mise à jour instantanée de toutes les vues
 * - Synchronisation avec React Query cache
 */
export const useActivityParticipationStore = create(
  persist(
    (set, get) => ({
      // Map des participations : { activityId: { petId, status, joinedAt } }
      participations: {},
      
      /**
       * Ajouter ou mettre à jour une participation
       * @param {number} activityId - ID de l'activité
       * @param {number} petId - ID du chien participant
       * @param {string} status - Statut de la participation ('accepted', 'cancelled', etc.)
       */
      setParticipation: (activityId, petId, status = 'accepted') => {
        set((state) => ({
          participations: {
            ...state.participations,
            [activityId]: {
              petId,
              status,
              joinedAt: Date.now(),
            },
          },
        }))
      },
      
      /**
       * Retirer une participation
       * @param {number} activityId - ID de l'activité
       */
      removeParticipation: (activityId) => {
        set((state) => {
          const newParticipations = { ...state.participations }
          delete newParticipations[activityId]
          return { participations: newParticipations }
        })
      },
      
      /**
       * Vérifier si l'utilisateur participe à une activité
       * @param {number} activityId - ID de l'activité
       * @returns {boolean}
       */
      isParticipating: (activityId) => {
        const participation = get().participations[activityId]
        return participation?.status === 'accepted'
      },
      
      /**
       * Obtenir les informations de participation pour une activité
       * @param {number} activityId - ID de l'activité
       * @returns {object|null}
       */
      getParticipation: (activityId) => {
        return get().participations[activityId] || null
      },
      
      /**
       * Obtenir toutes les activités où l'utilisateur participe
       * @returns {number[]} - Liste des IDs d'activités
       */
      getParticipatingActivities: () => {
        const participations = get().participations
        return Object.keys(participations)
          .filter(activityId => participations[activityId].status === 'accepted')
          .map(Number)
      },
      
      /**
       * Réinitialiser toutes les participations
       */
      clearAll: () => {
        set({ participations: {} })
      },
    }),
    {
      name: STORAGE_KEY,
    }
  )
)

