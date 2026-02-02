/**
 * Monitoring des performances Web Vitals
 * Collecte les métriques Core Web Vitals et les envoie au backend
 */

import logger from './logger.js'

const PERF_ENDPOINT = import.meta.env.VITE_PERF_ENDPOINT || ''
const PERF_SAMPLE_RATE = Math.min(
  Math.max(parseFloat(import.meta.env.VITE_PERF_SAMPLE_RATE || '1'), 0),
  1
)
 
/**
 * Mesure et envoie les Web Vitals
 */
export function initPerformanceMonitoring() {
  if (typeof window === 'undefined') return

  // Mesurer LCP (Largest Contentful Paint)
  if ('PerformanceObserver' in window) {
    try {
      const lcpObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries()
        const lastEntry = entries[entries.length - 1]
        
        // LCP doit être < 2.5s pour être bon
        const lcp = lastEntry.renderTime || lastEntry.loadTime
        if (lcp) {
          sendMetric('LCP', lcp)
        }
      })
      
      lcpObserver.observe({ entryTypes: ['largest-contentful-paint'] })
    } catch (e) {
      logger.warn('LCP observer non supporté:', e)
    }

    // Mesurer FID (First Input Delay)
    try {
      const fidObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries()
        entries.forEach((entry) => {
          // FID doit être < 100ms pour être bon
          const fid = entry.processingStart - entry.startTime
          if (fid) {
            sendMetric('FID', fid)
          }
        })
      })
      
      fidObserver.observe({ entryTypes: ['first-input'] })
    } catch (e) {
      logger.warn('FID observer non supporté:', e)
    }

    // Mesurer CLS (Cumulative Layout Shift)
    try {
      let clsValue = 0
      const clsObserver = new PerformanceObserver((list) => {
        const entries = list.getEntries()
        entries.forEach((entry) => {
          if (!entry.hadRecentInput) {
            clsValue += entry.value
          }
        })
        
        // CLS doit être < 0.1 pour être bon
        sendMetric('CLS', clsValue)
      })
      
      clsObserver.observe({ entryTypes: ['layout-shift'] })
    } catch (e) {
      logger.warn('CLS observer non supporté:', e)
    }
  }

  // Mesurer le temps de chargement de la page
  window.addEventListener('load', () => {
    const perfData = window.performance.timing
    const pageLoadTime = perfData.loadEventEnd - perfData.navigationStart
    
    if (pageLoadTime) {
      sendMetric('PageLoad', pageLoadTime)
    }
  })
}

/**
 * Envoie une métrique au backend (optionnel)
 * @param {string} name - Nom de la métrique
 * @param {number} value - Valeur de la métrique
 */
function sendMetric(name, value) {
  // Logger en développement
  if (import.meta.env.DEV) {
    logger.debug(`[Performance] ${name}: ${value}ms`)
  }

  if (!import.meta.env.PROD || value <= 0) return
  if (!PERF_ENDPOINT) return
  if (Math.random() > PERF_SAMPLE_RATE) return

  const payload = JSON.stringify({
    metric: name,
    value,
    ts: Date.now(),
    path: window.location.pathname
  })

  try {
    if (navigator.sendBeacon) {
      navigator.sendBeacon(PERF_ENDPOINT, payload)
    } else {
      fetch(PERF_ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: payload,
        keepalive: true
      }).catch(() => {})
    }
  } catch {
    // Ne pas interrompre l'app si la télémétrie échoue
  }
}

/**
 * Mesure le temps d'exécution d'une fonction
 * @param {string} name - Nom de l'opération
 * @param {Function} fn - Fonction à mesurer
 * @returns {Promise} Résultat de la fonction
 */
export async function measurePerformance(name, fn) {
  const start = performance.now()
  try {
    const result = await fn()
    const duration = performance.now() - start
    if (import.meta.env.DEV) {
      logger.debug(`[Performance] ${name}: ${duration.toFixed(2)}ms`)
    }
    return result
  } catch (error) {
    const duration = performance.now() - start
    logger.error(`[Performance] ${name} failed after ${duration.toFixed(2)}ms:`, error)
    throw error
  }
}

