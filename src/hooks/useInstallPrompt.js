import { useState, useEffect } from 'react'
import logger from '@/lib/logger'

/**
 * Hook pour gérer l'installation PWA
 * 
 * Détecte le beforeinstallprompt et permet de déclencher
 * l'installation au bon moment (après 2-3 utilisations de "Je sors")
 */
export function useInstallPrompt() {
  const [deferredPrompt, setDeferredPrompt] = useState(null)
  const [isInstallable, setIsInstallable] = useState(false)
  const [isInstalled, setIsInstalled] = useState(false)

  useEffect(() => {
    // Vérifier si l'app est déjà installée
    if (window.matchMedia('(display-mode: standalone)').matches) {
      setTimeout(() => {
        setIsInstalled(true)
      }, 0)
      return
    }

    // Écouter l'événement beforeinstallprompt
    const handleBeforeInstallPrompt = (e) => {
      // Empêcher l'affichage automatique du prompt
      e.preventDefault()
      // Stocker l'événement pour l'utiliser plus tard
      setDeferredPrompt(e)
      setIsInstallable(true)
      logger.log('[InstallPrompt] App installable, prompt stocké')
    }

    // Écouter l'événement appinstalled
    const handleAppInstalled = () => {
      setIsInstalled(true)
      setIsInstallable(false)
      setDeferredPrompt(null)
      logger.log('[InstallPrompt] App installée')
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
    }
  }, [])

  /**
   * Déclencher l'installation
   * @returns {Promise<boolean>} true si installation réussie
   */
  const promptInstall = async () => {
    if (!deferredPrompt) {
      logger.warn('[InstallPrompt] Pas de prompt disponible')
      return false
    }

    try {
      // Afficher le prompt d'installation
      deferredPrompt.prompt()
      
      // Attendre la réponse de l'utilisateur
      const { outcome } = await deferredPrompt.userChoice
      
      logger.log('[InstallPrompt] Résultat:', outcome)
      
      // Réinitialiser le prompt
      setDeferredPrompt(null)
      setIsInstallable(false)
      
      return outcome === 'accepted'
    } catch (error) {
      logger.error('[InstallPrompt] Erreur lors du prompt:', error)
      return false
    }
  }

  return {
    isInstallable,
    isInstalled,
    promptInstall,
  }
}

