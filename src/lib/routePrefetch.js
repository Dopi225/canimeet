/**
 * Prefetch des routes critiques - best effort
 * Evite de précharger sur connexions lentes ou data saver
 */
export function prefetchCriticalRoutes(isAuthenticated) {
  if (typeof window === 'undefined') return

  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
  const effectiveType = connection?.effectiveType || ''
  const saveData = connection?.saveData || false

  if (saveData || effectiveType.includes('2g')) return

  if (!isAuthenticated) {
    import('../pages/Landing/Landing')
    return
  }

  import('../pages/NearMe/NearMeHub')
  import('../pages/Matching/Matching')
  import('../pages/Chat/Chat')
  import('../pages/Matches/Matches')
  import('../pages/Likes/Likes')
  import('../pages/Activities/Activities')
}

export function prefetchOnIdle(callback) {
  if (typeof window === 'undefined') return

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => callback(), { timeout: 2000 })
  } else {
    setTimeout(() => callback(), 1000)
  }
}
