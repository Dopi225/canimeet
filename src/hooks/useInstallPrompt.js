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
  const autoPromptTimeoutRef = useRef(null)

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
      setIsInstallable(true)
      logger.log('[InstallPrompt] App installable, prompt stocké')
      
      // 🔥 FIX : Empêcher le prompt par défaut seulement si on va le montrer rapidement
      // Sinon, laisser le navigateur gérer le prompt automatiquement
      // On va montrer le prompt automatiquement après 30 secondes si l'utilisateur n'a pas interagi
      e.preventDefault()
      
      // 🔥 FIX : Montrer le prompt automatiquement après 30 secondes si pas encore montré
      // Cela évite l'avertissement du navigateur "preventDefault() called but prompt() never called"
      if (autoPromptTimeoutRef.current) {
        clearTimeout(autoPromptTimeoutRef.current)
      }
      
      autoPromptTimeoutRef.current = setTimeout(() => {
        // Vérifier si le prompt est toujours disponible et que l'app n'est pas installée
        setDeferredPrompt(currentPrompt => {
          if (currentPrompt && !window.matchMedia('(display-mode: standalone)').matches) {
            logger.log('[InstallPrompt] Affichage automatique du prompt après 30s')
            try {
              const prompt = currentPrompt
              prompt.prompt()
              prompt.userChoice.then(({ outcome }) => {
                logger.log('[InstallPrompt] Résultat prompt automatique:', outcome)
                if (outcome === 'accepted') {
                  setIsInstalled(true)
                }
                setDeferredPrompt(null)
                setIsInstallable(false)
                // Nettoyer le timeout
                if (autoPromptTimeoutRef.current) {
                  clearTimeout(autoPromptTimeoutRef.current)
                  autoPromptTimeoutRef.current = null
                }
              }).catch(err => {
                logger.error('[InstallPrompt] Erreur prompt automatique:', err)
                setDeferredPrompt(null)
                setIsInstallable(false)
              })
            } catch (error) {
              logger.error('[InstallPrompt] Erreur lors du prompt automatique:', error)
              // En cas d'erreur, ne pas réinitialiser le prompt pour permettre un retry
            }
          }
          return currentPrompt
        })
      }, 30000) // 30 secondes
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
      // Nettoyer le timeout si le composant est démonté
      if (autoPromptTimeoutRef.current) {
        clearTimeout(autoPromptTimeoutRef.current)
        autoPromptTimeoutRef.current = null
      }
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
      // 🔥 FIX : Annuler le timeout automatique si l'utilisateur déclenche manuellement
      if (autoPromptTimeoutRef.current) {
        clearTimeout(autoPromptTimeoutRef.current)
        autoPromptTimeoutRef.current = null
      }
      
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

