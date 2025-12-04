/**
 * Gestion de la queue offline pour les actions utilisateur
 * Synchronise automatiquement quand la connexion revient
 */

import logger from './logger.js'

const QUEUE_KEY = 'offline_queue'
const MAX_QUEUE_SIZE = 100

/**
 * Ajoute une action à la queue offline
 */
export function queueOfflineAction(action) {
  try {
    const queue = getOfflineQueue()
    
    // Limiter la taille de la queue
    if (queue.length >= MAX_QUEUE_SIZE) {
      logger.warn('[OfflineQueue] Queue pleine, suppression des plus anciennes actions')
      queue.shift()
    }
    
    queue.push({
      ...action,
      id: Date.now() + Math.random(),
      timestamp: Date.now()
    })
    
    saveOfflineQueue(queue)
    
    // Demander au Service Worker de synchroniser
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'SYNC_OFFLINE_QUEUE'
      })
    }
    
    return true
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la mise en queue:', error)
    return false
  }
}

/**
 * Récupère la queue offline
 */
export function getOfflineQueue() {
  try {
    const stored = localStorage.getItem(QUEUE_KEY)
    return stored ? JSON.parse(stored) : []
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la récupération:', error)
    return []
  }
}

/**
 * Sauvegarde la queue offline
 */
export function saveOfflineQueue(queue) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la sauvegarde:', error)
  }
}

/**
 * Supprime une action de la queue
 */
export function removeFromQueue(actionId) {
  const queue = getOfflineQueue()
  const filtered = queue.filter(action => action.id !== actionId)
  saveOfflineQueue(filtered)
  return filtered.length < queue.length
}

/**
 * Vide la queue
 */
export function clearQueue() {
  localStorage.removeItem(QUEUE_KEY)
}

/**
 * Vérifie si on est hors ligne
 */
export function isOffline() {
  return !navigator.onLine
}

/**
 * Synchronise manuellement la queue offline
 */
export async function syncOfflineQueue() {
  const queue = getOfflineQueue()
  if (queue.length === 0) return { successful: 0, failed: 0 }

  const successful = []
  const failed = []

  for (const action of queue) {
    try {
      // Rejouer l'action selon son type
      let result
      
      if (action.type === 'SEND_MESSAGE') {
        const { chatApi } = await import('@/services/api')
        result = await chatApi.sendMessage(
          action.conversationId, 
          action.data, 
          action.conversationType
        )
      } else if (action.type === 'LIKE') {
        const { likeApi } = await import('@/services/api')
        result = await likeApi.like(action.data)
      } else if (action.type === 'API_REQUEST') {
        const api = (await import('@/lib/axios')).default
        result = await api({
          url: action.url,
          method: action.method,
          data: action.data
        })
      }

      if (result && (result.success || result.status === 200)) {
        successful.push(action)
        removeFromQueue(action.id)
      } else {
        failed.push(action)
      }
    } catch (error) {
      logger.error('[OfflineQueue] Erreur lors de la synchronisation:', error)
      failed.push(action)
    }
  }

  return { successful: successful.length, failed: failed.length }
}

// Référence pour pouvoir nettoyer les event listeners
let onlineHandler = null
let messageHandler = null

/**
 * Écoute les changements de connexion et synchronise
 */
export function setupOfflineSync() {
  if (typeof window === 'undefined') return

  // Nettoyer les listeners précédents s'ils existent
  if (onlineHandler) {
    window.removeEventListener('online', onlineHandler)
  }
  if (messageHandler && 'serviceWorker' in navigator) {
    navigator.serviceWorker.removeEventListener('message', messageHandler)
  }

  // Écouter les événements online/offline
  onlineHandler = async () => {
    logger.log('[OfflineQueue] Connexion rétablie, synchronisation...')
    
    // Attendre un peu pour être sûr que la connexion est stable
    setTimeout(async () => {
      const result = await syncOfflineQueue()
      logger.log(`[OfflineQueue] ${result.successful} actions synchronisées, ${result.failed} échouées`)

      // Notifier le Service Worker aussi
      if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.controller.postMessage({
          type: 'SYNC_OFFLINE_QUEUE'
        })
      }
    }, 1000)
  }
  
  window.addEventListener('online', onlineHandler)

  // Écouter les messages du Service Worker
  if ('serviceWorker' in navigator) {
    messageHandler = (event) => {
      if (event.data && event.data.type === 'OFFLINE_QUEUE_SYNCED') {
        const { successful, failed } = event.data
        logger.log(`[OfflineQueue] ${successful} actions synchronisées, ${failed} échouées`)
        
        // Optionnel: afficher une notification à l'utilisateur
        if (successful > 0 && 'Notification' in window && Notification.permission === 'granted') {
          new Notification('CaniMeet', {
            body: `${successful} action(s) synchronisée(s) avec succès`,
            icon: '/icon-192.png',
            tag: 'offline-sync'
          })
        }
      }
    }
    
    navigator.serviceWorker.addEventListener('message', messageHandler)
  }

  // Fonction de nettoyage (exportée pour pouvoir nettoyer si nécessaire)
  return () => {
    if (onlineHandler) {
      window.removeEventListener('online', onlineHandler)
      onlineHandler = null
    }
    if (messageHandler && 'serviceWorker' in navigator) {
      navigator.serviceWorker.removeEventListener('message', messageHandler)
      messageHandler = null
    }
  }
}

