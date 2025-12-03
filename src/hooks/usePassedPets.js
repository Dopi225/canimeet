import { useState, useEffect, useCallback } from 'react'

const SESSION_PASSED_PETS_KEY = 'matching_session_passed_pets'
const SESSION_START_KEY = 'matching_session_start'

/**
 * Hook pour gérer les profils passés pendant la session actuelle
 * - Pendant une session : ne jamais remontrer les passes
 * - À la prochaine session : vider le cache et autoriser à remontrer les passes
 */
export function usePassedPets() {
  const [passedPets, setPassedPets] = useState(() => {
    // Vérifier si on est dans une nouvelle session
    const sessionStart = sessionStorage.getItem(SESSION_START_KEY)
    const now = Date.now()
    
    // Si pas de session ou session de plus de 30 minutes, créer une nouvelle session
    if (!sessionStart || (now - parseInt(sessionStart)) > 30 * 60 * 1000) {
      sessionStorage.setItem(SESSION_START_KEY, now.toString())
      sessionStorage.removeItem(SESSION_PASSED_PETS_KEY)
      return []
    }
    
    // Charger les passes de la session actuelle
    try {
      const stored = sessionStorage.getItem(SESSION_PASSED_PETS_KEY)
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
      sessionStorage.removeItem(SESSION_PASSED_PETS_KEY)
      setPassedPets([])
    }
  }, [])

  // Ajouter un pet à la liste des passes
  const addPassedPet = useCallback((petId) => {
    if (!petId) return
    
    setPassedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(petId)) return prev
      
      const updated = [...prev, petId]
      // Sauvegarder dans sessionStorage
      sessionStorage.setItem(SESSION_PASSED_PETS_KEY, JSON.stringify(updated))
      return updated
    })
  }, [])

  // Vérifier si un pet a été passé
  const isPassed = useCallback((petId) => {
    return passedPets.includes(petId)
  }, [passedPets])

  // Filtrer une liste de pets pour retirer les passes
  const filterPassedPets = useCallback((pets) => {
    if (!Array.isArray(pets)) return pets
    return pets.filter(pet => !isPassed(pet.id))
  }, [isPassed])

  // Réinitialiser (pour une nouvelle session manuelle)
  const reset = useCallback(() => {
    sessionStorage.setItem(SESSION_START_KEY, Date.now().toString())
    sessionStorage.removeItem(SESSION_PASSED_PETS_KEY)
    setPassedPets([])
  }, [])

  return {
    passedPets,
    addPassedPet,
    isPassed,
    filterPassedPets,
    reset,
  }
}

