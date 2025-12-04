import { useState, useEffect, useCallback } from 'react'

const PERSISTENT_PASSED_PETS_KEY = 'matching_persistent_passed_pets'
const PASS_EXPIRY_DAYS = 30 // Les passes expirent après 30 jours

/**
 * Hook pour gérer les profils passés de manière persistante
 * - Les passes sont sauvegardés dans localStorage et persistent entre les sessions
 * - Les passes expirent après 30 jours pour permettre de revoir les profils
 * - Le backend exclut déjà les passes (is_liked = false), donc on ne filtre que pour la session actuelle
 */
export function usePassedPets() {
  const [passedPets, setPassedPets] = useState(() => {
    // Charger les passes persistants depuis localStorage
    try {
      const stored = localStorage.getItem(PERSISTENT_PASSED_PETS_KEY)
      if (!stored) return []
      
      const data = JSON.parse(stored)
      const now = Date.now()
      
      // Filtrer les passes expirés (plus de 30 jours)
      const validPasses = data.filter(pass => {
        if (typeof pass === 'number') {
          // Ancien format : juste l'ID
          return true
        }
        // Nouveau format : { petId, timestamp }
        return (now - pass.timestamp) < (PASS_EXPIRY_DAYS * 24 * 60 * 60 * 1000)
      })
      
      // Extraire les IDs
      const petIds = validPasses.map(pass => typeof pass === 'number' ? pass : pass.petId)
      
      // Sauvegarder les passes valides
      if (validPasses.length !== data.length) {
        localStorage.setItem(PERSISTENT_PASSED_PETS_KEY, JSON.stringify(
          petIds.map(petId => ({ petId, timestamp: now }))
        ))
      }
      
      return petIds
    } catch {
      return []
    }
  })

  // Nettoyer les passes expirés au montage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(PERSISTENT_PASSED_PETS_KEY)
      if (!stored) return
      
      const data = JSON.parse(stored)
      const now = Date.now()
      
      const validPasses = data.filter(pass => {
        if (typeof pass === 'number') {
          return true
        }
        return (now - pass.timestamp) < (PASS_EXPIRY_DAYS * 24 * 60 * 60 * 1000)
      })
      
      const petIds = validPasses.map(pass => typeof pass === 'number' ? pass : pass.petId)
      
      if (validPasses.length !== data.length) {
        localStorage.setItem(PERSISTENT_PASSED_PETS_KEY, JSON.stringify(
          petIds.map(petId => ({ petId, timestamp: now }))
        ))
        setPassedPets(petIds)
      }
    } catch {
      // Ignorer les erreurs
    }
  }, [])

  // Ajouter un pet à la liste des passes (persistant)
  const addPassedPet = useCallback((petId) => {
    if (!petId) return
    
    setPassedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(petId)) return prev
      
      const updated = [...prev, petId]
      const now = Date.now()
      
      // Sauvegarder dans localStorage avec timestamp
      const persistentData = updated.map(id => ({ petId: id, timestamp: now }))
      localStorage.setItem(PERSISTENT_PASSED_PETS_KEY, JSON.stringify(persistentData))
      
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

  // Réinitialiser (vider tous les passes)
  const reset = useCallback(() => {
    localStorage.removeItem(PERSISTENT_PASSED_PETS_KEY)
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

