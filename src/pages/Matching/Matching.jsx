import { useState, useMemo, useCallback, useEffect, startTransition, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { matchApi, petApi, locationApi, userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

// Fonction spécifique pour Matching : retourne l'URL originale sans modification
// LazyImage gérera automatiquement le fallback entre les formats (WebP, JPEG, PNG, JPG)
const MATCHING_MAX_RADIUS = 200
const MATCHING_RADIUS_STEP = 5
const MATCHING_SLIDER_TRACK = '#FF6B35'
const MATCHING_SLIDER_BG = '#E5E7EB'

const getMatchingImageUrl = (imageUrl) => {
  // Protection : vérifier que imageUrl est une string valide
  if (!imageUrl || typeof imageUrl !== 'string') return null
  
  // Nettoyer l'URL (supprimer les espaces)
  const cleanedUrl = imageUrl.trim()
  if (!cleanedUrl) return null
  
  let processedUrl = cleanedUrl
  
  // Si l'URL commence par /uploads, ajouter /api devant
  if (cleanedUrl.startsWith('/uploads')) {
    processedUrl = `/api${cleanedUrl}`
  }
  // Si l'URL commence déjà par /api, la retourner telle quelle
  else if (cleanedUrl.startsWith('/api')) {
    processedUrl = cleanedUrl
  }
  // Si c'est une URL complète (http/https), la retourner telle quelle
  else if (cleanedUrl.startsWith('http://') || cleanedUrl.startsWith('https://')) {
    processedUrl = cleanedUrl
  }
  // Sinon, retourner telle quelle (LazyImage gérera le fallback)
  else {
    processedUrl = cleanedUrl
  }
  
  // IMPORTANT : Retourner l'URL originale telle quelle
  // LazyImage essaiera automatiquement toutes les variantes (WebP, JPEG, PNG, JPG)
  // dans l'ordre optimal pour trouver l'image qui existe vraiment
  return processedUrl
}

const buildMatchingSliderStyle = (value) => {
  const clamped = Math.min(Math.max(value, 0), MATCHING_MAX_RADIUS)
  const filledPercent = (clamped / MATCHING_MAX_RADIUS) * 100
  return {
    background: `linear-gradient(90deg, ${MATCHING_SLIDER_TRACK} 0%, ${MATCHING_SLIDER_TRACK} ${filledPercent}%, ${MATCHING_SLIDER_BG} ${filledPercent}%)`
  }
}
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import LazyImage from '@/components/LazyImage/LazyImage'
import { usePassedPets } from '@/hooks/usePassedPets'
import { useRewindStack } from '@/hooks/useRewindStack'
import { useLikedPets } from '@/hooks/useLikedPets'
import { useInstantLike } from '@/hooks/useInstantLike'
import { useSmartLoader } from '@/hooks/useSmartLoader'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import { PHASE_1 } from '@/config/phase1'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import SubscriptionBanner from '@/components/Subscription/SubscriptionBanner'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import MatchingCard from '@/components/MatchingCard/MatchingCard'
import { SkeletonCard } from '@/components/Skeleton'
import './Matching.scss'
import {
  getPremiumMatchingFilters,
  hasActivePremiumFilters,
  normalizePremiumFilters,
} from '@/lib/premiumMatchingFilters'

export default function Matching() {
  const { user } = useAuthStore() 
  const navigate = useNavigate()
  const location = useLocation()
  const [currentIndex, setCurrentIndex] = useState(0)
  const currentIndexRef = useRef(0)
  const queryClient = useQueryClient()
  const { addPassedPet, removePassedPet, filterPassedPets } = usePassedPets()
  const { filterLikedPets } = useLikedPets()
  const { startLoading, stopLoading } = useSmartLoader()
  const { limits, isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const rewind = useRewindStack({ maxSize: 20 })
  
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
      // Normaliser en string pour éviter les bugs number vs string (comparaisons strictes)
      return new Set(Array.isArray(array) ? array.map((id) => String(id)) : [])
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
  const sanitizedDistanceFilter = Math.min(
    Math.max(
      distanceFilter ?? 50,
      0
    ),
    MATCHING_MAX_RADIUS
  )
  
  const matchingDistanceKey = sanitizedDistanceFilter

  // Query pour la localisation - Optimisé
  const { data: locationData, isLoading: isLoadingLocation } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 🔥 FIX P2 : 5 minutes (localisation change rarement)
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement (localisation stable)
    refetchOnReconnect: false,
    refetchOnMount: false, // Ne pas refetch si déjà en cache
    retry: 1,
    refetchInterval: false,
    gcTime: 10 * 60 * 1000, // Garder en cache 10 minutes
  })

  // Vérifier si la localisation est configurée (pour désactiver la query si nécessaire)
  const userLocation = locationData?.data
  
  // Vérifier que l'utilisateur a configuré sa localisation (OBLIGATOIRE)
  // Défini ici pour être utilisé dans la query enabled
  const hasLocation = !!(
    userLocation &&
    (userLocation.city || (userLocation.latitude && userLocation.longitude))
  )

  // Query pour les matches potentiels - Optimisé pour < 0.5s
  // HOTFIX: queryKey inclut activeDogId pour isoler les résultats par chien
  const {
    data: potentialData,
    isLoading: isLoadingMatches,
    error: matchesError,
    refetch,
  } = useQuery({
    queryKey: ['matching', activePetId, matchingDistanceKey, page],
    queryFn: () => matchApi.getPotentialMatches({ 
      limit: INITIAL_LIMIT,
      page: page,
      max_distance: matchingDistanceKey,
    }),
    enabled: !!activePetId && hasLocation, // Ne pas charger si pas de chien actif OU pas de localisation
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
    staleTime: 2 * 60 * 1000, // 🔥 FIX P2 : 2 minutes (pets changent rarement)
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement
    refetchOnReconnect: false,
    refetchOnMount: false, // Ne pas refetch si déjà en cache
    retry: 1,
    refetchInterval: false,
    gcTime: 5 * 60 * 1000, // Garder en cache 5 minutes
  })

  // Query pour les paramètres utilisateur - Optimisé
  const { data: settingsData, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['user-settings'],
    queryFn: () => userApi.getSettings(),
    enabled: !!user,
    staleTime: 5 * 60 * 1000, // 🔥 FIX P2 : 5 minutes (settings changent rarement)
    refetchOnWindowFocus: false, // Ne pas refetch automatiquement
    refetchOnReconnect: false,
    refetchOnMount: false, // Ne pas refetch si déjà en cache
    retry: 1,
    refetchInterval: false,
    gcTime: 10 * 60 * 1000, // Garder en cache 10 minutes
  })

  // La distance est un signal de priorité (pas une barrière d'affichage)
  const sliderMinDistance = 0

  // Initialiser le filtre de distance avec les paramètres utilisateur
  // - si l'utilisateur a déjà une préférence, on la respecte
  // - sinon, fallback à 50 km
  useEffect(() => {
    if (distanceFilter === null) {
      startTransition(() => {
        const userMax = settingsData?.data?.max_distance
        const fallback = 50
        const initial = Math.min(Math.max(userMax ?? fallback, sliderMinDistance), MATCHING_MAX_RADIUS)
        setDistanceFilter(initial)
      })
    }
  }, [settingsData?.data?.max_distance, distanceFilter, sliderMinDistance])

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
  }, [matchingDistanceKey, activePetId])

  // 🔥 STRICT : Relancer/Recharger = reset pagination + reset deck UI + invalidation ciblée
  // IMPORTANT: ne JAMAIS vider les exclusions (likes/passes/exclus de session)
  const strictReloadPendingRef = useRef(false)
  const [strictReloadToken, setStrictReloadToken] = useState(0)

  const strictResetAndReloadSelection = useCallback(() => {
    strictReloadPendingRef.current = true

    // Reset UI instantané (sans toucher aux exclusions)
    startTransition(() => {
      setIsLoadingMore(false)
      setPage(1)
      setAllLoadedPets([])
      setCurrentIndex(0)
    })

    // Déclencher l’effet de refetch après que page=1 soit appliqué
    setStrictReloadToken(Date.now())
  }, [])

  // Quand le reset est appliqué, invalider/refetch le matching de façon ciblée
  useEffect(() => {
    if (!strictReloadPendingRef.current) return
    if (!activePetId) return
    if (page !== 1) return

    strictReloadPendingRef.current = false

    // Invalidation ciblée: matching pour ce chien + cette distance (toutes pages)
    queryClient.invalidateQueries({
      queryKey: ['matching', activePetId, matchingDistanceKey],
      exact: false,
      refetchType: 'active',
    })

    // Best-effort: forcer aussi le refetch du query actif (page=1)
    refetch?.().catch(() => {})
  }, [strictReloadToken, page, activePetId, matchingDistanceKey, queryClient, refetch])

  // Accumuler les chiens chargés au fur et à mesure
  useEffect(() => {
    if (potentialData?.data) {
      const newPets = potentialData.data.data || potentialData.data || []
      startTransition(() => {
        // 🔥 BUG 2 FIX : Filtrer les profils récemment likés/passés pour éviter qu'ils réapparaissent
        const filteredByRecent = newPets.filter(pet => {
          // Si le profil est dans la liste des récemment likés, l'exclure
          return !recentlyLikedPets.has(String(pet?.id))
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
    } else if (matchesError) {
      // 🔥 FIX CRITIQUE : Réinitialiser isLoadingMore en cas d'erreur pour éviter UI bloquée
      startTransition(() => {
        setIsLoadingMore(false)
      })
    }
  }, [potentialData, matchesError, page, filterLikedPets, filterPassedPets, recentlyLikedPets])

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
      return !recentlyLikedPets.has(String(pet?.id))
    })
    
    // Filtres Premium (persistés) — appliqués AVANT les filtres de session
    // (ainsi, Rewind peut retirer un pass et retrouver le profil dans un deck filtré).
    if (isPremium) {
      const stored = normalizePremiumFilters(getPremiumMatchingFilters(activePetId))
      const hasFilters = hasActivePremiumFilters(stored)
      if (hasFilters) {
        const extractYears = (ageString) => {
          if (!ageString) return null
          const m = String(ageString).match(/(\d+)/)
          return m ? Number(m[1]) : null
        }
        const sizeCategory = (weight) => {
          const w = Number(weight)
          if (!Number.isFinite(w) || w <= 0) return null
          if (w < 10) return 'small'
          if (w < 25) return 'medium'
          return 'large'
        }

        const ageMin = stored.ageMin !== '' ? Number(stored.ageMin) : null
        const ageMax = stored.ageMax !== '' ? Number(stored.ageMax) : null
        const breed = String(stored.breed || '').trim().toLowerCase()
        const size = String(stored.size || '').trim()

        filtered = filtered.filter((p) => {
          if (!p) return false

          if (Number.isFinite(ageMin) || Number.isFinite(ageMax)) {
            const y = extractYears(p.age)
            if (y !== null) {
              if (Number.isFinite(ageMin) && y < ageMin) return false
              if (Number.isFinite(ageMax) && y > ageMax) return false
            }
          }

          if (breed) {
            const b = String(p.breed || '').toLowerCase()
            if (!b.includes(breed)) return false
          }

          if (stored.sterilized && !p.is_sterilized) return false
          if (stored.vaccinated && !p.has_vaccines) return false
          if (stored.dominant && !p.is_dominant) return false

          if (size) {
            const cat = sizeCategory(p.weight)
            if (cat && cat !== size) return false
          }

          return true
        })
      }
    }

    // Filtrer ensuite les passes (session actuelle)
    filtered = filterPassedPets(filtered)
    // Puis filtrer les likes (session actuelle + permanents déjà exclus par le backend)
    // CRITIQUE : Ce filtrage garantit que les profils likés ne réapparaissent jamais, même après un refetch
    filtered = filterLikedPets(filtered)
    
    return filtered
  }, [allLoadedPets, potentialData, filterPassedPets, filterLikedPets, recentlyLikedPets, isPremium, activePetId])

  // HOTFIX 2025-12-11: Passer activePetId au hook pour les queryKeys
  // Hook pour likes instantanés avec passage immédiat au suivant
  const { like: handleLikeAction, pass: handlePassAction, isPending: isLikePending } = useInstantLike({
    activePetId, // HOTFIX: Passer activePetId pour les queryKeys
    distanceFilter: matchingDistanceKey,
    page,
    onMatch: (conversationId) => {
      navigate(`/chat/${conversationId}`)
    },
    onNextProfile: (newIndex, petIdToRemove) => {
      // Passage INSTANTANÉ au prochain profil (optimistic update)
      // Retirer le profil liké/passé de allLoadedPets pour mise à jour immédiate
      if (petIdToRemove) {
        const petKeyToRemove = String(petIdToRemove)
        // Enregistrer le profil liké/passé pour éviter qu'il réapparaisse
        // CRITIQUE : Ajouter à la liste permanente de la session (sessionStorage)
        setRecentlyLikedPets(prev => {
          const newSet = new Set([...prev, petKeyToRemove])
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
          const filtered = prev.filter(pet => String(pet?.id) !== petKeyToRemove)
          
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
        const matchingQueryKey = ['matching', activePetId, matchingDistanceKey, page]
        queryClient.setQueryData(matchingQueryKey, (oldData) => {
          if (!oldData) return oldData
          const petsList = oldData.data?.data || oldData.data || []
          // Retirer le profil liké/passé
          let filteredPets = petsList.filter(pet => String(pet?.id) !== petKeyToRemove)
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
            let filteredPets = petsList.filter(pet => String(pet?.id) !== petKeyToRemove)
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
        // Mode PHASE_1 : max 10 profils par réponse → pas de pagination "load more"
        const phase1NoMore = PHASE_1 || matchingMetadata?.phase_1
        const hasMore = !phase1NoMore && potentialData?.data?.data?.length === INITIAL_LIMIT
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
  
  // NOTE: pas de memoization (compat React Compiler) – lecture directe
  const matchingMetadata = potentialData?.data?.metadata || null

  // Mode PHASE_1 – Modale contextuelle "profils à proximité"
  useEffect(() => {
    if (!PHASE_1) return
    if (!matchingMetadata?.phase_1) return
    const localCount = matchingMetadata?.local_selected
    if (typeof localCount === 'number' && localCount > 0) {
      try {
        window.dispatchEvent(new CustomEvent('phase1:local_profiles', { detail: { count: localCount } }))
      } catch {
        // ignore
      }
    }
  }, [matchingMetadata?.phase_1, matchingMetadata?.local_selected])
  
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
  // userLocation est déjà défini plus haut (ligne 157) pour la vérification de hasLocation
  
  const locationCityLabel =
    userLocation?.city?.trim() ||
    userLocation?.region?.trim() ||
    userLocation?.country ||
    'Votre ville'

  // HOTFIX 2025-12-11: activePetId déjà récupéré plus haut pour le queryKey
  // Utiliser le store pour le chien actif (avec fallback sur les données React Query)
  const { setActivePet, getActivePetSafe } = useActivePetStore()
  
  // 🔥 INSTANTANÉ : Utiliser getActivePetSafe() pour garantir des données non-null
  const storeActivePet = getActivePetSafe()
  
  // userLocation est déjà défini plus haut (ligne 157) pour la vérification de hasLocation
  // Réutiliser la même variable pour éviter les duplications
  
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
      // Vérifier les limites avant d'agir
      if (!isPremium && limits) {
        const swipeCheck = limits.current?.daily?.swipes || 0
        const swipeLimit = limits.limits?.swipes || 10
        if (swipeLimit !== -1 && swipeCheck >= swipeLimit) {
          setUpgradeModal({
            error: {
              message: `Vous avez atteint la limite quotidienne (${swipeLimit} swipes).`,
              upgrade_message: 'Premium supprime cette limite et ajoute des options de confort (filtres, visibilité, “Qui m’a liké ?”).',
            },
            upgradeAction: 'upgrade_to_premium',
          })
          return
        }
      }
      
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
  }, [currentPet, isLikePending, startLoading, handleLikeAction, isPremium, limits, setUpgradeModal])

  const handlePass = useCallback(() => {
    if (currentPet && !isLikePending) {
      // Démarrer le loader (masqué si < 400ms)
      startLoading()
      // Ajouter au sessionStorage (instantané) - pour les passes uniquement
      addPassedPet(currentPet.id)
      // Rewind (pile session) — permet de "revoir" un profil passé récemment (Premium)
      rewind.push(currentPet.id)
      // Action instantanée : passage au suivant + pass en arrière-plan
      handlePassAction(currentPet.id, currentPet.id)
    }
  }, [currentPet, isLikePending, startLoading, addPassedPet, handlePassAction, rewind])

  const handleRewind = useCallback(() => {
    if (!isPremium) {
      setUpgradeModal({
        error: {
          message: 'Rewind est une option Premium',
          upgrade_message: 'Premium permet de revoir un profil passé récemment.',
        },
        upgradeAction: 'upgrade_to_premium',
      })
      return
    }

    const last = rewind.peek()
    if (!last) return

    // Retirer du stack d'abord (évite boucles)
    rewind.pop()
    // Undo pass: retirer des passes pour qu’il réapparaisse dans la liste filtrée
    removePassedPet(last)

    // Revenir à l'index du profil si présent dans le deck déjà chargé
    const idx = allLoadedPets.findIndex((p) => p?.id === last)
    if (idx >= 0) {
      startTransition(() => {
        setCurrentIndex(idx)
      })
    } else {
      // Fallback : refetch (best-effort)
      refetch?.().catch(() => {})
    }
  }, [isPremium, rewind, removePassedPet, allLoadedPets, refetch, setUpgradeModal])

  // Support : si on arrive depuis la page Rewind avec ?rewind=1, déclencher un rewind automatiquement.
  useEffect(() => {
    const params = new URLSearchParams(location.search || '')
    if (params.get('rewind') !== '1') return

    // Déclencher après mount (best-effort)
    handleRewind()

    // Nettoyer le query param pour éviter les boucles
    try {
      navigate('/matching', { replace: true })
    } catch {
      // ignore
    }
  }, [location.search, handleRewind, navigate])

  const handleRadiusSliderChange = useCallback((e) => {
    const rawValue = Number(e.target.value)
    const minValue = sliderMinDistance
    const clampedValue = Math.min(Math.max(rawValue, minValue), MATCHING_MAX_RADIUS)
    setDistanceFilter(clampedValue)
  }, [sliderMinDistance])

  const handleResetFilters = useCallback(() => {
    const defaultValue = settingsData?.data?.max_distance ?? 50
    const nextDistance = Math.min(Math.max(defaultValue, sliderMinDistance), MATCHING_MAX_RADIUS)
    setDistanceFilter(nextDistance)
  }, [settingsData?.data?.max_distance, sliderMinDistance])

  // ✅ UX POLISH : État de chargement avec feedback visuel rassurant
  if (isLoadingMatches || isLoadingPets || isLoadingLocation || isLoadingSettings) {
    return (
      <div className="matching-page">
        <div className="container">
          <div style={{ textAlign: 'center', padding: '2rem 0' }}>
            <SkeletonCard className="matching-skeleton-card" />
            <p style={{ marginTop: '1rem', color: '#6B7280', fontSize: '0.875rem' }}>
              Recherche de profils compatibles...
            </p>
          </div>
        </div>
      </div>
    )
  }

  // UX AMÉLIORÉ : États vides plus guidants
  if (!myPets.length) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Créez le profil de votre animal</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour commencer à découvrir des compagnons de balade, vous devez d'abord créer le profil de votre animal.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#f0fdf4', 
              borderRadius: '8px',
              border: '1px solid #86efac'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#16a34a' }}>
                <strong>💡 Un profil complet augmente vos chances :</strong>
                <br />
                • Ajoutez plusieurs photos de votre animal
                <br />
                • Remplissez la description et les informations de santé
                <br />
                • Configurez vos préférences de matching
              </p>
            </div>
            <Link to="/pets/new" className="btn btn-primary">
              ➕ Créer mon premier animal
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // UX AMÉLIORÉ : Message plus clair pour animal actif manquant
  if (!mainPet) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Sélectionnez un animal actif</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour découvrir des matches, vous devez d'abord sélectionner un animal actif depuis la page d'accueil.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1' }}>
                💡 L'animal actif est utilisé pour le matching. Vous pouvez le changer à tout moment depuis la page d'accueil.
              </p>
            </div>
            <Link to="/" className="btn btn-primary">
              ← Retour à l'accueil
            </Link>
          </div>
        </div>
      </div>
    )
  }

  // UX AMÉLIORÉ : Guidance pour localisation
  if (!hasLocation) {
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">📍</div>
            <h2>Configurez votre localisation</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour découvrir des profils près de chez vous, vous devez d'abord configurer votre localisation.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#fef3c7', 
              borderRadius: '8px',
              border: '1px solid #fde047'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#d97706' }}>
                💡 Votre localisation est utilisée uniquement pour trouver des propriétaires près de chez vous. 
                Elle n'est jamais partagée avec d'autres utilisateurs.
              </p>
            </div>
            <Link to="/location" className="btn btn-primary">
              📍 Configurer ma localisation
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

  const hasExactLocation = !!(
    userLocation &&
    userLocation.latitude &&
    userLocation.longitude &&
    userLocation.latitude !== 0 &&
    userLocation.longitude !== 0 &&
    userLocation.address_validated
  )

  if (matchesError) {
    const message =
      matchesError.response?.data?.error ||
      'Impossible de charger les profils à matcher pour le moment.'

    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Impossible de charger les profils</h2>
            <p style={{ marginBottom: '1rem', color: '#6B7280' }}>{message}</p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '0.75rem', 
              backgroundColor: '#fef3c7', 
              borderRadius: '8px',
              border: '1px solid #fde047'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#d97706', lineHeight: '1.5' }}>
                💡 <strong>Conseil :</strong> Assurez-vous que votre animal actif est bien configuré et que votre localisation est définie.
              </p>
            </div>
            <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
              <Link to="/pets" className="btn btn-primary">
                🐾 Vérifier mes animaux
              </Link>
              <button
                onClick={() => refetch()}
                className="btn btn-outline"
                aria-label="Réessayer de charger les profils"
              >
                🔄 Réessayer
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  const currentMaxDistance = matchingDistanceKey
  const sliderTrackStyle = buildMatchingSliderStyle(currentMaxDistance)

  const filteredPetsEmpty = pets.length === 0
  const showNoProfilesEmptyState = !isLoadingMatches && filteredPetsEmpty
  
  // Vérifier si c'est un nouvel utilisateur (pas encore de likes/passes)
  const isNewUser = recentlyLikedPets.size === 0 && allLoadedPets.length === 0 && !potentialData?.data?.data?.length
  
  // Vérifier si l'utilisateur n'a pas de localisation configurée
  const hasNoLocation = !userLocation || (!userLocation.city && !userLocation.latitude)
  
  const premiumFiltersActive = (() => {
    if (!isPremium) return false
    const stored = normalizePremiumFilters(getPremiumMatchingFilters(activePetId))
    return hasActivePremiumFilters(stored)
  })()

  // UX AMÉLIORÉ : États vides plus clairs et guidants
  const matchingEmptyState = isNewUser ? (
    <div className="empty-state">
      <div className="empty-icon">👋</div>
      <h2>Bienvenue sur CaniMeet !</h2>
      {hasNoLocation ? (
        <>
          <p className="empty-micro-copy">
            <strong>Première étape :</strong> Configurez votre localisation pour découvrir des profils près de chez vous.
            <br />
            <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
              C'est rapide et sécurisé. Nous utilisons uniquement votre ville ou une zone approximative.
            </span>
          </p>
          <div className="empty-state-actions">
            <Link to="/location" className="btn btn-primary">
              📍 Configurer ma localisation
            </Link>
            <Link to="/onboarding" className="btn btn-ghost" style={{ marginTop: '0.5rem' }}>
              Voir le guide de démarrage
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="empty-micro-copy">
            {potentialData?.data?.data?.length === 0 ? (
              <>
                <strong>Pas encore de profils dans votre zone.</strong>
                <br />
                <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
                  Créez une activité ou planifiez une balade pour rencontrer d'autres propriétaires et augmenter votre visibilité !
                </span>
              </>
            ) : (
              <>
                <strong>Chargement des profils...</strong>
                <br />
                <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
                  Nous recherchons des profils compatibles près de chez vous.
                </span>
              </>
            )}
          </p>
          <div className="empty-state-actions">
            {potentialData?.data?.data?.length === 0 && (
              <button
                type="button"
                className="btn btn-primary"
                onClick={strictResetAndReloadSelection}
              >
                🔄 Relancer la recherche
              </button>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%', marginTop: '1rem' }}>
              <Link to="/activities/new" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                🎯 Créer une activité
              </Link>
              <Link to="/home" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
                🚶 Planifier une balade
              </Link>
            </div>
          </div>
          <div className="empty-state-suggestions" style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(0,0,0,0.1)' }}>
            <p className="empty-micro-copy" style={{ marginBottom: '0.75rem', fontSize: '0.875rem', opacity: 0.9 }}>
              <strong>💡 Pourquoi créer une activité ?</strong>
              <br />
              Les activités augmentent votre visibilité et permettent aux autres propriétaires de vous découvrir. C'est le meilleur moyen de rencontrer de nouveaux profils !
            </p>
          </div>
        </>
      )}
    </div>
  ) : (
    <div className="empty-state">
      <div className="empty-icon">🐾</div>
      <h2>Vous avez parcouru tous les profils disponibles</h2>
      <p className="empty-micro-copy">
        <strong>Bonne nouvelle :</strong> Vous avez vu tous les profils de cette sélection !
        <br />
        <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
          De nouveaux profils apparaissent régulièrement. En attendant, créez une activité pour rencontrer d'autres propriétaires.
        </span>
      </p>
      {premiumFiltersActive && (
        <div style={{ 
          marginTop: '1rem', 
          padding: '0.75rem', 
          backgroundColor: 'rgba(255, 107, 53, 0.1)', 
          borderRadius: '8px',
          border: '1px solid rgba(255, 107, 53, 0.2)'
        }}>
          <p className="empty-micro-copy" style={{ margin: 0, fontSize: '0.875rem' }}>
            <strong>💎 Filtres Premium actifs</strong>
            <br />
            Vos filtres peuvent limiter les résultats. Essayez de les ajuster pour voir plus de profils.
        </p>
        </div>
      )}
      <div className="empty-state-actions" style={{ marginTop: '1.5rem' }}>
        <button
          type="button"
          className="btn btn-primary"
          onClick={strictResetAndReloadSelection}
        >
          🔄 Revoir des profils
        </button>
        {premiumFiltersActive && (
          <Link to="/premium/filters" className="btn btn-outline" style={{ marginTop: '0.5rem' }}>
            ⚙️ Ajuster mes filtres Premium
          </Link>
        )}
      </div>
      <div className="empty-state-suggestions" style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(0,0,0,0.1)' }}>
        <p className="empty-micro-copy" style={{ marginBottom: '0.75rem', fontWeight: 600, color: 'var(--color-primary, #FF6B35)' }}>
          💡 Rencontrez plus de profils en étant actif !
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <Link to="/activities/new" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
            🎯 Créer une activité
          </Link>
          <Link to="/home" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
            🚶 Planifier une balade
          </Link>
        </div>
        <p className="empty-micro-copy" style={{ marginTop: '0.75rem', fontSize: '0.875rem', opacity: 0.8 }}>
          Les activités et balades augmentent votre visibilité et permettent aux autres propriétaires de vous découvrir.
        </p>
      </div>
    </div>
  )

  const matchingContent = showNoProfilesEmptyState || !currentPet ? matchingEmptyState : (
    <MatchingCard
      pet={currentPet}
      onLike={handleLike}
      onPass={handlePass}
      onRewind={handleRewind}
      // ✅ Teasing Premium : visible aussi pour les comptes Free (mais l'action reste verrouillée)
      showRewind={true}
      canRewind={rewind.stack.length > 0}
      isPending={isLikePending}
      getImageUrl={getMatchingImageUrl}
      showExactDistance={hasExactLocation}
      userCity={userLocation?.city || null}
    />
  )

  const renderFiltersCard = () => {
    if (!mainPet) return null
    const defaultDistanceSetting = settingsData?.data?.max_distance ?? 50
    const isDistanceDefault = distanceFilter === null || distanceFilter === defaultDistanceSetting
    // const radiusBadgeLabels = []
    // const premiumRadiusProgression = []

    return (
      <div className="matching-filters-card">
        <div className="matching-filters-header">
          <ActivePetBadge variant="default" className="matching-active-pet" />
          {mainPet.is_matching_active && (
            <span className="active-indicator" title="Animal actif pour le matching">⭐ Actif</span>
          )}
        </div>
        <div className="matching-filters-body">
          <p className="matching-filters-hint">
            Ajustez la priorité de proximité. Plus la valeur est faible, plus les profils proches remontent en premier.
          </p>
          <div className="matching-filters-controls">
            <div className="radius-control">
              <div className="radius-control-header">
              <label htmlFor="matching-radius-slider">Priorité de proximité</label>
                <span>{currentMaxDistance} km</span>
              </div>
              <input
                id="matching-radius-slider"
                type="range"
                min={sliderMinDistance}
                max={MATCHING_MAX_RADIUS}
                step={MATCHING_RADIUS_STEP}
                value={currentMaxDistance}
                onChange={handleRadiusSliderChange}
                style={sliderTrackStyle}
              />
            </div>
            
            {!isDistanceDefault && (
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
    )
  }

  const renderMobileQuickActions = () => {
    return (
      <div className="matching-mobile-quick-actions">
        <Link to="/subscription" className="btn btn-primary btn-sm" title="Boost de visibilité">
          🚀 Boost visibilité
        </Link>
      </div>
    )
  }

  return (
    <div className="matching-page">
      <div className="container">
        <div className="page-header">
          <h1>Découvrir</h1>
          <p className="page-subtitle">
            Faites défiler les profils pour trouver des compagnons compatibles pour votre animal.
            Swipe à droite pour liker, swipe à gauche pour passer.
          </p>
        </div>

        <LegalDisclaimer type="matching" />
        <div className="matching-status-summary">
          <div className="status-item">
            <span className="status-label">Ville actuelle</span>
            <strong>{locationCityLabel}</strong>
          </div>
          <div className="status-item">
            <span className="status-label">Proximité</span>
            <strong>{currentMaxDistance} km</strong>
            <span className="status-hint">
              Préférence de tri : les profils proches remontent en premier, sans bloquer votre sélection.
            </span>
          </div>
          <div className="status-item">
            <span className="status-label">Statut</span>
            <span
              className={`status-badge ${isPremium ? 'status-badge--premium' : 'status-badge--free'}`}
            >
              {isPremium ? 'Premium' : 'Free'}
            </span>
            <span className="status-hint">
              {isPremium
                ? 'Confort + options avancées (Rewind, filtres, stats)'
                : 'Fonctionnalités essentielles pour découvrir et matcher'}
            </span>
          </div>
        </div>

        {renderMobileQuickActions()}
        
        {/* Banner de limite atteinte */}
        {!isPremium && limits && (
          <SubscriptionBanner 
            action="swipe"
            limitType="swipes"
            showAlways={false}
          />
        )}

        {showOtherCitiesNotification && matchingMetadata?.fallback_to_radius && (
          <div className="matching-info-banner">
            <span className="info-icon">ℹ️</span>
            <p>
              Voici d'autres profils susceptibles de vous plaire :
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

        {renderFiltersCard()}

        {isLoadingMore && (
          <div className="loading-more-indicator">
            <span className="spinner-small"></span>
            <span>Chargement de plus de profils...</span>
          </div>
        )}
        
        {matchingContent}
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

      {/* Modale de suggestion retirée : l’app garde le feed fluide, sans action bloquante */}
      
      {/* Modal d'upgrade */}
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}
