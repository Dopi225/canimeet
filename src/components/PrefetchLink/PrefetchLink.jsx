import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'

/**
 * Composant Link avec prefetch automatique
 * Précharge les routes quand l'utilisateur survole le lien
 */
export default function PrefetchLink({ to, children, ...props }) {
  const linkRef = useRef(null)
  const prefetchedRef = useRef(false)

  useEffect(() => {
    const link = linkRef.current
    if (!link) return

    const handleMouseEnter = () => {
      if (prefetchedRef.current) return
      
      // Précharger le chunk de la route
      const routePath = typeof to === 'string' ? to : to.pathname || '/'
      
      // Utiliser le prefetch du navigateur si disponible
      const linkElement = document.createElement('link')
      linkElement.rel = 'prefetch'
      linkElement.href = routePath
      linkElement.as = 'document'
      document.head.appendChild(linkElement)
      
      prefetchedRef.current = true
    }

    link.addEventListener('mouseenter', handleMouseEnter, { passive: true })

    return () => {
      link.removeEventListener('mouseenter', handleMouseEnter)
    }
  }, [to])

  return (
    <Link ref={linkRef} to={to} {...props}>
      {children}
    </Link>
  )
}

