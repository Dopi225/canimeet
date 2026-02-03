import { useEffect, useRef, useState } from 'react'

/**
 * Hook pour gérer le polling adaptatif basé sur l'activité de l'utilisateur
 * Ralentit le polling quand l'utilisateur n'est pas actif
 */
/**
 * Hook pour le polling adaptatif : réduit la fréquence quand l'onglet est caché ou l'utilisateur inactif.
 * Évite de gaspiller batterie et réseau en arrière-plan.
 */
export function useAdaptivePolling(isActive = true, baseInterval = 10000) {
  const [pollingInterval, setPollingInterval] = useState(isActive ? baseInterval : baseInterval * 3)
  const lastActivityRef = useRef(0)
  const timeoutRef = useRef(null)
  const isInitializedRef = useRef(false)

  useEffect(() => {
    if (!isInitializedRef.current) {
      lastActivityRef.current = Date.now()
      isInitializedRef.current = true
    }

    if (!isActive) {
      const timeoutId = setTimeout(() => setPollingInterval(baseInterval * 3), 0)
      return () => clearTimeout(timeoutId)
    }

    const handleActivity = () => {
      lastActivityRef.current = Date.now()
      setPollingInterval(baseInterval)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
      timeoutRef.current = setTimeout(() => setPollingInterval(baseInterval * 2), 30000)
    }

    const events = ['mousedown', 'mousemove', 'keypress', 'scroll', 'touchstart', 'click']
    events.forEach((event) => window.addEventListener(event, handleActivity, { passive: true }))

    const handleVisibilityChange = () => {
      if (document.hidden) {
        setPollingInterval(baseInterval * 5)
      } else {
        setPollingInterval(baseInterval)
        handleActivity()
      }
    }
    document.addEventListener('visibilitychange', handleVisibilityChange)

    return () => {
      events.forEach((event) => window.removeEventListener(event, handleActivity))
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      if (timeoutRef.current) clearTimeout(timeoutRef.current)
    }
  }, [isActive, baseInterval])

  return pollingInterval
}

