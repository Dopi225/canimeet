/**
 * Utilitaires pour gérer les URLs d'images
 * Les images sont servies via le proxy Vite (/api/uploads/...)
 */

/**
 * Convertit une URL d'image relative en URL complète via le proxy
 * @param {string|null|undefined} imageUrl - URL relative de l'image (ex: /uploads/pets/abc123.jpg)
 * @returns {string|null} URL complète ou null si aucune image
 */
export function getImageUrl(imageUrl) {
  if (!imageUrl) return null
  
  // Si l'URL commence déjà par /api, la retourner telle quelle
  if (imageUrl.startsWith('/api')) {
    return imageUrl
  }
  
  // Si l'URL commence par /uploads, ajouter /api devant
  if (imageUrl.startsWith('/uploads')) {
    return `/api${imageUrl}`
  }
  
  // Sinon, supposer que c'est déjà une URL complète
  return imageUrl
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

