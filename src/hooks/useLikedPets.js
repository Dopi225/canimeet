import { useState, useEffect, useCallback } from 'react'

const SESSION_LIKED_PETS_KEY = 'matching_session_liked_pets'
const SESSION_START_KEY = 'matching_session_start'

/**
 * Hook pour gérer les profils likés pendant la session actuelle
 * - Pendant une session : synchroniser rapidement avec la base de données
 * - Utilisé pour éviter de liker deux fois le même profil dans la même session
 */
export function useLikedPets() {
  const [likedPets, setLikedPets] = useState(() => {
    // Vérifier si on est dans une nouvelle session
    const sessionStart = sessionStorage.getItem(SESSION_START_KEY)
    const now = Date.now()
    
    // Si pas de session ou session de plus de 30 minutes, créer une nouvelle session
    if (!sessionStart || (now - parseInt(sessionStart)) > 30 * 60 * 1000) {
      sessionStorage.setItem(SESSION_START_KEY, now.toString())
      sessionStorage.removeItem(SESSION_LIKED_PETS_KEY)
      return []
    }
    
    // Charger les likes de la session actuelle
    try {
      const stored = sessionStorage.getItem(SESSION_LIKED_PETS_KEY)
      return stored ? JSON.parse(stored) : []
    } catch {
      return []
    }
  })

  // Initialiser la session au montage
  useEffect(() => {
    const sessionStart = sessionStorage.getItem(SESSION_START_KEY)
    const now = Date.now()
    
    if (!sessionStart || (now - parseInt(sessionStart)) > 30 * 60 * 1000) {
      // Nouvelle session
      sessionStorage.setItem(SESSION_START_KEY, now.toString())
      sessionStorage.removeItem(SESSION_LIKED_PETS_KEY)
      setLikedPets([])
    }
  }, [])

  // Ajouter un pet à la liste des likes
  const addLikedPet = useCallback((petId) => {
    if (!petId) return
    
    setLikedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(petId)) return prev
      
      const updated = [...prev, petId]
      // Sauvegarder dans sessionStorage
      sessionStorage.setItem(SESSION_LIKED_PETS_KEY, JSON.stringify(updated))
      return updated
    })
  }, [])

  // Vérifier si un pet a été liké
  const isLiked = useCallback((petId) => {
    return likedPets.includes(petId)
  }, [likedPets])

  // Filtrer une liste de pets pour retirer les likes
  const filterLikedPets = useCallback((pets) => {
    if (!Array.isArray(pets)) return pets
    return pets.filter(pet => !isLiked(pet.id))
  }, [isLiked])

  // Réinitialiser (pour une nouvelle session manuelle)
  const reset = useCallback(() => {
    sessionStorage.setItem(SESSION_START_KEY, Date.now().toString())
    sessionStorage.removeItem(SESSION_LIKED_PETS_KEY)
    setLikedPets([])
  }, [])

  return {
    likedPets,
    addLikedPet,
    isLiked,
    filterLikedPets,
    reset,
  }
}

