/**
 * Utilitaires d'optimisation d'images - AUDIT 2025
 * Améliore les performances en générant des URLs optimisées
 */

/**
 * Génère un srcset responsive pour une image
 * @param {string} imageUrl - URL de base de l'image
 * @param {number[]} widths - Largeurs disponibles (ex: [200, 400, 800, 1200])
 * @returns {string} srcset string
 */
export function generateSrcSet(imageUrl, widths = [200, 400, 800, 1200]) {
  if (!imageUrl) return ''
  
  return widths
    .map(width => `${getOptimizedImageUrl(imageUrl, width)} ${width}w`)
    .join(', ')
}

/**
 * Génère un attribut sizes pour responsive images
 * @param {Object} breakpoints - Points de rupture (ex: { mobile: 400, tablet: 800, desktop: 1200 })
 * @returns {string} sizes string
 */
export function generateSizes(breakpoints = { mobile: 400, tablet: 800, desktop: 1200 }) {
  return `(max-width: ${breakpoints.mobile}px) ${breakpoints.mobile}px, (max-width: ${breakpoints.tablet}px) ${breakpoints.tablet}px, ${breakpoints.desktop}px`
}

/**
 * Génère une URL d'image optimisée avec paramètres de taille
 * @param {string} imageUrl - URL de base
 * @param {number} width - Largeur souhaitée
 * @param {string} format - Format souhaité (webp, jpeg, png)
 * @returns {string} URL optimisée
 */
export function getOptimizedImageUrl(imageUrl, width = null, format = 'webp') {
  if (!imageUrl) return null
  
  // Si l'URL commence par /uploads, ajouter /api devant
  let processedUrl = imageUrl
  if (imageUrl.startsWith('/uploads')) {
    processedUrl = `/api${imageUrl}`
  }
  
  // Ajouter paramètres d'optimisation si backend les supporte
  const params = new URLSearchParams()
  if (width) {
    params.append('w', width)
  }
  if (format) {
    params.append('format', format)
  }
  params.append('quality', '85') // Qualité optimale
  
  const separator = processedUrl.includes('?') ? '&' : '?'
  return processedUrl + separator + params.toString()
}

/**
 * Détecte le support WebP du navigateur
 * @returns {Promise<boolean>} true si WebP est supporté
 */
export function supportsWebP() {
  return new Promise((resolve) => {
    const webP = new Image()
    webP.onload = webP.onerror = () => {
      resolve(webP.height === 2)
    }
    webP.src = 'data:image/webp;base64,UklGRjoAAABXRUJQVlA4IC4AAACyAgCdASoCAAIALmk0mk0iIiIiIgBoSygABc6WWgAA/veff/0PP8bA//LwYAAA'
  })
}

/**
 * Détecte le support AVIF du navigateur
 * @returns {Promise<boolean>} true si AVIF est supporté
 */
export function supportsAVIF() {
  return new Promise((resolve) => {
    const avif = new Image()
    avif.onload = avif.onerror = () => {
      resolve(avif.height === 2)
    }
    avif.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgABogQEAwgMg8f8D///8WfhwB8+ErK42A='
  })
}

/**
 * Retourne le meilleur format d'image supporté par le navigateur
 * @returns {Promise<string>} Format optimal (avif, webp, ou original)
 */
export async function getBestImageFormat() {
  if (await supportsAVIF()) {
    return 'avif'
  }
  if (await supportsWebP()) {
    return 'webp'
  }
  return 'jpeg' // Fallback
}

/**
 * Génère une URL d'image avec le meilleur format supporté
 * @param {string} imageUrl - URL de base
 * @param {number} width - Largeur souhaitée
 * @returns {Promise<string>} URL optimisée
 */
export async function getBestImageUrl(imageUrl, width = null) {
  if (!imageUrl) return null
  
  const format = await getBestImageFormat()
  return getOptimizedImageUrl(imageUrl, width, format)
}

