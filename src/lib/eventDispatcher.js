/**
 * 🔥 EVENT DISPATCHER - SYNCHRONISATION INSTANTANÉE
 * 
 * Utilitaire pour dispatcher des événements personnalisés
 * qui déclenchent la synchronisation instantanée dans toute l'app
 * 
 * Utilisé par les mutations pour propager les changements immédiatement
 */

import logger from './logger'

/**
 * Dispatcher un événement personnalisé
 * @param {string} eventName - Nom de l'événement
 * @param {object} detail - Données de l'événement
 */
export const dispatchCustomEvent = (eventName, detail = {}) => {
  try {
    const event = new CustomEvent(eventName, {
      detail,
      bubbles: true,
      cancelable: true
    })
    
    window.dispatchEvent(event)
    logger.debug(`[EventDispatcher] 🔥 ${eventName}`, detail)
  } catch (error) {
    logger.error(`[EventDispatcher] Erreur dispatch ${eventName}:`, error)
  }
}

/**
 * Événements disponibles pour synchronisation
 */
export const EVENTS = {
  // Statuts de balade
  WALK_STATUS_CHANGED: 'walk-status-changed',
  
  // Matches et likes
  MATCH_CREATED: 'match-created',
  LIKE_ACTION: 'like-action',
  
  // Activités
  ACTIVITY_CHANGED: 'activity-changed',
  
  // Messages
  NEW_MESSAGE: 'new-message',
  
  // Profil et pets
  PROFILE_CHANGED: 'profile-changed',
  PET_CHANGED: 'pet-changed',
}

/**
 * Helpers pour dispatcher les événements courants
 */
export const eventHelpers = {
  /**
   * Dispatcher un changement de statut de balade
   */
  walkStatusChanged: (petId, status, data = {}) => {
    dispatchCustomEvent(EVENTS.WALK_STATUS_CHANGED, {
      petId,
      status,
      timestamp: Date.now(),
      ...data
    })
  },
  
  /**
   * Dispatcher une action de like
   */
  likeAction: (fromPetId, toPetId, action = 'like') => {
    dispatchCustomEvent(EVENTS.LIKE_ACTION, {
      fromPetId,
      toPetId,
      action,
      timestamp: Date.now()
    })
  },
  
  /**
   * Dispatcher la création d'un match
   */
  matchCreated: (matchId, petId1, petId2) => {
    dispatchCustomEvent(EVENTS.MATCH_CREATED, {
      matchId,
      petId1,
      petId2,
      timestamp: Date.now()
    })
  },
  
  /**
   * Dispatcher un changement d'activité
   */
  activityChanged: (activityId, action = 'created') => {
    dispatchCustomEvent(EVENTS.ACTIVITY_CHANGED, {
      activityId,
      action, // 'created', 'updated', 'deleted', 'joined', 'left'
      timestamp: Date.now()
    })
  },
  
  /**
   * Dispatcher un nouveau message
   */
  newMessage: (conversationId, messageId, fromUserId) => {
    dispatchCustomEvent(EVENTS.NEW_MESSAGE, {
      conversationId,
      messageId,
      fromUserId,
      timestamp: Date.now()
    })
  },
  
  /**
   * Dispatcher un changement de profil
   */
  profileChanged: (userId, changes = {}) => {
    dispatchCustomEvent(EVENTS.PROFILE_CHANGED, {
      userId,
      changes,
      timestamp: Date.now()
    })
  },
  
  /**
   * Dispatcher un changement de pet
   */
  petChanged: (petId, action = 'updated') => {
    dispatchCustomEvent(EVENTS.PET_CHANGED, {
      petId,
      action, // 'created', 'updated', 'deleted'
      timestamp: Date.now()
    })
  }
}

export default {
  dispatch: dispatchCustomEvent,
  EVENTS,
  ...eventHelpers
}
