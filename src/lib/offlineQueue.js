/**
 * Gestion de la queue offline pour les actions utilisateur - AUDIT 2025
 * Synchronise automatiquement quand la connexion revient
 * Utilise IndexedDB pour un stockage plus robuste que localStorage
 */

import logger from './logger.js'

const QUEUE_KEY = 'offline_queue'
const MAX_QUEUE_SIZE = 100
const DB_NAME = 'inwoof-offline-queue'
const DB_VERSION = 1
const STORE_NAME = 'actions'

// AUDIT 2025 : Utiliser IndexedDB si disponible, sinon fallback localStorage
let dbInstance = null

/**
 * Ouvre la base de données IndexedDB
 */
async function openDB() {
  if (dbInstance) return dbInstance
  
  if (!('indexedDB' in window)) {
    logger.warn('[OfflineQueue] IndexedDB non disponible, utilisation de localStorage')
    return null
  }
  
  return new Promise((resolve) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    
    request.onerror = () => {
      logger.error('[OfflineQueue] Erreur ouverture IndexedDB, fallback localStorage')
      resolve(null) // Fallback sur localStorage
    }
    
    request.onsuccess = () => {
      dbInstance = request.result
      resolve(dbInstance)
    }
    
    request.onupgradeneeded = (event) => {
      const db = event.target.result
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id', autoIncrement: true })
        store.createIndex('timestamp', 'timestamp', { unique: false })
      }
    }
  })
}

/**
 * Ajoute une action à la queue offline - AUDIT 2025 : IndexedDB
 */
export async function queueOfflineAction(action) {
  try {
    const db = await openDB()
    const actionData = {
      ...action,
      id: Date.now() + Math.random(),
      timestamp: Date.now(),
      retries: 0
    }
    
    if (db) {
      // Utiliser IndexedDB
      return new Promise((resolve) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite')
        const store = transaction.objectStore(STORE_NAME)
        
        // Vérifier la taille de la queue
        const countRequest = store.count()
        countRequest.onsuccess = () => {
          if (countRequest.result >= MAX_QUEUE_SIZE) {
            // Supprimer les plus anciennes
            const index = store.index('timestamp')
            const getAllRequest = index.getAll()
            getAllRequest.onsuccess = () => {
              const all = getAllRequest.result
              all.sort((a, b) => a.timestamp - b.timestamp)
              const toDelete = all.slice(0, all.length - MAX_QUEUE_SIZE + 1)
              toDelete.forEach(item => store.delete(item.id))
            }
          }
          
          const addRequest = store.add(actionData)
          addRequest.onsuccess = () => {
            resolve(true)
          }
          addRequest.onerror = () => {
            logger.error('[OfflineQueue] Erreur ajout IndexedDB')
            resolve(false)
          }
        }
      })
    } else {
      // Fallback localStorage
      const queue = getOfflineQueue()
      if (queue.length >= MAX_QUEUE_SIZE) {
        logger.warn('[OfflineQueue] Queue pleine, suppression des plus anciennes actions')
        queue.shift()
      }
      queue.push(actionData)
      saveOfflineQueue(queue)
    }
    
    // Demander au Service Worker de synchroniser
    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({
        type: 'SYNC_OFFLINE_QUEUE'
      })
    }

    // Enregistrer un background sync si supporté (best effort)
    if ('serviceWorker' in navigator) {
      try {
        const registration = await navigator.serviceWorker.ready
        if (registration?.sync) {
          registration.sync.register('offline-queue-sync').catch(() => {})
        }
      } catch { 
        // Ignore si non supporté
      }
    }
    
    return true
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la mise en queue:', error)
    return false
  }
}

/**
 * Récupère la queue offline - AUDIT 2025 : IndexedDB
 */
export async function getOfflineQueue() {
  try {
    const db = await openDB()
    
    if (db) {
      // Utiliser IndexedDB
      return new Promise((resolve) => {
        const transaction = db.transaction([STORE_NAME], 'readonly')
        const store = transaction.objectStore(STORE_NAME)
        const getAllRequest = store.getAll()
        
        getAllRequest.onsuccess = () => {
          resolve(getAllRequest.result || [])
        }
        getAllRequest.onerror = () => {
          logger.error('[OfflineQueue] Erreur récupération IndexedDB')
          resolve([])
        }
      })
    } else {
      // Fallback localStorage
      const stored = localStorage.getItem(QUEUE_KEY)
      return stored ? JSON.parse(stored) : []
    }
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la récupération:', error)
    return []
  }
}

/**
 * Sauvegarde la queue offline - AUDIT 2025 : IndexedDB
 */
export async function saveOfflineQueue(queue) {
  try {
    const db = await openDB()
    
    if (db) {
      // Utiliser IndexedDB
      return new Promise((resolve) => {
        const transaction = db.transaction([STORE_NAME], 'readwrite')
        const store = transaction.objectStore(STORE_NAME)
        
        // Vider le store et réinsérer
        store.clear().onsuccess = () => {
          queue.forEach(action => store.add(action))
          resolve(true)
        }
      })
    } else {
      // Fallback localStorage
      localStorage.setItem(QUEUE_KEY, JSON.stringify(queue))
      return true
    }
  } catch (error) {
    logger.error('[OfflineQueue] Erreur lors de la sauvegarde:', error)
    return false
  }
}

/**
 * Supprime une action de la queue - AUDIT 2025 : IndexedDB
 */
export async function removeFromQueue(actionId) {
  const db = await openDB()
  
  if (db) {
    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_NAME], 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      const deleteRequest = store.delete(actionId)
      deleteRequest.onsuccess = () => resolve(true)
      deleteRequest.onerror = () => resolve(false)
    })
  } else {
    // Fallback localStorage (synchrone)
    try {
      const stored = localStorage.getItem(QUEUE_KEY)
      const queue = stored ? JSON.parse(stored) : []
      const filtered = queue.filter(action => action.id !== actionId)
      localStorage.setItem(QUEUE_KEY, JSON.stringify(filtered))
      return filtered.length < queue.length
    } catch (error) {
      logger.error('[OfflineQueue] Erreur removeFromQueue localStorage:', error)
      return false
    }
  }
}

/**
 * Vide la queue - AUDIT 2025 : IndexedDB
 */
export async function clearQueue() {
  const db = await openDB()
  
  if (db) {
    return new Promise((resolve) => {
      const transaction = db.transaction([STORE_NAME], 'readwrite')
      const store = transaction.objectStore(STORE_NAME)
      store.clear().onsuccess = () => resolve(true)
      store.clear().onerror = () => resolve(false)
    })
  } else {
    localStorage.removeItem(QUEUE_KEY)
    return true
  }
}

/**
 * Vérifie si on est hors ligne
 * 🔥 AUDIT 2025 : Utilise navigator.onLine (le store réseau est utilisé directement dans les composants)
 */
export function isOffline() {
  // Utiliser navigator.onLine directement pour éviter les imports dynamiques
  // Les composants utilisent directement useNetworkStore pour un meilleur contrôle
  return typeof navigator !== 'undefined' ? !navigator.onLine : false
}

/**
 * Synchronise manuellement la queue offline - AUDIT 2025 : Amélioré
 */
export async function syncOfflineQueue() {
  const queue = await getOfflineQueue()
  if (queue.length === 0) return { successful: 0, failed: 0 }

  const successful = []
  const failed = []
  const db = await openDB()

  for (const action of queue) {
    try {
      // Limiter les retries (max 3)
      if (action.retries >= 3) {
        logger.warn(`[OfflineQueue] Action ${action.id} abandonnée après 3 tentatives`)
        removeFromQueue(action.id)
        continue
      }
      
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
      } else if (action.type === 'START_WALK') {
        // 🔥 AUDIT 2025 : Support démarrage de balade offline
        const { walkStatusApi } = await import('@/services/api')
        result = await walkStatusApi.updateStatus({
          pet_id: action.petId,
          status: 'walking_now',
          ...action.locationData
        })
      } else if (action.type === 'STOP_WALK') {
        // 🔥 AUDIT 2025 : Support arrêt de balade offline
        const { walkStatusApi } = await import('@/services/api')
        result = await walkStatusApi.updateStatus({
          pet_id: action.petId,
          status: 'offline'
        })
      } else if (action.type === 'MARK_NOTIFICATION_READ') {
        // HOTFIX 2025-12-11: Synchroniser les notifications marquées comme lues
        const { notificationApi } = await import('@/services/api')
        result = await notificationApi.markAsRead(action.notificationId)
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
        // Incrémenter retries
        if (db) {
          const transaction = db.transaction([STORE_NAME], 'readwrite')
          const store = transaction.objectStore(STORE_NAME)
          action.retries = (action.retries || 0) + 1
          store.put(action)
        }
        failed.push(action)
      }
    } catch (error) {
      logger.error('[OfflineQueue] Erreur lors de la synchronisation:', error)
      // Incrémenter retries
      if (db) {
        const transaction = db.transaction([STORE_NAME], 'readwrite')
        const store = transaction.objectStore(STORE_NAME)
        action.retries = (action.retries || 0) + 1
        store.put(action)
      }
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

  // AUDIT 2025 : Écouter les événements online/offline avec meilleure gestion et notification toast
  onlineHandler = async () => {
    logger.log('[OfflineQueue] Connexion rétablie, synchronisation...')
    
    // Importer toast dynamiquement pour éviter les erreurs si non disponible
    let toast = null
    try {
      const toastModule = await import('react-hot-toast')
      toast = toastModule.default
    } catch {
      // Toast non disponible, continuer sans
    }
    
    // Afficher un toast de synchronisation en cours
    if (toast) {
      toast.loading('Synchronisation des données...', { id: 'offline-sync' })
    }
    
    // Attendre un peu pour être sûr que la connexion est stable
    setTimeout(async () => {
      try {
        const result = await syncOfflineQueue()
        logger.log(`[OfflineQueue] ${result.successful} actions synchronisées, ${result.failed} échouées`)

        // Afficher un toast de résultat
        if (toast) {
          if (result.successful > 0) {
            toast.success(
              `${result.successful} action${result.successful > 1 ? 's' : ''} synchronisée${result.successful > 1 ? 's' : ''} avec succès`,
              { id: 'offline-sync', duration: 3000 }
            )
          } else if (result.failed > 0) {
            toast.error(
              `${result.failed} action${result.failed > 1 ? 's' : ''} n'a${result.failed > 1 ? 'ont' : ''} pas pu être synchronisée${result.failed > 1 ? 's' : ''}`,
              { id: 'offline-sync', duration: 5000 }
            )
          } else {
            toast.dismiss('offline-sync')
          }
        }

        // Notifier le Service Worker aussi
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.controller.postMessage({
            type: 'SYNC_OFFLINE_QUEUE'
          })
        }
      } catch (error) {
        logger.error('[OfflineQueue] Erreur lors de la synchronisation automatique:', error)
        if (toast) {
          toast.error('Erreur lors de la synchronisation', { id: 'offline-sync', duration: 5000 })
        }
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
          new Notification('INWOOF', {
            body: `${successful} action(s) synchronisée(s) avec succès`,
            icon: '/icon-192.png',
            tag: 'offline-sync'
          })
        }
      }

      if (event.data && event.data.type === 'SYNC_OFFLINE_QUEUE') {
        // Synchronisation demandée par le Service Worker (best effort)
        syncOfflineQueue().catch((error) => {
          logger.error('[OfflineQueue] Erreur sync via SW:', error)
        })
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

