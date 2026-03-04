import { useLayoutEffect } from 'react'
import { useLocation } from 'react-router-dom'

/**
 * Scroll en haut à chaque changement de route.
 * useLayoutEffect + scroll synchrone pour éviter le flash blanc quand on est en bas de page.
 * Un seul conteneur scrollé : .layout .main si présent, sinon window.
 */
export default function ScrollToTop() {
  const { pathname } = useLocation()

  useLayoutEffect(() => {
    const main = document.querySelector('.layout .main')
    if (main) {
      main.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    } else {
      window.scrollTo({ top: 0, left: 0, behavior: 'instant' })
    }
  }, [pathname])

  return null
}
