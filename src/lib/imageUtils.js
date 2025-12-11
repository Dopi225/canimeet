/**
 * Utilitaires pour gérer les URLs d'images
 * Les images sont servies via le proxy Vite (/api/uploads/...)
 */

/**
 * Convertit une URL d'image relative en URL complète via le proxy
 * CRITIQUE : Si l'URL est en jpeg/png/etc, essaie automatiquement WebP en premier
 * pour éviter les erreurs 404
 * @param {string|null|undefined} imageUrl - URL relative de l'image (ex: /uploads/pets/abc123.jpg)
 * @param {boolean} preferWebP - Si true, préfère WebP pour les images jpeg/png (défaut: true)
 * @returns {string|null} URL complète ou null si aucune image
 */
export function getImageUrl(imageUrl, preferWebP = true) {
  // CRITIQUE : Gérer null, undefined, et chaînes vides
  if (!imageUrl || (typeof imageUrl === 'string' && !imageUrl.trim())) return null
  
  let processedUrl = imageUrl
  
  // Si l'URL commence par /uploads, ajouter /api devant
  if (imageUrl.startsWith('/uploads')) {
    processedUrl = `/api${imageUrl}`
  }
  
  // Si l'URL commence déjà par /api, la retourner telle quelle (mais traiter l'extension)
  if (imageUrl.startsWith('/api')) {
    processedUrl = imageUrl
  }
  
  // CRITIQUE : Gérer les paramètres de query (ex: ?v=timestamp)
  // Séparer l'URL de base et les paramètres de query
  const [baseUrl, queryParams] = processedUrl.split('?')
  const queryString = queryParams ? `?${queryParams}` : ''
  
  // CRITIQUE : Si l'URL est en jpeg/png/etc et qu'on préfère WebP, essayer WebP en premier
  // Cela évite les erreurs 404 car le backend convertit souvent en WebP
  if (preferWebP && baseUrl.match(/\.(jpg|jpeg|png|gif)$/i)) {
    // Retourner la version WebP en premier (le composant essaiera l'original si WebP échoue)
    // Conserver les paramètres de query s'ils existent
    return baseUrl.replace(/\.(jpg|jpeg|png|gif)$/i, '.webp') + queryString
  }
  
  return processedUrl
}

/**
 * Récupère l'URL de l'image principale d'un animal
 * @param {object} pet - Objet animal avec images
 * @returns {string|null} URL de l'image principale ou null
 */
export function getPetMainImage(pet) {
  if (!pet) return null
  
  // Chercher l'image principale
  if (pet.images && Array.isArray(pet.images)) {
    const primaryImage = pet.images.find(img => img.is_primary)
    if (primaryImage) {
      return getImageUrl(primaryImage.image_url)
    }
    // Sinon, prendre la première image
    if (pet.images.length > 0) {
      return getImageUrl(pet.images[0].image_url)
    }
  }
  
  // Fallback sur profile_picture_url
  if (pet.profile_picture_url) {
    return getImageUrl(pet.profile_picture_url)
  }
  
  return null
}

/**
 * Récupère l'URL de la photo de profil d'un utilisateur
 * @param {object} user - Objet utilisateur
 * @returns {string|null} URL de la photo de profil ou null
 */
export function getUserProfileImage(user) {
  if (!user || !user.profile_picture_url) return null
  return getImageUrl(user.profile_picture_url)
}

/**
 * HOTFIX 2025-12-11: Fonction utilitaire centralisée pour gérer les images manquantes
 * Retourne toujours une URL valide ou null (jamais undefined)
 * Évite les boucles infinies et les re-renders causés par null/undefined/chaînes vides
 * Ajoute cache busting ?v=version sur updates
 * @param {string|null|undefined} imageUrl - URL de l'image à valider
 * @param {string|number} version - Version pour cache busting (optionnel)
 * @returns {string|null} URL valide avec placeholder si null/empty, ou null
 */
export function safeImage(imageUrl, version = null) {
  // HOTFIX: Normaliser toutes les valeurs invalides à null (retourner placeholder si nécessaire)
  if (!imageUrl || imageUrl === "" || imageUrl === "null" || imageUrl === null || imageUrl === undefined) {
    return null // Retourner null pour utiliser placeholder dans les composants
  }
  
  // Si c'est une chaîne, vérifier qu'elle n'est pas vide après trim
  if (typeof imageUrl === 'string' && !imageUrl.trim()) {
    return null
  }
  
  // HOTFIX: Ajouter cache busting ?v=version sur updates si version fournie
  let processedUrl = imageUrl
  if (version !== null && version !== undefined) {
    const versionStr = String(version)
    // Vérifier si l'URL a déjà des paramètres de query
    if (processedUrl.includes('?')) {
      // Ajouter ou mettre à jour le paramètre v
      processedUrl = processedUrl.replace(/[?&]v=[^&]*/, '') + (processedUrl.includes('&') ? '&' : '&') + `v=${versionStr}`
    } else {
      processedUrl = `${processedUrl}?v=${versionStr}`
    }
  }
  
  // Retourner l'URL traitée si elle est valide
  return processedUrl
}

/**
 * Récupère l'URL sécurisée d'une image d'animal avec fallback
 * @param {object} pet - Objet animal
 * @returns {string|null} URL sécurisée de l'image ou null
 */
export function getPetImage(pet) {
  if (!pet) return null
  
  // Essayer profile_picture_url en premier
  const profileUrl = safeImage(pet.profile_picture_url)
  if (profileUrl) {
    return getImageUrl(profileUrl)
  }
  
  // Essayer imageUrl si présent
  const imageUrl = safeImage(pet.imageUrl)
  if (imageUrl) {
    return getImageUrl(imageUrl)
  }
  
  // Essayer images array
  if (pet.images && Array.isArray(pet.images) && pet.images.length > 0) {
    const primaryImage = pet.images.find(img => img.is_primary)
    const firstImage = primaryImage || pet.images[0]
    if (firstImage && firstImage.image_url) {
      const url = safeImage(firstImage.image_url)
      if (url) {
        return getImageUrl(url)
      }
    }
  }
  
  // Aucune image valide trouvée
  return null
}

