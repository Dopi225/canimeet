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
  const [isPermissionDenied, setIsPermissionDenied] = useState(false)

  // Vérifier le support et l'état initial
  // 🔥 FIX : Ne pas initialiser automatiquement au montage pour éviter la violation de permission
  // L'initialisation se fera de manière  lazy lors du premier appel à subscribe()
  useEffect(() => {
    const checkSupport = async () => {
      setIsSupported(pushNotificationService.isSupported)

      if (!pushNotificationService.isSupported) {
        return
      }

      // Vérifier la permission (sans la demander)
      let currentPermission = 'default'
      if ('Notification' in window) {
        currentPermission = Notification.permission
        setPermission(currentPermission)
        setIsPermissionDenied(currentPermission === 'denied')
      }

      // 🔥 FIX : Vérifier l'état d'abonnement seulement si la permission est déjà accordée
      // Cela évite la violation "Only request notification permission in response to a user gesture"
      // Si la permission est 'granted', on peut vérifier l'état d'abonnement de manière lazy
      if (currentPermission === 'granted') {
        try {
          const initialized = await pushNotificationService.initialize()
          if (initialized) {
            const subscribed = await pushNotificationService.isSubscribed()
            setIsSubscribed(subscribed)
          }
        } catch (error) {
          logger.error('[usePushNotifications] Erreur vérification abonnement:', error)
        }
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
      // 🔥 FIX : Initialiser le service de manière lazy (seulement lors d'un geste utilisateur)
      // Cela évite la violation "Only request notification permission in response to a user gesture"
      const initialized = await pushNotificationService.initialize()
      if (!initialized) {
        toast.error('Impossible d\'initialiser les notifications push')
        setIsLoading(false)
        return false
      }

      // Demander la permission si nécessaire (seulement lors d'un geste utilisateur)
      if (permission === 'denied') {
        toast.error('Notifications bloquées. Activez-les dans les paramètres du navigateur.')
        setIsPermissionDenied(true)
        setIsLoading(false)
        return false
      }

      if (permission === 'default') {
        const newPermission = await Notification.requestPermission()
        setPermission(newPermission)
        setIsPermissionDenied(newPermission === 'denied')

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
    isPermissionDenied,
    subscribe,
    unsubscribe,
  }
}

