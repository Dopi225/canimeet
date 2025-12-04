import { useState, useEffect, useCallback } from 'react'
import { useAuthStore } from '@/store/authStore'

const PERSISTENT_PASSED_PETS_KEY = 'matching_persistent_passed_pets'
const SESSION_PASSED_PETS_KEY = 'matching_session_passed_pets' // Passes de la session actuelle uniquement
const PASS_EXPIRY_DAYS = 30 // Les passes expirent après 30 jours

/**
 * Hook pour gérer les profils passés de manière intelligente
 * - Les passes de session sont sauvegardés dans sessionStorage et réinitialisés après déconnexion/reconnexion
 * - Les passes persistants (localStorage) expirent après 30 jours pour permettre de revoir les profils
 * - Le backend exclut déjà les likes (is_liked = 1), donc on filtre les passes de session uniquement
 * - Après déconnexion/reconnexion, les passes de session sont réinitialisés (nouvelle session)
 */
export function usePassedPets() {
  const { isAuthenticated } = useAuthStore()
  // État pour les passes de session (réinitialisés après déconnexion/reconnexion)
  const [sessionPassedPets, setSessionPassedPets] = useState(() => {
    // Charger les passes de session depuis sessionStorage
    try {
      const stored = sessionStorage.getItem(SESSION_PASSED_PETS_KEY)
      if (!stored) return []
      return JSON.parse(stored)
    } catch {
      return []
    }
  })

  // État pour les passes persistants (localStorage, expirés après 30 jours)
  const [persistentPassedPets, setPersistentPassedPets] = useState(() => {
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

  // Combiner les passes de session et persistants
  const passedPets = [...new Set([...sessionPassedPets, ...persistentPassedPets])]

  // Réinitialiser les passes de session après déconnexion/reconnexion
  useEffect(() => {
    if (!isAuthenticated) {
      // Déconnexion : vider les passes de session
      sessionStorage.removeItem(SESSION_PASSED_PETS_KEY)
      setSessionPassedPets([])
    } else {
      // Reconnexion : réinitialiser les passes de session (nouvelle session)
      // Vérifier si on a déjà des passes de session, sinon initialiser
      try {
        const stored = sessionStorage.getItem(SESSION_PASSED_PETS_KEY)
        if (!stored) {
          setSessionPassedPets([])
        }
      } catch {
        setSessionPassedPets([])
      }
    }
  }, [isAuthenticated])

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
        setPersistentPassedPets(petIds)
      }
    } catch {
      // Ignorer les erreurs
    }
  }, [])

  // Ajouter un pet à la liste des passes (session + persistant)
  const addPassedPet = useCallback((petId) => {
    if (!petId) return
    
    // Ajouter aux passes de session (réinitialisés après déconnexion/reconnexion)
    setSessionPassedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(petId)) return prev
      
      const updated = [...prev, petId]
      // Sauvegarder dans sessionStorage
      sessionStorage.setItem(SESSION_PASSED_PETS_KEY, JSON.stringify(updated))
      
      return updated
    })
    
    // Ajouter aussi aux passes persistants (expirés après 30 jours)
    setPersistentPassedPets((prev) => {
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
    sessionStorage.removeItem(SESSION_PASSED_PETS_KEY)
    setSessionPassedPets([])
    setPersistentPassedPets([])
  }, [])

  return {
    passedPets,
    addPassedPet,
    isPassed,
    filterPassedPets,
    reset,
  }
}

