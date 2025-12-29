import { useState, useEffect, useCallback } from 'react'
import { useAuthStore } from '@/store/authStore'
import pushNotificationService from '@/services/pushNotificationService'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'

/**
 * Hook pour gérer les Push Notifications natives
 * 
 * Gère l'abonnement/désabonnement et l'état des notifications push
 */
export function usePushNotifications() {
  const { user } = useAuthStore()
  const [isSupported, setIsSupported] = useState(false)
  const [isSubscribed, setIsSubscribed] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [permission, setPermission] = useState('default')

  // Vérifier le support et l'état initial
  useEffect(() => {
    const checkSupport = async () => {
      setIsSupported(pushNotificationService.isSupported)

      if (!pushNotificationService.isSupported) {
        return
      }

      // Vérifier la permission
      if ('Notification' in window) {
        setPermission(Notification.permission)
      }

      // Initialiser le service
      const initialized = await pushNotificationService.initialize()
      if (initialized) {
        // Vérifier si déjà abonné
        const subscribed = await pushNotificationService.isSubscribed()
        setIsSubscribed(subscribed)
      }
    }

    checkSupport()
  }, [])

  /**
   * S'abonner aux push notifications
   */
  const subscribe = useCallback(async () => {
    if (!user?.id) {
      toast.error('Vous devez être connecté')
      return false
    }

    if (!isSupported) {
      toast.error('Les notifications push ne sont pas supportées sur votre appareil')
      return false
    }

    setIsLoading(true)

    try {
      // Demander la permission si nécessaire
      if (permission === 'default') {
        const newPermission = await Notification.requestPermission()
        setPermission(newPermission)

        if (newPermission !== 'granted') {
          toast.error('Permission refusée. Activez les notifications dans les paramètres de votre navigateur.')
          setIsLoading(false)
          return false
        }
      }

      // S'abonner
      const success = await pushNotificationService.subscribe(user.id)
      
      if (success) {
        setIsSubscribed(true)
        toast.success('Notifications activées ! Vous recevrez des alertes même quand l\'app est fermée.')
        return true
      } else {
        toast.error('Erreur lors de l\'activation des notifications')
        return false
      }
    } catch (error) {
      logger.error('[usePushNotifications] Erreur abonnement:', error)
      toast.error('Erreur lors de l\'activation des notifications')
      return false
    } finally {
      setIsLoading(false)
    }
  }, [user, isSupported, permission])

  /**
   * Se désabonner des push notifications
   */
  const unsubscribe = useCallback(async () => {
    if (!user?.id) {
      return false
    }

    setIsLoading(true)

    try {
      const success = await pushNotificationService.unsubscribe(user.id)
      
      if (success) {
        setIsSubscribed(false)
        toast.success('Notifications désactivées')
        return true
      } else {
        toast.error('Erreur lors de la désactivation')
        return false
      }
    } catch (error) {
      logger.error('[usePushNotifications] Erreur désabonnement:', error)
      toast.error('Erreur lors de la désactivation')
      return false
    } finally {
      setIsLoading(false)
    }
  }, [user])

  return {
    isSupported,
    isSubscribed,
    isLoading,
    permission,
    subscribe,
    unsubscribe,
  }
}

