/**
 * 🔥 PROTECTION GLOBALE CONTRE LES BOUCLES INFINIES
 * 
 * Système centralisé pour éviter les boucles infinies dans les événements
 * et les appels React Query répétés.
 * 
 * Utilise un système de tracking avec ID unique par événement et throttling global.
 */

// État global pour tracker les événements en cours
const eventTracking = {
  // Map des événements en cours de traitement: eventId -> timestamp
  processing: new Map(),
  // Dernier timestamp de traitement par type d'événement
  lastProcessed: new Map(),
  // Compteur global pour générer des IDs uniques
  eventCounter: 0
}

/**
 * Génère un ID unique pour un événement
 */
function generateEventId() {
  return `event_${Date.now()}_${++eventTracking.eventCounter}`
}

/**
 * Vérifie si un événement peut être traité (protection contre les boucles)
 * @param {string} eventType - Type d'événement (ex: 'walk-status-changed')
 * @param {string} eventId - ID unique de l'événement
 * @param {number} throttleMs - Délai minimum entre deux traitements (défaut: 1000ms)
 * @returns {boolean} true si l'événement peut être traité
 */
export function canProcessEvent(eventType, eventId, throttleMs = 1000) {
  const now = Date.now()
  
  // Vérifier si cet événement est déjà en cours de traitement
  if (eventTracking.processing.has(eventId)) {
    const processingSince = eventTracking.processing.get(eventId)
    // Si en cours depuis plus de 10 secondes, considérer comme bloqué et autoriser
    if (now - processingSince < 10000) {
      return false
    }
  }
  
  // Vérifier le throttle global pour ce type d'événement
  const lastProcessed = eventTracking.lastProcessed.get(eventType)
  if (lastProcessed && (now - lastProcessed) < throttleMs) {
    return false
  }
  
  return true
}

/**
 * Marque un événement comme en cours de traitement
 * @param {string} eventId - ID unique de l'événement
 */
export function markEventProcessing(eventId) {
  eventTracking.processing.set(eventId, Date.now())
}

/**
 * Marque un événement comme terminé
 * @param {string} eventType - Type d'événement
 * @param {string} eventId - ID unique de l'événement
 */
export function markEventProcessed(eventType, eventId) {
  eventTracking.processing.delete(eventId)
  eventTracking.lastProcessed.set(eventType, Date.now())
  
  // Nettoyer les anciens événements (plus de 1 minute)
  const now = Date.now()
  for (const [id, timestamp] of eventTracking.processing.entries()) {
    if (now - timestamp > 60000) {
      eventTracking.processing.delete(id)
    }
  }
}

/**
 * Wrapper pour dispatcher un événement avec protection contre les boucles
 * @param {string} eventType - Type d'événement
 * @param {Object} detail - Détails de l'événement
 * @param {number} throttleMs - Délai minimum entre deux dispatches (défaut: 500ms)
 * @returns {boolean} true si l'événement a été dispatché
 */
export function safeDispatchEvent(eventType, detail = {}, throttleMs = 500) {
  const eventId = detail.eventId || generateEventId()
  
  // Vérifier si on peut dispatcher
  if (!canProcessEvent(eventType, eventId, throttleMs)) {
    return false
  }
  
  // Marquer comme en cours
  markEventProcessing(eventId)
  
  // Dispatcher l'événement avec l'ID unique
  const event = new CustomEvent(eventType, {
    detail: {
      ...detail,
      eventId,
      timestamp: Date.now()
    }
  })
  
  window.dispatchEvent(event)
  
  // Marquer comme traité immédiatement (le dispatch est instantané)
  markEventProcessed(eventType, eventId)
  
  return true
}

/**
 * Wrapper pour écouter un événement avec protection contre les boucles
 * @param {string} eventType - Type d'événement
 * @param {Function} handler - Handler de l'événement
 * @param {number} throttleMs - Délai minimum entre deux traitements (défaut: 1000ms)
 * @returns {Function} Fonction de nettoyage pour removeEventListener
 */
export function safeAddEventListener(eventType, handler, throttleMs = 1000) {
  const processedEvents = new Set()
  
  const wrappedHandler = (event) => {
    const eventId = event.detail?.eventId || generateEventId()
    
    // Ignorer si déjà traité
    if (processedEvents.has(eventId)) {
      return
    }
    
    // Vérifier si on peut traiter
    if (!canProcessEvent(eventType, eventId, throttleMs)) {
      return
    }
    
    // Marquer comme traité
    processedEvents.add(eventId)
    markEventProcessing(eventId)
    
    try {
      // Appeler le handler
      handler(event)
    } finally {
      // Marquer comme terminé
      markEventProcessed(eventType, eventId)
      
      // Nettoyer les anciens événements traités (garder seulement les 100 derniers)
      if (processedEvents.size > 100) {
        const firstId = processedEvents.values().next().value
        processedEvents.delete(firstId)
      }
    }
  }
  
  window.addEventListener(eventType, wrappedHandler)
  
  // Retourner la fonction de nettoyage
  return () => {
    window.removeEventListener(eventType, wrappedHandler)
  }
}

/**
 * Réinitialise le tracking (utile pour les tests ou en cas de problème)
 */
export function resetEventTracking() {
  eventTracking.processing.clear()
  eventTracking.lastProcessed.clear()
  eventTracking.eventCounter = 0
}
