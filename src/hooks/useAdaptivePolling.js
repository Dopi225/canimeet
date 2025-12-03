import { useEffect, useRef, useState } from 'react'

/**
 * Hook pour gérer le polling adaptatif basé sur l'activité de l'utilisateur
 * Ralentit le polling quand l'utilisateur n'est pas actif
 */
export function useAdaptivePolling(isActive = true, baseInterval = 10000) {
  // Initialiser l'intervalle avec la valeur adaptée selon isActive
  const [interval, setInterval] = useState(isActive ? baseInterval : baseInterval * 3)
  const lastActivityRef = useRef(0)
  const timeoutRef = useRef(null)
  const isInitializedRef = useRef(false)

  useEffect(() => {
    // Initialiser lastActivityRef une seule fois
    if (!isInitializedRef.current) {
      lastActivityRef.current = Date.now()
      isInitializedRef.current = true
    }

    if (!isActive) {
      // Utiliser setTimeout pour éviter l'appel synchrone de setState
      const timeoutId = setTimeout(() => {
        setInterval(baseInterval * 3) // Ralentir de 3x si inactif
      }, 0)
      return () => clearTimeout(timeoutId)
    }

    // Détecter l'activité de l'utilisateur
    const handleActivity = () => {
      lastActivityRef.current = Date.now()
      setInterval(baseInterval) // Intervalle normal quand actif
      
      // Réinitialiser le timeout
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
      
      // Ralentir après 30 secondes d'inactivité
      timeoutRef.current = setTimeout(() => {
        setInterval(baseInterval * 2) // Ralentir de 2x après inactivité
      }, 30000)
    }

    // Événements d'activité
    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click']
    events.forEach(event => {
      window.addEventListener(event, handleActivity, { passive: true })
    })

    // Vérifier la visibilité de la page
    const handleVisibilityChange = () => {
      if (document.hidden) {
        setInterval(baseInterval * 5) // Ralentir beaucoup quand la page est cachée
      } else {
        setInterval(baseInterval) // Reprendre l'intervalle normal
        handleActivity()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      events.forEach(event => {
        window.removeEventListener(event, handleActivity)
      })
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [isActive, baseInterval])

  return interval
}

