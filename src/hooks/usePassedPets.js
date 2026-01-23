import { useState, useEffect, useCallback, useMemo } from 'react'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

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
  const { activePetId } = useActivePetStore()

  // Clés par chien actif pour isoler les passes et éviter les confusions entre profils
  const sessionKey = useMemo(
    () => `${SESSION_PASSED_PETS_KEY}_${activePetId || 'global'}`,
    [activePetId]
  )
  const persistentKey = useMemo(
    () => `${PERSISTENT_PASSED_PETS_KEY}_${activePetId || 'global'}`,
    [activePetId]
  )

  const loadSessionPasses = useCallback(() => {
    try {
      const stored = sessionStorage.getItem(sessionKey)
      if (!stored) return []
      const raw = JSON.parse(stored)
      // Normaliser en string pour éviter les bugs number vs string
      return Array.isArray(raw) ? raw.map((id) => String(id)) : []
    } catch {
      return []
    }
  }, [sessionKey])

  const loadPersistentPasses = useCallback(() => {
    try {
      const stored = localStorage.getItem(persistentKey)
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
      const petIds = validPasses.map(pass => String(typeof pass === 'number' ? pass : pass.petId))
      
      // Sauvegarder les passes valides
      if (validPasses.length !== data.length) {
        localStorage.setItem(persistentKey, JSON.stringify(
          petIds.map(petId => ({ petId, timestamp: now }))
        ))
      }
      
      return petIds
    } catch {
      return []
    }
  }, [persistentKey])

  // État pour les passes de session (réinitialisés après déconnexion/reconnexion)
  const [sessionPassedPets, setSessionPassedPets] = useState(loadSessionPasses)

  // État pour les passes persistants (localStorage, expirés après 30 jours)
  const [persistentPassedPets, setPersistentPassedPets] = useState(loadPersistentPasses)

  // Combiner les passes de session et persistants
  const passedPets = useMemo(
    () => [...new Set([...sessionPassedPets, ...persistentPassedPets])],
    [sessionPassedPets, persistentPassedPets]
  )

  // Réinitialiser les passes de session après déconnexion/reconnexion
  useEffect(() => {
    if (!isAuthenticated) {
      // Déconnexion : vider les passes de session
      sessionStorage.removeItem(sessionKey)
      // Déclencher l'update de state de façon asynchrone pour éviter les cascading renders
      setTimeout(() => setSessionPassedPets([]), 0)
    } else {
      // Reconnexion : réinitialiser les passes de session (nouvelle session)
      // Vérifier si on a déjà des passes de session, sinon initialiser
      try {
        const stored = sessionStorage.getItem(sessionKey)
        if (!stored) {
          setTimeout(() => setSessionPassedPets([]), 0)
        }
      } catch {
        setTimeout(() => setSessionPassedPets([]), 0)
      }
    }
  }, [isAuthenticated, sessionKey])

  // Nettoyer les passes expirés au montage
  useEffect(() => {
    const petIds = loadPersistentPasses()
    // Déclencher l'update de state de façon asynchrone pour éviter les cascading renders
    setTimeout(() => setPersistentPassedPets(petIds), 0)
  }, [loadPersistentPasses])

  // Recharger les passes quand le chien actif change pour éviter la fuite entre chiens
  useEffect(() => {
    const nextSession = loadSessionPasses()
    const nextPersistent = loadPersistentPasses()
    // Déclencher l'update de state de façon asynchrone pour éviter les cascading renders
    setTimeout(() => {
      setSessionPassedPets(nextSession)
      setPersistentPassedPets(nextPersistent)
    }, 0)
  }, [loadSessionPasses, loadPersistentPasses, sessionKey, persistentKey])

  // Ajouter un pet à la liste des passes (session + persistant)
  const addPassedPet = useCallback((petId) => {
    if (!petId) return
    const key = String(petId)
    
    // Ajouter aux passes de session (réinitialisés après déconnexion/reconnexion)
    setSessionPassedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(key)) return prev
      
      const updated = [...prev, key]
      // Sauvegarder dans sessionStorage
      sessionStorage.setItem(sessionKey, JSON.stringify(updated))
      
      return updated
    })
    
    // Ajouter aussi aux passes persistants (expirés après 30 jours)
    setPersistentPassedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(key)) return prev
      
      const updated = [...prev, key]
      const now = Date.now()
      
      // Sauvegarder dans localStorage avec timestamp
      const persistentData = updated.map(id => ({ petId: id, timestamp: now }))
      localStorage.setItem(persistentKey, JSON.stringify(persistentData))
      
      return updated
    })
  }, [persistentKey, sessionKey])

  /**
   * Retirer un pet des passes (undo/revoir).
   * Utilisé notamment par Rewind (Premium) pour ré-afficher un profil.
   */
  const removePassedPet = useCallback((petId) => {
    if (!petId) return
    const key = String(petId)

    setSessionPassedPets((prev) => {
      if (!prev.includes(key)) return prev
      const updated = prev.filter((id) => id !== key)
      try {
        sessionStorage.setItem(sessionKey, JSON.stringify(updated))
      } catch {
        // ignore
      }
      return updated 
    })

    setPersistentPassedPets((prev) => {
      if (!prev.includes(key)) return prev
      const updated = prev.filter((id) => id !== key)
      const now = Date.now()
      try {
        const persistentData = updated.map((id) => ({ petId: id, timestamp: now }))
        localStorage.setItem(persistentKey, JSON.stringify(persistentData))
      } catch {
        // ignore
      }
      return updated
    })
  }, [persistentKey, sessionKey])

  // Vérifier si un pet a été passé
  const isPassed = useCallback((petId) => {
    return passedPets.includes(String(petId))
  }, [passedPets])

  // Filtrer une liste de pets pour retirer les passes
  const filterPassedPets = useCallback((pets) => {
    if (!Array.isArray(pets)) return pets
    return pets.filter(pet => !isPassed(String(pet?.id)))
  }, [isPassed])

  // Réinitialiser (vider tous les passes)
  const reset = useCallback(() => {
    localStorage.removeItem(persistentKey)
    sessionStorage.removeItem(sessionKey)
    setSessionPassedPets([])
    setPersistentPassedPets([])
  }, [persistentKey, sessionKey])

  return {
    passedPets,
    addPassedPet,
    removePassedPet,
    isPassed,
    filterPassedPets,
    reset,
  }
}

