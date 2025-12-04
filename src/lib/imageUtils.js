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
  if (!imageUrl) return null
  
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

