/**
 * Utilitaires généraux pour l'application
 */

/**
 * Debounce : exécute une fonction après un délai, annule les appels précédents
 * @param {Function} func - Fonction à débouncer
 * @param {number} wait - Délai en millisecondes
 * @returns {Function} Fonction débouncée
 */
export function debounce(func, wait) {
  let timeout
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout)
      func(...args)
    }
    clearTimeout(timeout)
    timeout = setTimeout(later, wait)
  }
}
 
/**
 * Throttle : limite l'exécution d'une fonction à une fois par période
 * @param {Function} func - Fonction à throttler
 * @param {number} limit - Limite en millisecondes
 * @returns {Function} Fonction throttlée
 */
export function throttle(func, limit) {
  let inThrottle
  return function executedFunction(...args) {
    if (!inThrottle) {
      func.apply(this, args)
      inThrottle = true
      setTimeout(() => {
        inThrottle = false
      }, limit)
    }
  }
}

/**
 * Retry avec backoff exponentiel - AUDIT 2025 : Optimisé avec maxDelay
 * @param {Function} fn - Fonction à réessayer
 * @param {number} maxRetries - Nombre maximum de tentatives
 * @param {number} initialDelay - Délai initial en ms
 * @param {number} maxDelay - Délai maximum en ms (évite délais trop longs)
 * @returns {Promise} Promesse résolue ou rejetée
 */
export async function retryWithBackoff(fn, maxRetries = 3, initialDelay = 1000, maxDelay = 10000) {
  let lastError
  
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn()
    } catch (error) {
      lastError = error
      
      if (attempt < maxRetries) {
        // Backoff exponentiel avec limite maxDelay pour éviter délais trop longs
        const delay = Math.min(initialDelay * Math.pow(2, attempt), maxDelay)
        await new Promise(resolve => setTimeout(resolve, delay))
      }
    }
  }
  
  throw lastError
}

/**
 * Décode les entités HTML dans une chaîne (ex. &#039; → ', &amp;#039; → ')
 * Gère le double encodage. À utiliser pour l’affichage de textes venant du back (description, etc.).
 * @param {string} str - Chaîne potentiellement encodée
 * @returns {string} Chaîne décodée (ou str si pas une string)
 */
export function decodeHtmlEntities(str) {
  if (typeof str !== 'string') return str
  const named = {
    '&amp;': '&',
    '&apos;': "'",
    '&#39;': "'",
    '&quot;': '"',
    '&lt;': '<',
    '&gt;': '>',
  }
  let out = str
  for (let round = 0; round < 5; round++) {
    const prev = out
    Object.entries(named).forEach(([entity, char]) => {
      out = out.replace(new RegExp(entity.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), char)
    })
    out = out.replace(/&#(\d+);/g, (_, code) => String.fromCharCode(parseInt(code, 10)))
    out = out.replace(/&#x([0-9a-fA-F]+);/g, (_, code) => String.fromCharCode(parseInt(code, 16)))
    if (out === prev) break
  }
  return out
}

/**
 * Détecte si le navigateur supporte WebP
 * @returns {Promise<boolean>} True si WebP est supporté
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
 * Détecte si le navigateur supporte AVIF
 * @returns {Promise<boolean>} True si AVIF est supporté
 */
export function supportsAVIF() {
  return new Promise((resolve) => {
    const avif = new Image()
    avif.onload = avif.onerror = () => {
      resolve(avif.height === 1)
    }
    avif.src = 'data:image/avif;base64,AAAAIGZ0eXBhdmlmAAAAAGF2aWZtaWYxbWlhZk1BMUIAAADybWV0YQAAAAAAAAAoaGRscgAAAAAAAAAAcGljdAAAAAAAAAAAAAAAAGxpYmF2aWYAAAAADnBpdG0AAAAAAAEAAAAeaWxvYwAAAABEAAABAAEAAAABAAABGgAAAB0AAAAoaWluZgAAAAAAAQAAABppbmZlAgAAAAABAABhdjAxQ29sb3IAAAAAamlwcnAAAABLaXBjbwAAABRpc3BlAAAAAAAAAAIAAAACAAAAEHBpeGkAAAAAAwgICAAAAAxhdjFDgQ0MAAAAABNjb2xybmNseAACAAIAAYAAAAAXaXBtYQAAAAAAAAABAAEEAQKDBAAAACVtZGF0EgAKCBgABogQEAwgMg8f8D///8WfwxBAA+++6EAAAD5pkZ8AAAAGm1wcnQAAAAA'
  })
}

/**
 * Obtient l'URL optimisée d'une image avec support WebP/AVIF
 * @param {string} imageUrl - URL de l'image originale
 * @param {string} format - Format souhaité ('webp', 'avif', ou 'original')
 * @returns {string} URL optimisée
 */
export function getOptimizedImageUrl(imageUrl, format = 'webp') {
  if (!imageUrl) return null
  
  // Si l'URL contient déjà un format, la retourner telle quelle
  if (imageUrl.includes('.webp') || imageUrl.includes('.avif')) {
    return imageUrl
  }
  
  // Ajouter le paramètre de format ou modifier l'extension
  if (format === 'webp' && !imageUrl.includes('.webp')) {
    return imageUrl.replace(/\.(jpg|jpeg|png|gif)$/i, '.webp')
  }
  
  if (format === 'avif' && !imageUrl.includes('.avif')) {
    return imageUrl.replace(/\.(jpg|jpeg|png|gif|webp)$/i, '.avif')
  }
  
  return imageUrl
}

/**
 * Valide un fichier uploadé de manière stricte
 * @param {File} file - Fichier à valider
 * @param {object} options - Options de validation
 * @returns {object} { valid: boolean, error?: string }
 */
export function validateUploadedFile(file, options = {}) {
  const {
    // Limite relevée côté client : une compression sera appliquée avant l'upload
    maxSize = 15 * 1024 * 1024, // 15MB par défaut
    allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'],
    allowedExtensions = ['jpg', 'jpeg', 'png', 'gif', 'webp'],
  } = options

  // Vérifier que c'est un fichier
  if (!(file instanceof File)) {
    return { valid: false, error: 'Fichier invalide' }
  }

  // Vérifier la taille
  if (file.size > maxSize) {
    const maxSizeMB = (maxSize / (1024 * 1024)).toFixed(1)
    return { valid: false, error: `Le fichier est trop volumineux (max ${maxSizeMB} Mo)` }
  }

  // Vérifier le type MIME
  if (!allowedTypes.includes(file.type)) {
    return { valid: false, error: 'Type de fichier non autorisé. Formats acceptés : JPG, PNG, GIF, WebP' }
  }

  // Vérifier l'extension
  const extension = file.name.split('.').pop()?.toLowerCase()
  if (!extension || !allowedExtensions.includes(extension)) {
    return { valid: false, error: 'Extension de fichier non autorisée' }
  }

  // Vérifier que le nom du fichier n'est pas vide
  if (!file.name || file.name.trim().length === 0) {
    return { valid: false, error: 'Nom de fichier invalide' }
  }

  // Vérifier que le fichier n'est pas vide
  if (file.size === 0) {
    return { valid: false, error: 'Le fichier est vide' }
  }

  return { valid: true }
}

/**
 * Valide plusieurs fichiers uploadés
 * @param {File[]} files - Tableau de fichiers à valider
 * @param {object} options - Options de validation
 * @returns {object} { validFiles: File[], errors: string[] }
 */
export function validateUploadedFiles(files, options = {}) {
  const validFiles = []
  const errors = []

  files.forEach((file) => {
    const validation = validateUploadedFile(file, options)
    if (validation.valid) {
      validFiles.push(file)
    } else {
      errors.push(`${file.name}: ${validation.error}`)
    }
  })

  return { validFiles, errors }
}

/**
 * Compression légère côté client avant upload
 * - Redimensionne l'image si elle est très grande
 * - Compresse en JPEG tout en conservant une bonne qualité visuelle
 * - Ne modifie pas le fichier si la compression échoue (fallback)
 *
 * @param {File} file - Fichier image d'origine
 * @param {object} options - { maxWidth, maxHeight, quality }
 * @returns {Promise<File>} Fichier éventuellement compressé (sinon original)
 */
export async function compressImageFile(file, options = {}) {
  const {
    maxWidth = 1920,
    maxHeight = 1920,
    quality = 0.85,
  } = options

  // Ne traiter que les images
  if (!file || !(file instanceof File) || !file.type?.startsWith('image/')) {
    return file
  }

  // Si déjà "petit", inutile de compresser côté client
  if (file.size <= 800 * 1024) {
    return file
  }

  // Protection : API FileReader/canvas indisponible
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file
  }

  try {
    const blobUrl = URL.createObjectURL(file)

    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = (err) => reject(err)
      img.src = blobUrl
    })

    let { width, height } = image

    // Calcul du ratio de redimensionnement (sans déformer)
    const ratio = Math.min(maxWidth / width, maxHeight / height, 1)
    const targetWidth = Math.round(width * ratio)
    const targetHeight = Math.round(height * ratio)

    const canvas = document.createElement('canvas')
    canvas.width = targetWidth
    canvas.height = targetHeight
    const ctx = canvas.getContext('2d')

    if (!ctx) {
      URL.revokeObjectURL(blobUrl)
      return file
    }

    ctx.drawImage(image, 0, 0, targetWidth, targetHeight)

    const compressedBlob = await new Promise((resolve) =>
      canvas.toBlob(
        (blob) => resolve(blob),
        'image/jpeg',
        quality
      )
    )

    URL.revokeObjectURL(blobUrl)

    // Si la compression échoue ou donne un fichier plus gros, on garde l'original
    if (!compressedBlob || compressedBlob.size >= file.size) {
      return file
    }

    const newName = file.name.replace(/\.(png|gif|webp)$/i, '.jpg')

    return new File([compressedBlob], newName, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    })
  } catch {
    // En cas de problème (navigateur ancien, erreur de lecture, etc.), on garde le fichier original
    return file
  }
}

/**
 * Réinitialise le cache de matching côté frontend
 * Supprime les données de localStorage et sessionStorage liées au matching
 * @param {object} options - Options de réinitialisation
 * @param {boolean} options.clearPasses - Vider les passes (localStorage)
 * @param {boolean} options.clearLikes - Vider les likes de session (sessionStorage)
 * @param {boolean} options.clearReactQuery - Vider le cache React Query
 * @returns {object} Résultat de la réinitialisation
 */
export function resetMatchingCache(options = {}) {
  const {
    clearPasses = true,
    clearLikes = true,
    clearReactQuery = false,
  } = options

  const cleared = {
    passes: false,
    likes: false,
    reactQuery: false,
  }

  try {
    // Vider les passes (localStorage)
    if (clearPasses) {
      localStorage.removeItem('matching_persistent_passed_pets')
      cleared.passes = true
    }

    // Vider les likes de session (sessionStorage)
    if (clearLikes) {
      sessionStorage.removeItem('matching_session_liked_pets')
      sessionStorage.removeItem('matching_session_start')
      cleared.likes = true
    }

    // Vider le cache React Query si demandé (nécessite queryClient)
    if (clearReactQuery) {
      // Cette partie doit être appelée avec queryClient depuis un composant
      // On retourne juste un flag pour indiquer que c'est nécessaire
      cleared.reactQuery = 'requires_query_client'
    }

    return {
      success: true,
      cleared,
      message: 'Cache de matching réinitialisé',
    }
  } catch (error) {
    return {
      success: false,
      error: error.message,
      cleared,
    }
  }
}

/**
 * Réinitialise complètement le cache de matching (utilitaire complet)
 * À utiliser dans un composant React avec queryClient
 * @param {object} queryClient - QueryClient de React Query (optionnel)
 * @returns {object} Résultat de la réinitialisation
 */
export function resetMatchingCacheComplete(queryClient = null) {
  const result = resetMatchingCache({
    clearPasses: true,
    clearLikes: true,
    clearReactQuery: !!queryClient,
  })

  // Si queryClient est fourni, vider aussi le cache React Query
  if (queryClient) {
    try {
      queryClient.invalidateQueries({ queryKey: ['matching'] })
      queryClient.invalidateQueries({ queryKey: ['matches'] })
      queryClient.invalidateQueries({ queryKey: ['likedPets'] })
      result.cleared.reactQuery = true
    } catch (error) {
      result.error = error.message
    }
  }

  return result
}

