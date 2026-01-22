import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Composant qui scroll automatiquement en haut de la page lors des changements de route
 */
export default function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    // 🔥 FIX P2 : Scroll smooth pour transition plus fluide entre pages
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'smooth' // Transition douce pour meilleure UX
    })
  }, [pathname])

  return null
}
