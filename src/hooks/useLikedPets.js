import { useState, useEffect, useCallback, useMemo } from 'react'
import { useActivePetStore } from '@/store/activePetStore'

const SESSION_LIKED_PETS_KEY = 'matching_session_liked_pets'
const SESSION_START_KEY = 'matching_session_start'

/**
 * Hook pour gérer les profils likés pendant la session actuelle
 * - Pendant une session : synchroniser rapidement avec la base de données
 * - Utilisé pour éviter de liker deux fois le même profil dans la même session
 */
export function useLikedPets() {
  const { activePetId } = useActivePetStore()

  // Clés dérivées par chien actif pour isoler les sessions
  const sessionKey = useMemo(
    () => `${SESSION_LIKED_PETS_KEY}_${activePetId || 'global'}`,
    [activePetId]
  )
  const sessionStartKey = useMemo(
    () => `${SESSION_START_KEY}_${activePetId || 'global'}`,
    [activePetId]
  )

  const loadSessionLikes = useCallback(() => {
    const now = Date.now()
    const sessionStart = sessionStorage.getItem(sessionStartKey)

    // Si pas de session ou session de plus de 30 minutes, réinitialiser pour ce chien
    if (!sessionStart || (now - parseInt(sessionStart)) > 30 * 60 * 1000) {
      sessionStorage.setItem(sessionStartKey, now.toString())
      sessionStorage.removeItem(sessionKey)
      return []
    }

    try {
      const stored = sessionStorage.getItem(sessionKey)
      const raw = stored ? JSON.parse(stored) : []
      // Normaliser en string pour éviter les bugs number vs string (comparaisons strictes)
      return Array.isArray(raw) ? raw.map((id) => String(id)) : []
    } catch {
      return []
    }
  }, [sessionKey, sessionStartKey])
 
  const [likedPets, setLikedPets] = useState(loadSessionLikes)

  // Initialiser la session au montage
  useEffect(() => {
    // Évite l'anti-pattern "setState synchronously within an effect" (ESLint)
    // tout en gardant la même logique: recharger les likes à l'init et lors d'un changement de clé/session.
    const timeoutId = setTimeout(() => {
      const next = loadSessionLikes()
      setLikedPets((prev) => {
        // Éviter un re-render inutile si le contenu est identique
        if (prev.length === next.length && prev.every((v, i) => v === next[i])) {
          return prev
        }
        return next
      })
    }, 0)

    return () => clearTimeout(timeoutId)
  }, [loadSessionLikes, sessionKey, sessionStartKey])

  // Ajouter un pet à la liste des likes
  const addLikedPet = useCallback((petId) => {
    if (!petId) return
    const key = String(petId)
    
    setLikedPets((prev) => {
      // Éviter les doublons
      if (prev.includes(key)) return prev
      
      const updated = [...prev, key]
      // Sauvegarder dans sessionStorage
      sessionStorage.setItem(sessionKey, JSON.stringify(updated))
      return updated
    })
  }, [sessionKey])

  // Vérifier si un pet a été liké
  const isLiked = useCallback((petId) => {
    return likedPets.includes(String(petId))
  }, [likedPets])

  // Filtrer une liste de pets pour retirer les likes
  const filterLikedPets = useCallback((pets) => {
    if (!Array.isArray(pets)) return pets
    return pets.filter(pet => !isLiked(String(pet?.id)))
  }, [isLiked])

  // Réinitialiser (pour une nouvelle session manuelle)
  const reset = useCallback(() => {
    sessionStorage.setItem(sessionStartKey, Date.now().toString())
    sessionStorage.removeItem(sessionKey)
    setLikedPets([])
  }, [sessionKey, sessionStartKey])

  return {
    likedPets,
    addLikedPet,
    isLiked,
    filterLikedPets,
    reset,
  }
}

