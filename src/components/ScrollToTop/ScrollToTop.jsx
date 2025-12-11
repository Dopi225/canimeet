import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Composant qui scroll automatiquement en haut de la page lors des changements de route
 */
export default function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    // Scroll immédiat en haut de la page lors du changement de route
    window.scrollTo({
      top: 0,
      left: 0,
      behavior: 'instant' // Comportement instantané pour une meilleure UX
    })
  }, [pathname])

  return null
}
