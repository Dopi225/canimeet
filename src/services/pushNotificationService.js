import logger from '@/lib/logger'

/**
 * Service de gestion des Push Notifications natives
 * 
 * Utilise Web Push API pour recevoir des notifications même quand l'app est fermée
 * Intègre avec le système de notifications comportementales backend
 */
class PushNotificationService {
  constructor() {
    this.registration = null
    this.subscription = null
    this.isSupported = 'serviceWorker' in navigator && 'PushManager' in window
  }

  /**
   * Initialise le service de push notifications
   * 🔥 FIX : Ne demande PAS la permission automatiquement (violation des règles du navigateur)
   * La permission doit être demandée uniquement lors d'un geste utilisateur
   */
  async initialize() {
    if (!this.isSupported) {
      logger.warn('[PushNotification] Web Push API non supportée')
      return false
    }

    try {
      // Récupérer une registration fiable (getRegistration peut être null juste après boot).
      const existingRegistration = await navigator.serviceWorker.getRegistration()
      this.registration = existingRegistration || await navigator.serviceWorker.ready

      if (!this.registration) {
        logger.warn('[PushNotification] Service Worker non disponible')
        return false
      }

      // 🔥 FIX : Vérifier la permission actuelle SANS la demander
      // Ne pas appeler requestPermission() ici car cela doit être fait lors d'un geste utilisateur
      if ('Notification' in window) {
        const permission = Notification.permission
        if (permission === 'denied') {
          logger.warn('[PushNotification] Permission refusée:', permission)
          return false
        }
        // Si permission est 'default' ou 'granted', on continue
        // La demande de permission sera faite dans subscribe() lors d'un geste utilisateur
      }

      return true
    } catch (error) {
      logger.error('[PushNotification] Erreur initialisation:', error)
      return false
    }
  }

  /**
   * S'abonner aux push notifications
   * @param {string} userId - ID de l'utilisateur
   * @returns {Promise<boolean>} true si succès
   */
  async subscribe(userId) {
    if (!this.isSupported || !this.registration) {
      return false
    }

    // 🔥 FIX : Vérifier la permission avant de s'abonner
    if ('Notification' in window && Notification.permission !== 'granted') {
      logger.warn('[PushNotification] Permission non accordée:', Notification.permission)
      return false
    }

    try {
      // Vérifier si déjà abonné
      const existingSubscription = await this.registration.pushManager.getSubscription()
      if (existingSubscription) {
        this.subscription = existingSubscription
        // Mettre à jour côté serveur
        await this.updateSubscriptionOnServer(userId, existingSubscription)
        return true
      }

      // Récupérer les clés VAPID depuis le serveur
      const vapidPublicKey = await this.getVapidPublicKey()
      if (!vapidPublicKey) {
        logger.error('[PushNotification] Impossible de récupérer la clé VAPID')
        return false
      }

      // Convertir la clé VAPID au format ArrayBuffer
      const applicationServerKey = this.urlBase64ToUint8Array(vapidPublicKey)

      // S'abonner
      const subscription = await this.registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: applicationServerKey,
      })

      this.subscription = subscription

      // Enregistrer côté serveur
      await this.updateSubscriptionOnServer(userId, subscription)

      logger.log('[PushNotification] Abonnement réussi')
      return true
    } catch (error) {
      logger.error('[PushNotification] Erreur abonnement:', error)
      return false
    }
  }

  /**
   * Se désabonner des push notifications
   * @param {string} userId - ID de l'utilisateur
   * @returns {Promise<boolean>} true si succès
   */
  async unsubscribe(userId) {
    try {
      if (!this.registration) {
        const initialized = await this.initialize()
        if (!initialized) return false
      }

      const currentSubscription =
        this.subscription || await this.registration.pushManager.getSubscription()

      if (!currentSubscription) {
        await this.removeSubscriptionOnServer(userId)
        return true
      }

      const unsubscribed = await currentSubscription.unsubscribe()
      if (unsubscribed) {
        // Supprimer côté serveur
        await this.removeSubscriptionOnServer(userId, currentSubscription.endpoint)
        this.subscription = null
        logger.log('[PushNotification] Désabonnement réussi')
        return true
      }
      return false
    } catch (error) {
      logger.error('[PushNotification] Erreur désabonnement:', error)
      return false
    }
  }

  /**
   * Vérifier si l'utilisateur est abonné
   * @returns {Promise<boolean>}
   * 🔥 FIX : Initialise de manière lazy si nécessaire, sans demander la permission
   */
  async isSubscribed() {
    // Initialiser de manière lazy si pas encore fait (sans demander la permission)
    if (!this.registration) {
      const initialized = await this.initialize()
      if (!initialized) {
        return false
      }
    }

    try {
      const subscription = await this.registration.pushManager.getSubscription()
      return !!subscription
    } catch (error) {
      logger.error('[PushNotification] Erreur vérification:', error)
      return false
    }
  }

  /**
   * Récupérer la clé publique VAPID depuis le serveur
   * @returns {Promise<string|null>}
   */
  async getVapidPublicKey() {
    try {
      const { getApiPathPrefix } = await import('@/config/env.js')
      const prefix = typeof window !== 'undefined' ? getApiPathPrefix() : '/api'
      const response = await fetch(`${prefix}/push/vapid-public-key`, {
        credentials: 'include',
      })
      if (!response.ok) {
        throw new Error('Erreur récupération clé VAPID')
      }
      const data = await response.json()
      return data.data?.publicKey || null
    } catch (error) {
      logger.error('[PushNotification] Erreur récupération clé VAPID:', error)
      return null
    }
  }

  /**
   * Mettre à jour l'abonnement côté serveur
   * @param {string} userId - ID de l'utilisateur
   * @param {PushSubscription} subscription - Abonnement push
   */
  async updateSubscriptionOnServer(userId, subscription) {
    try {
      const subscriptionData = {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: this.arrayBufferToBase64(subscription.getKey('p256dh')),
          auth: this.arrayBufferToBase64(subscription.getKey('auth')),
        },
      }

      const { getApiPathPrefix } = await import('@/config/env.js')
      const prefix = typeof window !== 'undefined' ? getApiPathPrefix() : '/api'
      const response = await fetch(`${prefix}/push/subscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          user_id: userId,
          subscription: subscriptionData,
        }),
      })

      if (!response.ok) {
        throw new Error('Erreur enregistrement abonnement')
      }

      logger.log('[PushNotification] Abonnement enregistré côté serveur')
    } catch (error) {
      logger.error('[PushNotification] Erreur enregistrement serveur:', error)
      throw error
    }
  }

  /**
   * Supprimer l'abonnement côté serveur
   * @param {string} userId - ID de l'utilisateur
   */
  async removeSubscriptionOnServer(userId, endpoint = null) {
    try {
      const { getApiPathPrefix } = await import('@/config/env.js')
      const prefix = typeof window !== 'undefined' ? getApiPathPrefix() : '/api'
      const response = await fetch(`${prefix}/push/unsubscribe`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          user_id: userId,
          endpoint,
        }),
      })

      if (!response.ok) {
        throw new Error('Erreur suppression abonnement')
      }

      logger.log('[PushNotification] Abonnement supprimé côté serveur')
    } catch (error) {
      logger.error('[PushNotification] Erreur suppression serveur:', error)
    }
  }

  /**
   * Convertir une clé VAPID base64 en Uint8Array
   * @param {string} base64String
   * @returns {Uint8Array}
   */
  urlBase64ToUint8Array(base64String) {
    const padding = '='.repeat((4 - (base64String.length % 4)) % 4)
    const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/')
    const rawData = window.atob(base64)
    const outputArray = new Uint8Array(rawData.length)

    for (let i = 0; i < rawData.length; ++i) {
      outputArray[i] = rawData.charCodeAt(i)
    }
    return outputArray
  }

  /**
   * Convertir un ArrayBuffer en base64
   * @param {ArrayBuffer} buffer
   * @returns {string}
   */
  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer)
    let binary = ''
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i])
    }
    return window.btoa(binary)
  }
}

// Export singleton
export default new PushNotificationService()

