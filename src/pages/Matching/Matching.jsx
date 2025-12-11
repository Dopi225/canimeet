import { useState, useMemo, useCallback, useEffect, startTransition, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { matchApi, petApi, locationApi, userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

// Fonction spécifique pour Matching : retourne l'URL originale sans modification
// LazyImage gérera automatiquement le fallback entre les formats (WebP, JPEG, PNG, JPG)
const getMatchingImageUrl = (imageUrl) => {
  if (!imageUrl) return null
  
  let processedUrl = imageUrl
  
  // Si l'URL commence par /uploads, ajouter /api devant
  if (imageUrl.startsWith('/uploads')) {
    processedUrl = `/api${imageUrl}`
  }
  // Si l'URL commence déjà par /api, la retourner telle quelle
  else if (imageUrl.startsWith('/api')) {
    processedUrl = imageUrl
  }
  // Si c'est une URL complète (http/https), la retourner telle quelle
  else if (imageUrl.startsWith('http://') || imageUrl.startsWith('https://')) {
    processedUrl = imageUrl
  }
  // Sinon, retourner telle quelle (LazyImage gérera le fallback)
  else {
    processedUrl = imageUrl
  }
  
  // IMPORTANT : Retourner l'URL originale telle quelle
  // LazyImage essaiera automatiquement toutes les variantes (WebP, JPEG, PNG, JPG)
  // dans l'ordre optimal pour trouver l'image qui existe vraiment
  return processedUrl
}
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import LazyImage from '@/components/LazyImage/LazyImage'
import { usePassedPets } from '@/hooks/usePassedPets'
import { useLikedPets } from '@/hooks/useLikedPets'
import { useInstantLike } from '@/hooks/useInstantLike'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import { SkeletonCard } from '@/components/Skeleton'
import './Matching.scss'

export default function Matching() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const [currentIndex, setCurrentIndex] = useState(0)
  const currentIndexRef = useRef(0)
  const queryClient = useQueryClient()
  const { addPassedPet, filterPassedPets } = usePassedPets()
  const { filterLikedPets } = useLikedPets()
  const { showLoader, startLoading, stopLoading } = useSmartLoader()
  
  // HOTFIX 2025-12-11: Utiliser activeDogId dans queryKey pour isoler les résultats par chien actif
  // Utiliser le store pour le chien actif (doit être défini avant la query)
  const { activePetId } = useActivePetStore()
  
  // Synchroniser la ref avec l'état
  useEffect(() => {
    currentIndexRef.current = currentIndex
  }, [currentIndex])
  
  // État pour la pagination et le chargement automatique
  const [page, setPage] = useState(1)
  const [allLoadedPets, setAllLoadedPets] = useState([])
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const INITIAL_LIMIT = 50 // Augmenter la limite initiale
  
  // État pour suivre les profils récemment likés/passés pour éviter qu'ils réapparaissent
  // CRITIQUE : Persister dans sessionStorage pour toute la session
  const SESSION_EXCLUDED_PETS_KEY = useMemo(() => 
    `matching_excluded_pets_${activePetId || 'global'}`, 
    [activePetId]
  )
  
  // Charger depuis sessionStorage au démarrage
  const loadExcludedPets = useCallback(() => {
    try {
      const stored = sessionStorage.getItem(SESSION_EXCLUDED_PETS_KEY)
      if (!stored) return new Set()
      const array = JSON.parse(stored)
      return new Set(array)
    } catch {
      return new Set()
    }
  }, [SESSION_EXCLUDED_PETS_KEY])
  
  const [recentlyLikedPets, setRecentlyLikedPets] = useState(loadExcludedPets)
  
  // Sauvegarder dans sessionStorage à chaque changement
  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_EXCLUDED_PETS_KEY, JSON.stringify(Array.from(recentlyLikedPets)))
    } catch {
      // Ignorer les erreurs de sessionStorage (quota, etc.)
    }
  }, [recentlyLikedPets, SESSION_EXCLUDED_PETS_KEY])

  const [distanceFilter, setDistanceFilter] = useState(null)
  const [lightboxImage, setLightboxImage] = useState(null)
  const [showOtherCitiesNotification, setShowOtherCitiesNotification] = useState(false)
  const [showExtendRadiusModal, setShowExtendRadiusModal] = useState(false)
  const [allowAllProfiles, setAllowAllProfiles] = useState(false) // Fallback national après 200km
  
  // Query pour les matches potentiels - Optimisé pour < 0.5s
  // HOTFIX: queryKey inclut activeDogId pour isoler les résultats par chien
  const {
    data: potentialData,
    isLoading: isLoadingMatches,
    error: matchesError,
    refetch,
  } = useQuery({
    queryKey: ['matching', activePetId, distanceFilter, page, allowAllProfiles],
    queryFn: () => matchApi.getPotentialMatches({ 
      limit: INITIAL_LIMIT,
      page: page,
      max_distance: allowAllProfiles ? undefined : (distanceFilter || undefined),
      allow_all_profiles: allowAllProfiles,
    }),
    enabled: !!activePetId, // Ne pas charger si pas de chien actif
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre (données fraîches)
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount (garantit données à jour)
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Query pour les pets de l'utilisateur - Optimisé
  const { data: myPetsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Query pour la localisation - Optimisé
  const { data: locationData, isLoading: isLoadingLocation } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Query pour les paramètres utilisateur - Optimisé
  const { data: settingsData, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['user-settings'],
    queryFn: () => userApi.getSettings(),
    enabled: !!user,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  // Initialiser le filtre de distance avec les paramètres utilisateur
  useEffect(() => {
    if (settingsData?.data?.max_distance && !distanceFilter) {
      // Utiliser startTransition pour éviter les cascading renders
      startTransition(() => {
        setDistanceFilter(settingsData.data.max_distance)
      })
    }
  }, [settingsData?.data?.max_distance, distanceFilter])

  // Réinitialiser la pagination et les données quand les filtres changent
  // 🔥 BUG 2 FIX : Réinitialiser aussi lors du changement de chien actif
  // MAIS conserver les filtres liked/passed (ils sont gérés par useLikedPets et usePassedPets)
  // Les filtres liked/passed doivent persister même après changement de chien actif
  useEffect(() => {
    startTransition(() => {
      setPage(1)
      setAllLoadedPets([])
      setCurrentIndex(0)
    })
  }, [distanceFilter, allowAllProfiles, activePetId])

  // Détecter si aucun profil trouvé et proposer élargissement
  // Utiliser useMemo pour calculer l'état dérivé au lieu de setState dans useEffect
  const shouldShowExtendRadiusModal = useMemo(() => {
    const petsData = potentialData?.data?.data || potentialData?.data || []
    const isEmpty = Array.isArray(petsData) && petsData.length === 0
    const currentMaxDistance = distanceFilter || settingsData?.data?.max_distance || 50
    return isEmpty && !isLoadingMatches && !allowAllProfiles && currentMaxDistance < 200
  }, [potentialData, isLoadingMatches, distanceFilter, settingsData, allowAllProfiles])

  useEffect(() => {
    if (shouldShowExtendRadiusModal) {
      // Attendre un peu pour éviter d'afficher la modale trop rapidement
      const timer = setTimeout(() => {
        setShowExtendRadiusModal(true)
      }, 500)
      return () => clearTimeout(timer)
    } else {
      // Utiliser startTransition pour éviter les cascading renders
      startTransition(() => {
        setShowExtendRadiusModal(false)
      })
    }
  }, [shouldShowExtendRadiusModal])

  // Fonction pour élargir le rayon progressivement
  const extendRadius = useCallback((newDistance) => {
    if (newDistance >= 200) {
      // Après 200km, activer le fallback national
      setAllowAllProfiles(true)
      setDistanceFilter(200) // Garder 200km comme référence
    } else {
      setDistanceFilter(newDistance)
      setAllowAllProfiles(false)
    }
    setShowExtendRadiusModal(false)
    startTransition(() => {
      setPage(1)
      setAllLoadedPets([])
      setCurrentIndex(0)
    })
    queryClient.invalidateQueries({ queryKey: ['matching'] })
  }, [queryClient])

  // Palier d'élargissement progressif : 10km → 25km → 50km → 100km → 200km
  const getNextDistanceTier = useCallback((currentDistance) => {
    const tiers = [10, 25, 50, 100, 200]
    const currentTier = tiers.find(tier => tier >= currentDistance) || tiers[tiers.length - 1]
    const currentIndex = tiers.indexOf(currentTier)
    return currentIndex < tiers.length - 1 ? tiers[currentIndex + 1] : 200
  }, [])

  // Accumuler les chiens chargés au fur et à mesure
  useEffect(() => {
    if (potentialData?.data) {
      const newPets = potentialData.data.data || potentialData.data || []
      startTransition(() => {
        // 🔥 BUG 2 FIX : Filtrer les profils récemment likés/passés pour éviter qu'ils réapparaissent
        const filteredByRecent = newPets.filter(pet => {
          // Si le profil est dans la liste des récemment likés, l'exclure
          return !recentlyLikedPets.has(pet.id)
        })
        
        // 🔥 BUG 2 FIX : Filtrer systématiquement les likes et passes AVANT d'ajouter à allLoadedPets
        // Cela garantit que les profils likés/passés ne réapparaissent jamais, même après un refetch
        const filtered = filterLikedPets(filterPassedPets(filteredByRecent))
        
        if (page === 1) {
          // Première page : remplacer mais filtrer les likes/passes pour éviter qu'ils réapparaissent
          // CRITIQUE : Filtrer immédiatement pour éviter que les profils likés réapparaissent
          setAllLoadedPets(filtered)
        } else {
          // Pages suivantes : ajouter (éviter les doublons et filtrer les likes/passes)
          setAllLoadedPets(prev => {
            const existingIds = new Set(prev.map(p => p.id))
            // Filtrer les nouveaux pets pour retirer les likes/passes
            const uniqueNewPets = filtered.filter(p => !existingIds.has(p.id))
            return [...prev, ...uniqueNewPets]
          })
        }
        setIsLoadingMore(false)
      })
    }
  }, [potentialData, page, filterLikedPets, filterPassedPets, recentlyLikedPets])

  // CRITIQUE : NE JAMAIS nettoyer les profils exclus pendant la session
  // Les profils likés/passés doivent être exclus pour TOUTE la session
  // Le nettoyage se fera automatiquement à la fermeture de l'onglet (sessionStorage)
  // Pas besoin d'intervalle de nettoyage
  
  // Mémoïsation des données avec filtrage optimisé (likes + passes)
  const pets = useMemo(() => {
    // Utiliser les chiens accumulés si disponibles, sinon les données de la query
    let allPets = allLoadedPets.length > 0 ? allLoadedPets : []
    
    if (allPets.length === 0) {
      const data = potentialData?.data
      if (data?.data) {
        allPets = data.data
      } else if (data) {
        allPets = Array.isArray(data) ? data : []
      }
    }
    
    // 🔥 BUG 2 FIX : Filtrer systématiquement AVANT l'affichage
    // CRITIQUE : Filtrer d'abord les profils exclus (likés/passés pendant la session)
    // Ces profils sont persistés dans sessionStorage et ne sont JAMAIS nettoyés pendant la session
    let filtered = allPets.filter(pet => {
      // Si le profil est dans la liste des exclus, l'exclure TOUJOURS
      // Même si le refetch le ramène, il sera filtré ici
      return !recentlyLikedPets.has(pet.id)
    })
    
    // Filtrer ensuite les passes (session actuelle)
    filtered = filterPassedPets(filtered)
    // Puis filtrer les likes (session actuelle + permanents déjà exclus par le backend)
    // CRITIQUE : Ce filtrage garantit que les profils likés ne réapparaissent jamais, même après un refetch
    filtered = filterLikedPets(filtered)
    
    return filtered
  }, [allLoadedPets, potentialData, filterPassedPets, filterLikedPets, recentlyLikedPets])

  // HOTFIX 2025-12-11: Passer activePetId au hook pour les queryKeys
  // Hook pour likes instantanés avec passage immédiat au suivant
  const { like: handleLikeAction, pass: handlePassAction, isPending: isLikePending } = useInstantLike({
    activePetId, // HOTFIX: Passer activePetId pour les queryKeys
    distanceFilter,
    page,
    allowAllProfiles,
    onMatch: (conversationId) => {
      navigate(`/chat/${conversationId}`)
    },
    onNextProfile: (newIndex, petIdToRemove) => {
      // Passage INSTANTANÉ au prochain profil (optimistic update)
      // Retirer le profil liké/passé de allLoadedPets pour mise à jour immédiate
      if (petIdToRemove) {
        // Enregistrer le profil liké/passé pour éviter qu'il réapparaisse
        // CRITIQUE : Ajouter à la liste permanente de la session (sessionStorage)
        setRecentlyLikedPets(prev => {
          const newSet = new Set([...prev, petIdToRemove])
          // Sauvegarder immédiatement dans sessionStorage
          try {
            sessionStorage.setItem(SESSION_EXCLUDED_PETS_KEY, JSON.stringify(Array.from(newSet)))
          } catch {
            // Ignorer les erreurs de sessionStorage
          }
          return newSet
        })
        
        // MISE À JOUR SYNCHRONE pour garantir l'instantanéité
        // Ne pas utiliser startTransition ici car on veut une mise à jour immédiate
        setAllLoadedPets(prev => {
          // Retirer le profil liké/passé
          const filtered = prev.filter(pet => pet.id !== petIdToRemove)
          
          // Calculer immédiatement le nouvel index basé sur la nouvelle longueur
          const currentIndexValue = currentIndexRef.current
          let nextIndex = currentIndexValue
          
          // Si on retire le profil actuel, on reste au même index (le suivant prend sa place)
          // Mais on ajuste si l'index dépasse la nouvelle longueur
          if (filtered.length > 0) {
            if (currentIndexValue >= filtered.length) {
              nextIndex = Math.max(0, filtered.length - 1)
            }
            // Sinon, on reste au même index (le profil suivant prend la place)
          } else {
            nextIndex = 0
          }
          
          // Mettre à jour l'index IMMÉDIATEMENT de manière synchrone
          setCurrentIndex(nextIndex)
          
          return filtered
        })
        
        // 🔥 BUG 2 FIX : S'assurer que le profil est aussi retiré du cache React Query
        // pour éviter qu'il réapparaisse lors d'un refetch
        // ET filtrer aussi les likes/passes du cache pour garantir la cohérence
        // CRITIQUE : Utiliser activePetId dans le queryKey pour garantir la cohérence
        const matchingQueryKey = ['matching', activePetId, distanceFilter, page, allowAllProfiles]
        queryClient.setQueryData(matchingQueryKey, (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          // Retirer le profil liké/passé
          let filteredPets = petsList.filter(pet => pet.id !== petIdToRemove)
          // 🔥 BUG 2 FIX : Filtrer aussi les autres profils likés/passés du cache
          // pour garantir qu'ils ne réapparaissent jamais, même après un refetch
          filteredPets = filterLikedPets(filterPassedPets(filteredPets))
          return oldData.data?.data ? {
            ...oldData,
            data: {
              data: filteredPets,
              metadata: oldData.data.metadata || { total_found: filteredPets.length }
            }
          } : {
            ...oldData,
            data: filteredPets,
            metadata: oldData.metadata || { total_found: filteredPets.length }
          }
        })
        
        // 🔥 BUG 2 FIX : Mettre à jour aussi tous les autres query keys de matching
        // pour garantir la cohérence même si distanceFilter change
        queryClient.setQueriesData(
          { queryKey: ['matching'], exact: false },
          (oldData) => {
            if (!oldData) return oldData
            const petsList = oldData.data?.data || oldData.data || []
            // Retirer le profil liké/passé et filtrer les autres
            let filteredPets = petsList.filter(pet => pet.id !== petIdToRemove)
            filteredPets = filterLikedPets(filterPassedPets(filteredPets))
            return oldData.data?.data ? {
              ...oldData,
              data: {
                data: filteredPets,
                metadata: oldData.data.metadata || { total_found: filteredPets.length }
              }
            } : {
              ...oldData,
              data: filteredPets,
              metadata: oldData.metadata || { total_found: filteredPets.length }
            }
          }
        )
      }
      
      // Si on arrive à la fin, charger plus de chiens automatiquement
      const currentPetsLength = pets.length
      const currentIndexValue = currentIndexRef.current
      if (currentIndexValue >= currentPetsLength - 3 && !isLoadingMore && !isLoadingMatches) {
        const hasMore = potentialData?.data?.data?.length === INITIAL_LIMIT
        if (hasMore) {
          startTransition(() => {
          setIsLoadingMore(true)
          setPage(prev => prev + 1)
          })
        }
      }
      
      stopLoading()
    },
  })
  
  
  const currentPet = useMemo(() => {
    if (!Array.isArray(pets) || pets.length === 0) return null
    if (currentIndex < 0 || currentIndex >= pets.length) return null
    return pets[currentIndex] || null
  }, [pets, currentIndex])
  
  const matchingMetadata = useMemo(() => potentialData?.data?.metadata || null, [potentialData?.data])
  
  // Détecter si on affiche des profils d'autres villes et afficher une notification
  // Utiliser useMemo pour calculer l'état dérivé au lieu de setState dans useEffect
  const shouldShowOtherCitiesNotification = useMemo(() => {
    return matchingMetadata?.fallback_to_radius && pets.length > 0
  }, [matchingMetadata?.fallback_to_radius, pets.length])

  useEffect(() => {
    if (shouldShowOtherCitiesNotification) {
      // Utiliser startTransition pour éviter les cascading renders
      startTransition(() => {
        setShowOtherCitiesNotification(true)
      })
      // Masquer la notification après 10 secondes
      const timer = setTimeout(() => {
        startTransition(() => {
          setShowOtherCitiesNotification(false)
        })
      }, 10000)
      return () => clearTimeout(timer)
    } else {
      // Utiliser startTransition pour éviter les cascading renders
      startTransition(() => {
        setShowOtherCitiesNotification(false)
      })
    }
  }, [shouldShowOtherCitiesNotification])
  
  const myPets = useMemo(() => myPetsData?.data || [], [myPetsData?.data])
  const userLocation = locationData?.data
  
  // HOTFIX 2025-12-11: activePetId déjà récupéré plus haut pour le queryKey
  // Utiliser le store pour le chien actif (avec fallback sur les données React Query)
  const { setActivePet, getActivePetSafe } = useActivePetStore()
  
  // 🔥 INSTANTANÉ : Utiliser getActivePetSafe() pour garantir des données non-null
  const storeActivePet = getActivePetSafe()
  
  // Calculer le chien actif : priorité absolue au store (INSTANTANÉ), puis aux données React Query
  const mainPet = useMemo(() => {
    if (!myPets.length) return null
    
    // 🔥 CRITIQUE : Priorité absolue au store pour mise à jour INSTANTANÉE
    // Le store est mis à jour immédiatement dans useSetActiveDog, donc on l'utilise en premier
    if (activePetId && storeActivePet && storeActivePet.id === activePetId) {
      // Si on a les données du store, les utiliser directement (INSTANTANÉ)
      // getActivePetSafe() garantit que les données sont normalisées et sûres
      return { 
        ...storeActivePet, 
        is_matching_active: true,
      }
    }
    
    // Si le store n'a pas de données complètes, chercher dans le cache React Query
    if (activePetId) {
      // Chercher dans le cache React Query avec le flag is_matching_active
      const storePet = myPets.find(pet => pet.id === activePetId && pet.is_matching_active === true)
      if (storePet) {
        // Synchroniser le store avec les données React Query pour les prochaines fois
        setActivePet(storePet.id, storePet)
        return storePet
      }
      
      // Si pas trouvé avec le flag, utiliser quand même le pet du store (mise à jour optimiste)
      const petById = myPets.find(pet => pet.id === activePetId)
      if (petById) {
        // Mise à jour optimiste : forcer is_matching_active à true si c'est le pet du store
        // Synchroniser le store avec les données complètes
        setActivePet(petById.id, petById)
        return { ...petById, is_matching_active: true }
      }
      
      // Si le pet n'est pas dans myPets mais qu'on a les données du store, utiliser le store
      if (storeActivePet && storeActivePet.id === activePetId) {
        return { ...storeActivePet, is_matching_active: true }
      }
    }
    
    // Sinon, chercher dans les données React Query
    const activePet = myPets.find(pet => pet.is_matching_active === true)
    if (activePet) {
      // Synchroniser le store avec les données React Query
      setActivePet(activePet.id, activePet)
      return activePet
    }
    
    // Fallback : premier chien
    return myPets[0]
  }, [myPets, activePetId, storeActivePet, setActivePet])
  
  // Synchroniser le store quand les données changent (en arrière-plan)
  // CRITIQUE : Éviter la boucle infinie en vérifiant si les données ont vraiment changé
  const previousMainPetIdForSyncRef = useRef(null)
  useEffect(() => {
    if (mainPet && mainPet.is_matching_active && mainPet.id !== previousMainPetIdForSyncRef.current) {
      previousMainPetIdForSyncRef.current = mainPet.id
      // Seulement mettre à jour si les données sont différentes
      // Utiliser getActivePetSafe() pour éviter les comparaisons avec null/undefined
      const currentStorePet = getActivePetSafe()
      if (!currentStorePet || currentStorePet.id !== mainPet.id || currentStorePet.name !== mainPet.name) {
        setActivePet(mainPet.id, mainPet)
      }
    }
  }, [mainPet, getActivePetSafe, setActivePet])
  
  // 🔥 OPTIMISATION : Refetch en arrière-plan quand le chien actif change
  // L'UI utilise déjà les données du cache, donc pas de latence visible
  const previousMainPetIdForRefetchRef = useRef(mainPet?.id)
  useEffect(() => {
    const currentMainPetId = mainPet?.id
    const previousMainPetId = previousMainPetIdForRefetchRef.current
    
    // Si le chien actif a changé, invalider et refetch en arrière-plan
    if (currentMainPetId && currentMainPetId !== previousMainPetId && !isLoadingMatches) {
      previousMainPetIdForRefetchRef.current = currentMainPetId
      
      // Réinitialiser l'état de pagination instantanément
      startTransition(() => {
        setPage(1)
        setAllLoadedPets([])
        setCurrentIndex(0)
      })
      
      // Invalider et refetch en arrière-plan (non bloquant)
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active' })
      // Refetch en arrière-plan sans bloquer l'UI
      refetch().catch(() => {
        // Ignorer les erreurs silencieusement, l'UI utilise déjà le cache
      })
    }
  }, [mainPet?.id, queryClient, refetch, isLoadingMatches])

  // Charger automatiquement plus de chiens quand on approche de la fin
  useEffect(() => {
    // Si on est à moins de 5 chiens de la fin et qu'on n'est pas déjà en train de charger
    const petsLength = pets.length
    if (petsLength > 0 && currentIndex >= petsLength - 5 && !isLoadingMore && !isLoadingMatches) {
      const currentData = potentialData?.data?.data || potentialData?.data || []
      const hasMore = Array.isArray(currentData) && currentData.length === INITIAL_LIMIT
      if (hasMore) {
        startTransition(() => {
          setIsLoadingMore(true)
          setPage(prev => prev + 1)
        })
      }
    }
  }, [currentIndex, pets.length, isLoadingMore, isLoadingMatches, potentialData])

  // Handlers pour like/pass - INSTANTANÉS avec confirmations visuelles
  const handleLike = useCallback(() => {
    if (currentPet && !isLikePending) {
      // Démarrer le loader (masqué si < 400ms)
      startLoading()
      // Action instantanée : passage au suivant + like en arrière-plan
      handleLikeAction(currentPet.id, currentPet.id)
      
      // Animation de succès sur le bouton
      const likeButton = document.querySelector('.btn-like')
      if (likeButton) {
        likeButton.classList.add('success')
        setTimeout(() => {
          likeButton.classList.remove('success')
        }, 600)
      }
    }
  }, [currentPet, isLikePending, startLoading, handleLikeAction])

  const handlePass = useCallback(() => {
    if (currentPet && !isLikePending) {
      // Démarrer le loader (masqué si < 400ms)
      startLoading()
      // Ajouter au sessionStorage (instantané) - pour les passes uniquement
      addPassedPet(currentPet.id)
      // Action instantanée : passage au suivant + pass en arrière-plan
      handlePassAction(currentPet.id, currentPet.id)
    }
  }, [currentPet, isLikePending, startLoading, addPassedPet, handlePassAction])

  const handleDistanceFilterChange = useCallback((e) => {
    const value = parseInt(e.target.value) || null
    setDistanceFilter(value)
  }, [])

  const handleResetFilters = useCallback(() => {
    setDistanceFilter(settingsData?.data?.max_distance || 50)
  }, [settingsData?.data?.max_distance])

  const handleImageClick = useCallback(() => {
    if (isLikePending || !currentPet) return
    const imageUrl = getMatchingImageUrl(currentPet?.profile_picture_url) ||
      (currentPet?.images && Array.isArray(currentPet.images) && currentPet.images.length > 0 && currentPet.images[0]?.image_url
        ? getMatchingImageUrl(currentPet.images[0].image_url)
        : null)
    if (imageUrl) {
      setLightboxImage(imageUrl)
    }
  }, [currentPet, isLikePending])

  // Skeleton pendant le chargement initial
  if (isLoadingMatches || isLoadingPets || isLoadingLocation || isLoadingSettings) {
    return (
      <div className="matching-page">
        <div className="container">
          <SkeletonCard className="matching-skeleton-card" />
        </div>
      </div>
    )
  }

  // Vérifications prérequis
  if (!myPets.length) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Ajoutez un animal pour commencer</h2>
            <p>Le matching nécessite au moins un profil animal complet.</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer mon premier animal
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Protection contre undefined - vérifier que mainPet existe et a les propriétés nécessaires
  if (!mainPet) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucun animal actif</h2>
            <p>Veuillez définir un animal actif pour le matching.</p>
            <Link to="/pets" className="btn btn-primary">
              Gérer mes animaux
            </Link>
          </div>
        </div>
      </div>
    )
  }
  
  if (!mainPet.preferences) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">✨</div>
            <h2>Définissez les préférences de votre animal</h2>
            <p>
              Pour proposer des profils pertinents, MattingMatch a besoin des préférences de{' '}
              {mainPet.name || 'votre animal'}.
            </p>
            <Link to={`/pets/${mainPet.id}/preferences`} className="btn btn-primary">
              Définir mes préférences
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Vérifier si l'utilisateur a une localisation (ville ou coordonnées GPS)
  // Permettre l'accès si au moins une ville est enregistrée, même sans GPS précis
  const hasValidLocation = userLocation && (
    (userLocation.latitude && userLocation.longitude && 
     userLocation.latitude !== 0 && userLocation.longitude !== 0) ||
    (userLocation.city && userLocation.city.trim())
  )

  if (!hasValidLocation) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🧭</div>
            <h2>Configurez votre localisation</h2>
            <p>
              Le matching tient compte de la distance. Configurez au moins votre ville pour voir les
              animaux proches de vous.
            </p>
            <Link to="/location" className="btn btn-primary">
              Configurer ma localisation
            </Link>
          </div>
        </div>
      </div>
    )
  }

  if (matchesError) {
    const message =
      matchesError.response?.data?.error ||
      'Impossible de charger les profils à matcher pour le moment.'

    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Matching indisponible</h2>
            <p>{message}</p>
            <Link to="/pets" className="btn btn-outline">
              Vérifier mes animaux
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // Calculer la distance maximale actuelle et la distance maximale possible
  const currentMaxDistance = distanceFilter || settingsData?.data?.max_distance || 50
  const maxPossibleDistance = 200 // Distance maximale supportée
  const nextDistanceTier = getNextDistanceTier(currentMaxDistance)
  const canExtendDistance = currentMaxDistance < maxPossibleDistance

  // Vérifier si vraiment aucun profil disponible (après tous les fallbacks)
  const petsData = potentialData?.data?.data || potentialData?.data || []
  const isEmpty = Array.isArray(petsData) && petsData.length === 0
  const filteredPetsEmpty = pets.length === 0
  const reallyNoProfiles = isEmpty && filteredPetsEmpty && !isLoadingMatches && allowAllProfiles

  if (reallyNoProfiles) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucun profil disponible pour cette session</h2>
            <p>
              Après avoir recherché dans votre ville, votre rayon de recherche, 
              puis élargi progressivement jusqu'à 200 km, et enfin dans toute l'application, 
              aucun nouveau profil n'est disponible pour le moment.
            </p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666' }}>
              Revenez plus tard pour découvrir de nouveaux profils !
            </p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 CaniMeet est en lancement progressif. La communauté grandit chaque jour. 
              Votre patience est précieuse !
            </p>
            <div className="empty-state-actions">
              <button
                onClick={() => {
                  setAllowAllProfiles(false)
                  setDistanceFilter(settingsData?.data?.max_distance || 50)
                  queryClient.invalidateQueries({ queryKey: ['matching'] })
                  setPage(1)
                  setAllLoadedPets([])
                  setCurrentIndex(0)
                  refetch().then(() => {
                    setCurrentIndex(0)
                  })
                }}
                className="btn btn-primary"
              >
                Réinitialiser la recherche
              </button>
              <Link to="/pets" className="btn btn-outline">
                Gérer mes animaux
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  if (!currentPet || (pets.length === 0 && !isLoadingMatches && !isEmpty)) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Aucun profil à proposer pour le moment</h2>
            <p>
              {canExtendDistance 
                ? `Vous avez vu tous les profils disponibles dans un rayon de ${currentMaxDistance} km.`
                : 'Vous avez vu tous les profils disponibles dans votre secteur.'
              }
              {canExtendDistance && (
                <><br />Souhaitez-vous étendre la recherche à un rayon plus large ?</>
              )}
            </p>
            <p style={{ marginTop: '1rem', fontSize: '0.9rem', color: '#666', fontStyle: 'italic' }}>
              💡 CaniMeet démarre localement. La communauté grandit progressivement. 
              Revenez régulièrement pour découvrir de nouveaux profils !
            </p>
            <div className="empty-state-actions">
              {canExtendDistance && (
                <button
                  onClick={() => extendRadius(nextDistanceTier)}
                  className="btn btn-primary"
                >
                  Étendre la recherche ({nextDistanceTier} km)
                </button>
              )}
              <button
                onClick={() => {
                  queryClient.invalidateQueries({ queryKey: ['matching'] })
                  setPage(1)
                  setAllLoadedPets([])
                  setCurrentIndex(0)
                  refetch().then(() => {
                    setCurrentIndex(0)
                  })
                }}
                className="btn btn-outline"
              >
                Actualiser
              </button>
              <Link to="/pets" className="btn btn-outline">
                Gérer mes animaux
              </Link>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="matching-page">
      <div className="container">
        <h1>Découvrir</h1>

        <LegalDisclaimer type="matching" />

        {showOtherCitiesNotification && matchingMetadata?.fallback_to_radius && (
          <div className="matching-info-banner">
            <span className="info-icon">ℹ️</span>
            <p>
              Plus de profils disponibles dans votre ville. 
              Voici d'autres profils disponibles dans votre secteur :
            </p>
            <button 
              className="banner-close"
              onClick={() => setShowOtherCitiesNotification(false)}
              aria-label="Fermer"
            >
              ×
            </button>
          </div>
        )}

        {mainPet && (
          <div className="matching-filters-card">
            <div className="matching-filters-header">
              <ActivePetBadge variant="default" className="matching-active-pet" />
              {mainPet.is_matching_active && (
                <span className="active-indicator" title="Animal actif pour le matching">⭐ Actif</span>
              )}
            </div>
            <div className="matching-filters-body">
              <p className="matching-filters-hint">
                Ajustez la distance maximale pour affiner les profils proposés pour votre chien actif.
                Les profils sont recherchés dans toutes les villes selon votre distance maximale.
              </p>

              <div className="matching-filters-controls">
                <div className="filter-group">
                  <label htmlFor="distance-filter">Distance max (km)</label>
                  <input
                    id="distance-filter"
                    type="number"
                    value={distanceFilter || settingsData?.data?.max_distance || 50}
                    onChange={handleDistanceFilterChange}
                    min="1"
                    max="200"
                    className="filter-input"
                  />
                </div>

                {distanceFilter !== (settingsData?.data?.max_distance || 50) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={handleResetFilters}
                  >
                    Réinitialiser le filtre
                  </button>
                )}
              </div>

              <div className="matching-filters-actions">
                <Link
                  to={`/pets/${mainPet.id}/preferences`}
                  className="btn btn-outline btn-sm"
                >
                  Préférences de matching
                </Link>
                <Link
                  to="/settings"
                  className="btn btn-outline btn-sm"
                >
                  Paramètres complets
                </Link>
                <Link
                  to="/pets"
                  className="btn btn-outline btn-sm"
                  title="Gérer vos animaux et définir l'animal actif pour le matching"
                >
                  {mainPet?.is_matching_active ? 'Changer d\'animal actif' : 'Définir un animal actif'}
                </Link>
              </div>
            </div>
          </div>
        )}

        <div className={`matching-card ${isLikePending ? 'processing' : ''}`}>
          {showLoader && isLikePending && (
            <div className="processing-overlay">
              <div className="processing-indicator">
                <span className="spinner-small"></span>
                <span className="processing-text">Enregistrement...</span>
              </div>
            </div>
          )}
          {isLoadingMore && (
            <div className="loading-more-indicator">
              <span className="spinner-small"></span>
              <span>Chargement de plus de profils...</span>
            </div>
          )}
          
          <div className="pet-image-container">
            <div
              onClick={handleImageClick}
              style={{ cursor: isLikePending ? 'wait' : 'pointer' }}
            >
              <LazyImage
                src={
                  getMatchingImageUrl(currentPet?.profile_picture_url) ||
                  (currentPet?.images && Array.isArray(currentPet.images) && currentPet.images.length > 0 && currentPet.images[0]?.image_url
                    ? getMatchingImageUrl(currentPet.images[0].image_url)
                    : null)
                }
                alt={currentPet?.name || 'Profil'}
                className={`pet-image ${isLikePending ? 'processing' : ''}`}
                placeholder="🐾"
              />
            </div>
            {currentPet.compatibility_score && (
              <div className="compatibility-badge">
                <span className="compatibility-score">{currentPet.compatibility_score}%</span>
                <span className="compatibility-label">compatibilité</span>
              </div>
            )}
          </div>

          <div className="pet-info">
            <h2>{currentPet.name}</h2>
            <div className="pet-details">
              <span>{currentPet.type}</span>
              {currentPet.breed && <span>• {currentPet.breed}</span>}
              {currentPet.age && <span>• {currentPet.age}</span>}
            </div>
            {currentPet.description && (
              <p className="pet-description">{currentPet.description}</p>
            )}
            <div className="pet-attributes">
              {currentPet.is_sterilized && <span className="badge">Stérilisé</span>}
              {currentPet.has_vaccines && <span className="badge">Vacciné</span>}
              {currentPet.is_dominant && <span className="badge">Dominant</span>}
            </div>
            <div className="pet-actions-secondary">
              <Link
                to={`/pets/${currentPet.id}`}
                state={{ from: 'matching' }}
                className="btn btn-outline btn-sm"
              >
                Voir le profil complet
              </Link>
            </div>
          </div>

          <div className="matching-actions">
            <button
              onClick={handlePass}
              className={`btn btn-pass btn-lg ${isLikePending ? 'processing' : ''}`}
              disabled={isLikePending}
              aria-label="Passer ce profil"
            >
              {showLoader && isLikePending ? (
                <>
                  <span className="spinner-small"></span>
                  <span>Passage...</span>
                </>
              ) : (
                <>✕ Passer</>
              )}
            </button>
            <button
              onClick={handleLike}
              className={`btn btn-like btn-lg ${isLikePending ? 'processing' : ''}`}
              disabled={isLikePending}
              aria-label="Like ce profil"
            >
              {showLoader && isLikePending ? (
                <>
                  <span className="spinner-small"></span>
                  <span>Like...</span>
                </>
              ) : (
                <>❤️ Like</>
              )}
            </button>
          </div>
        </div>
      </div>

      {lightboxImage && (
        <div 
          className="lightbox-overlay"
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Fermer"
            >
              ×
            </button>
            <LazyImage src={lightboxImage} alt={currentPet?.name || 'Image du profil'} className="lightbox-image" />
          </div>
        </div>
      )}

      {/* Modale d'élargissement du rayon */}
      {showExtendRadiusModal && (
        <div 
          className="modal-overlay"
          onClick={() => setShowExtendRadiusModal(false)}
        >
          <div className="modal-content" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Élargir votre recherche ?</h2>
              <button 
                className="modal-close"
                onClick={() => setShowExtendRadiusModal(false)}
                aria-label="Fermer"
              >
                ×
              </button>
            </div>
            <div className="modal-body">
              <p>
                Aucun chien trouvé dans votre zone actuelle ({currentMaxDistance} km).
              </p>
              <p>
                Voulez-vous étendre votre rayon de recherche à <strong>{nextDistanceTier} km</strong> ?
              </p>
            </div>
            <div className="modal-footer">
              <button
                onClick={() => extendRadius(nextDistanceTier)}
                className="btn btn-primary"
              >
                Oui, étendre à {nextDistanceTier} km
              </button>
              <button
                onClick={() => setShowExtendRadiusModal(false)}
                className="btn btn-outline"
              >
                Non, garder {currentMaxDistance} km
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
