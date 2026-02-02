import { useState, useEffect, useRef } from 'react'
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
  const promptRef = useRef(null)
  const interactionCountRef = useRef(0)
  const autoPromptedRef = useRef(false)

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
      // 🔥 FIX : Ne pas empêcher le prompt par défaut si on ne le montre pas rapidement
      // Le navigateur se plaint si on appelle preventDefault() mais ne montre jamais le prompt
      // Solution : Ne pas empêcher le prompt par défaut, laisser le navigateur le gérer
      // OU montrer le prompt automatiquement après un délai raisonnable
      
      // Stocker l'événement pour l'utiliser plus tard
      setDeferredPrompt(e)
      promptRef.current = e
      setIsInstallable(true)
      logger.log('[InstallPrompt] App installable, prompt stocké')
      
      e.preventDefault()
    }

    // Écouter l'événement appinstalled
    const handleAppInstalled = () => {
      setIsInstalled(true)
      setIsInstallable(false)
      setDeferredPrompt(null)
      logger.log('[InstallPrompt] App installée')
    }

    const tryAutoPrompt = () => {
      if (autoPromptedRef.current) return
      if (!promptRef.current) return
      if (window.matchMedia('(display-mode: standalone)').matches) return

      autoPromptedRef.current = true
      try {
        promptRef.current.prompt()
        promptRef.current.userChoice.then(({ outcome }) => {
          logger.log('[InstallPrompt] Résultat prompt auto:', outcome)
          if (outcome === 'accepted') {
            setIsInstalled(true)
          }
          setDeferredPrompt(null)
          promptRef.current = null
          setIsInstallable(false)
        }).catch(err => {
          logger.error('[InstallPrompt] Erreur prompt auto:', err)
        })
      } catch (error) {
        logger.error('[InstallPrompt] Erreur lors du prompt auto:', error)
      }
    }

    const handleInteraction = () => {
      interactionCountRef.current += 1
      if (interactionCountRef.current >= 3) {
        tryAutoPrompt()
      }
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
    window.addEventListener('appinstalled', handleAppInstalled)
    window.addEventListener('click', handleInteraction, { passive: true })
    window.addEventListener('touchstart', handleInteraction, { passive: true })
    window.addEventListener('scroll', handleInteraction, { passive: true })

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt)
      window.removeEventListener('appinstalled', handleAppInstalled)
      window.removeEventListener('click', handleInteraction)
      window.removeEventListener('touchstart', handleInteraction)
      window.removeEventListener('scroll', handleInteraction)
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
      promptRef.current = null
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

