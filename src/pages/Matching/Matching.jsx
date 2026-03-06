import { useState, useMemo, useCallback, useEffect, startTransition, useRef } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { matchApi, petApi, locationApi, userApi, subscriptionApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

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
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'

import {
  getPremiumMatchingFilters,
  hasActivePremiumFilters,
  normalizePremiumFilters,
} from '@/lib/premiumMatchingFilters'

import './Matching.scss'

const MATCHING_MAX_RADIUS = 200
const MATCHING_RADIUS_STEP = 5
const MATCHING_SLIDER_TRACK = '#E46A4E'
const MATCHING_SLIDER_BG = '#E5E7EB'
const INITIAL_LIMIT = 50

const getMatchingImageUrl = (imageUrl) => {
  if (!imageUrl || typeof imageUrl !== 'string') return null
  const cleanedUrl = imageUrl.trim()
  if (!cleanedUrl) return null

  if (cleanedUrl.startsWith('/uploads')) return `/api${cleanedUrl}`
  if (cleanedUrl.startsWith('/api')) return cleanedUrl
  if (cleanedUrl.startsWith('http://') || cleanedUrl.startsWith('https://')) return cleanedUrl
  return cleanedUrl
}

const buildMatchingSliderStyle = (value) => {
  const clamped = Math.min(Math.max(value, 0), MATCHING_MAX_RADIUS)
  const filledPercent = (clamped / MATCHING_MAX_RADIUS) * 100
  return {
    background: `linear-gradient(90deg, ${MATCHING_SLIDER_TRACK} 0%, ${MATCHING_SLIDER_TRACK} ${filledPercent}%, ${MATCHING_SLIDER_BG} ${filledPercent}%)`
  }
}

export default function Matching() {
  const { user } = useAuthStore()
  const navigate = useNavigate()
  const location = useLocation()
  const queryClient = useQueryClient()

  const [currentIndex, setCurrentIndex] = useState(0)
  const currentIndexRef = useRef(0)
  const [page, setPage] = useState(1)
  const [allLoadedPets, setAllLoadedPets] = useState([])
  const [isLoadingMore, setIsLoadingMore] = useState(false)
  const [distanceFilter, setDistanceFilter] = useState(null)
  const [lightboxImage, setLightboxImage] = useState(null)
  const [showOtherCitiesNotification, setShowOtherCitiesNotification] = useState(false)
  const strictReloadPendingRef = useRef(false)
  const [strictReloadToken, setStrictReloadToken] = useState(0)

  const { addPassedPet, removePassedPet, filterPassedPets } = usePassedPets()
  const { filterLikedPets } = useLikedPets()
  const { startLoading, stopLoading } = useSmartLoader()
  const { limits, isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const rewind = useRewindStack({ maxSize: 20 })
  const { activePetId, setActivePet, getActivePetSafe } = useActivePetStore()

  // Synchroniser la ref avec l'état
  useEffect(() => {
    currentIndexRef.current = currentIndex
  }, [currentIndex])

  // SessionStorage pour likes/pass
  const SESSION_EXCLUDED_PETS_KEY = useMemo(
    () => `matching_excluded_pets_${activePetId || 'global'}`,
    [activePetId]
  )
  const loadExcludedPets = useCallback(() => {
    try {
      const stored = sessionStorage.getItem(SESSION_EXCLUDED_PETS_KEY)
      if (!stored) return new Set()
      const array = JSON.parse(stored)
      return new Set(Array.isArray(array) ? array.map(id => String(id)) : [])
    } catch {
      return new Set()
    }
  }, [SESSION_EXCLUDED_PETS_KEY])
  const [recentlyLikedPets, setRecentlyLikedPets] = useState(loadExcludedPets)
  useEffect(() => {
    try {
      sessionStorage.setItem(SESSION_EXCLUDED_PETS_KEY, JSON.stringify(Array.from(recentlyLikedPets)))
    } catch {
      // sessionStorage peut être indisponible (mode privé, quota)
    }
  }, [recentlyLikedPets, SESSION_EXCLUDED_PETS_KEY])

  const sanitizedDistanceFilter = Math.min(Math.max(distanceFilter ?? 50, 0), MATCHING_MAX_RADIUS)
  const matchingDistanceKey = sanitizedDistanceFilter
  const sliderMinDistance = 0

  // Queries
  const { data: locationData, isLoading: isLoadingLocation } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: true, // true = refetch seulement si stale (après enregistrement location on ne invalide pas → cache frais → ville visible tout de suite)
    retry: 1,
    refetchInterval: false,
    gcTime: 10 * 60 * 1000,
  })
  const userLocation = locationData?.data
  // Règle métier : pour matcher il faut un animal actif ET une localisation (ville + coords enregistrée)
  const hasLocation = !!(
    !isLoadingLocation &&
    userLocation &&
    typeof userLocation.city === 'string' &&
    userLocation.city.trim() !== '' &&
    userLocation.latitude != null &&
    userLocation.longitude != null
  )
  const locationCityLabel =
    hasLocation
      ? (userLocation?.city?.trim() || userLocation?.region?.trim() || 'Votre ville')
      : 'Définir ma ville'

  useEffect(() => {
    if (!isLoadingLocation && !hasLocation) {
      navigate('/location', { replace: true }) // localisation obligatoire pour matcher
    }
  }, [isLoadingLocation, hasLocation, navigate])

  const { data: potentialData, isLoading: isLoadingMatches, error: matchesError, refetch } = useQuery({
    queryKey: ['matching', activePetId, matchingDistanceKey, page],
    queryFn: () => matchApi.getPotentialMatches({ limit: INITIAL_LIMIT, page, max_distance: matchingDistanceKey }),
    enabled: !!activePetId && hasLocation, // animal actif + localisation requis pour matcher
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: 'always',
    retry: 1,
    refetchInterval: false,
    gcTime: 2 * 60 * 1000,
  })

  const { data: myPetsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 2 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    refetchInterval: false,
    gcTime: 5 * 60 * 1000,
  })
  const matchingMetadata = potentialData?.data?.metadata || null
const _handleRadiusSliderChange = useCallback((e) => {
    const rawValue = Number(e.target.value)
    const minValue = sliderMinDistance
    const clampedValue = Math.min(Math.max(rawValue, minValue), MATCHING_MAX_RADIUS)
    setDistanceFilter(clampedValue)
  }, [sliderMinDistance])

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

  const { data: settingsData, isLoading: isLoadingSettings } = useQuery({
    queryKey: ['user-settings'],
    queryFn: () => userApi.getSettings(),
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
    refetchInterval: false,
    gcTime: 10 * 60 * 1000,
  })
  const myPets = useMemo(() => myPetsData?.data || [], [myPetsData?.data])
  const storeActivePet = getActivePetSafe()
  
  // userLocation est déjà défini plus haut (ligne 157) pour la vérification de hasLocation
  // Réutiliser la même variable pour éviter les duplications
  
  // Calculer le chien actif : store pour instantané, cache React Query pour données complètes (reload / réseau lent)
  // Ne pas appeler setActivePet dans le useMemo (interdit : setState pendant le rendu)
  const mainPet = useMemo(() => {
    if (!myPets.length) return null
    
    if (activePetId && storeActivePet && storeActivePet.id === activePetId) {
      const fromQuery = myPets.find((p) => p.id === activePetId)
      const storeHasPreferences = storeActivePet.preferences != null && typeof storeActivePet.preferences === 'object'
      const queryHasPreferences = fromQuery?.preferences != null && typeof fromQuery.preferences === 'object'
      if (fromQuery && queryHasPreferences && !storeHasPreferences) {
        return fromQuery
      }
      return storeActivePet
    }
    
    if (activePetId) {
      const storePet = myPets.find(pet => pet.id === activePetId && pet.is_matching_active === true)
      if (storePet) return storePet
      const petById = myPets.find(pet => pet.id === activePetId)
      if (petById) return petById
      if (storeActivePet && storeActivePet.id === activePetId) {
        return storeActivePet
      }
    }
    
    const activePet = myPets.find(pet => pet.is_matching_active === true)
    if (activePet) return activePet
    return myPets[0]
  }, [myPets, activePetId, storeActivePet])

  const isActiveSelection = !!(activePetId && mainPet?.id === activePetId)

  // Synchroniser le store avec mainPet (après rendu) pour persistance et prochains rendus
  useEffect(() => {
    if (!mainPet?.id || !setActivePet) return
    const store = getActivePetSafe()
    const storeHasPrefs = store?.preferences != null && typeof store.preferences === 'object'
    const mainHasPrefs = mainPet.preferences != null && typeof mainPet.preferences === 'object'
    if (store?.id === mainPet.id && storeHasPrefs && mainHasPrefs) return
    setActivePet(mainPet.id, mainPet)
    // getActivePetSafe est une référence stable du store Zustand
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainPet, setActivePet])
  


  // Init distance filter (comptes récents : rayon par défaut plus large pour éviter matching vide)
  useEffect(() => {
    if (distanceFilter === null) {
      startTransition(() => {
        const userMax = settingsData?.data?.max_distance
        const fallback = 50
        const sevenDaysMs = 7 * 24 * 60 * 60 * 1000
        const isNewAccount = user?.created_at && (Date.now() - new Date(user.created_at).getTime() < sevenDaysMs)
        const defaultDistance = isNewAccount ? 100 : fallback
        setDistanceFilter(Math.min(Math.max(userMax ?? defaultDistance, sliderMinDistance), MATCHING_MAX_RADIUS))
      })
    }
  }, [settingsData?.data?.max_distance, distanceFilter, user?.created_at])

  // Reset pagination on filter or activePetId change
  useEffect(() => {
    startTransition(() => {
      setPage(1)
      setAllLoadedPets([])
      setCurrentIndex(0)
    })
  }, [matchingDistanceKey, activePetId])

  const strictResetAndReloadSelection = useCallback(() => {
    strictReloadPendingRef.current = true
    startTransition(() => {
      setIsLoadingMore(false)
      setPage(1)
      setAllLoadedPets([])
      setCurrentIndex(0)
    })
    setStrictReloadToken(Date.now())
  }, [])

  useEffect(() => {
    if (!strictReloadPendingRef.current || !activePetId || page !== 1) return
    strictReloadPendingRef.current = false
    queryClient.invalidateQueries({ queryKey: ['matching', activePetId, matchingDistanceKey], exact: false, refetchType: 'active' })
    refetch?.().catch(() => {})
  }, [strictReloadToken, page, activePetId, matchingDistanceKey, queryClient, refetch])

  // Accumulation pets + filtre likes/pass
  useEffect(() => {
    if (!potentialData?.data) return
    const newPets = potentialData.data.data || potentialData.data || []
    startTransition(() => {
      const filteredByRecent = newPets.filter(pet => !recentlyLikedPets.has(String(pet?.id)))
      const filtered = filterLikedPets(filterPassedPets(filteredByRecent))
      if (page === 1) setAllLoadedPets(filtered)
      else setAllLoadedPets(prev => {
        const existingIds = new Set(prev.map(p => p.id))
        const uniqueNewPets = filtered.filter(p => !existingIds.has(p.id))
        return [...prev, ...uniqueNewPets]
      })
      setIsLoadingMore(false)
    })
  }, [potentialData, page, filterLikedPets, filterPassedPets, recentlyLikedPets])

  const pets = useMemo(() => {
    let allPets = allLoadedPets.length > 0 ? allLoadedPets : (potentialData?.data?.data || [])
    let filtered = allPets.filter(pet => !recentlyLikedPets.has(String(pet?.id)))

    if (isPremium) {
      const stored = normalizePremiumFilters(getPremiumMatchingFilters(activePetId))
      if (hasActivePremiumFilters(stored)) {
        const extractYears = (ageString) => ageString ? Number(String(ageString).match(/(\d+)/)?.[1]) : null
        const sizeCategory = (weight) => {
          if (!Number.isFinite(weight) || weight <= 0) return null
          if (weight < 10) return 'small'
          if (weight < 25) return 'medium'
          return 'large'
        }
        const ageMin = stored.ageMin !== '' ? Number(stored.ageMin) : null
        const ageMax = stored.ageMax !== '' ? Number(stored.ageMax) : null
        const breed = String(stored.breed || '').trim().toLowerCase()
        const size = String(stored.size || '').trim()
        filtered = filtered.filter(p => {
          if (!p) return false
          const y = extractYears(p.age)
          if (y !== null) {
            if (Number.isFinite(ageMin) && y < ageMin) return false
            if (Number.isFinite(ageMax) && y > ageMax) return false
          }
          if (breed && !(String(p.breed || '').toLowerCase().includes(breed))) return false
          if (stored.sterilized && !p.is_sterilized) return false
          if (stored.vaccinated && !p.has_vaccines) return false
          if (stored.dominant && !p.is_dominant) return false
          if (size && sizeCategory(p.weight) !== size) return false
          return true
        })
      }
    }

    filtered = filterPassedPets(filtered)
    filtered = filterLikedPets(filtered)
    return filtered
  }, [allLoadedPets, potentialData, filterPassedPets, filterLikedPets, recentlyLikedPets, isPremium, activePetId])

  const currentPet = useMemo(() => {
    if (!Array.isArray(pets) || pets.length === 0) return null
    if (currentIndex < 0 || currentIndex >= pets.length) return null
    return pets[currentIndex]
  }, [pets, currentIndex])

  // Session : charger la page suivante tant qu'on a moins de 3 profils et qu'il peut y en avoir plus
  const MIN_PROFILES_IN_SESSION = 3
  useEffect(() => {
    if (isLoadingMore || isLoadingMatches || !potentialData?.data) return
    const rawList = potentialData.data.data || potentialData.data || []
    if (rawList.length < INITIAL_LIMIT) return
    if (pets.length >= MIN_PROFILES_IN_SESSION) return
    if (page > 1) return
    startTransition(() => setPage(2))
    setIsLoadingMore(true)
  }, [potentialData, pets.length, page, isLoadingMore, isLoadingMatches])

  // Actions like/pass instant
  const { like: handleLikeAction, pass: handlePassAction, isPending: isLikePending } = useInstantLike({
    activePetId,
    distanceFilter: matchingDistanceKey,
    page,
    onMatch: (conversationId) => navigate(`/chat/${conversationId}`),
    onNextProfile: (newIndex, petIdToRemove) => {
      if (!petIdToRemove) return
      const petKeyToRemove = String(petIdToRemove)
      setRecentlyLikedPets(prev => {
        const newSet = new Set([...prev, petKeyToRemove])
        try {
          sessionStorage.setItem(SESSION_EXCLUDED_PETS_KEY, JSON.stringify(Array.from(newSet)))
        } catch {
          // sessionStorage peut être indisponible
        }
        return newSet
      })
      setAllLoadedPets(prev => {
        const filtered = prev.filter(p => String(p?.id) !== petKeyToRemove)
        let nextIndex = currentIndexRef.current
        if (filtered.length > 0 && nextIndex >= filtered.length) nextIndex = Math.max(0, filtered.length - 1)
        else if (filtered.length === 0) nextIndex = 0
        setCurrentIndex(nextIndex)
        return filtered
      })
      // Une seule mise à jour du cache (setQueriesData couvre toutes les clés matching)
      queryClient.setQueriesData({ queryKey: ['matching'], exact: false }, (oldData) => {
        if (!oldData) return oldData
        const petsList = oldData.data?.data || oldData.data || []
        let filteredPets = petsList.filter(pet => String(pet?.id) !== petKeyToRemove)
        filteredPets = filterLikedPets(filterPassedPets(filteredPets))
        return oldData.data?.data ? {
          ...oldData,
          data: { data: filteredPets, metadata: oldData.data.metadata || { total_found: filteredPets.length } }
        } : { ...oldData, data: filteredPets, metadata: oldData.metadata || { total_found: filteredPets.length } }
      })
      const currentPetsLength = pets.length
      const currentIndexValue = currentIndexRef.current
      if (currentIndexValue >= currentPetsLength - 3 && !isLoadingMore && !isLoadingMatches) {
        // const phase1NoMore = PHASE_1 || matchingMetadata?.phase_1
        const hasMore =  potentialData?.data?.data?.length === INITIAL_LIMIT
        if (hasMore) startTransition(() => setPage(prev => prev + 1))
      }
      stopLoading()
    }
  })

  const handleLike = useCallback(() => {
    if (!currentPet || isLikePending) return
    if (!isPremium && limits) {
      const swipeCheck = limits.current?.daily?.swipes || 0
      const swipeLimit = limits.limits?.swipes || 10
      if (swipeLimit !== -1 && swipeCheck >= swipeLimit) {
        setUpgradeModal({
          error: {
            message: `Tu as atteint la limite quotidienne (${swipeLimit} explorations).`,
            upgrade_message: 'Premium supprime cette limite et ajoute des options de confort (filtres, visibilité, "Qui m\'a marqué son intérêt ?").',
          },
          upgradeAction: 'upgrade_to_premium',
        })
        return
      }
    }
    startLoading()
    handleLikeAction(currentPet.id, currentPet.id)
    const likeButton = document.querySelector('.btn-like')
    if (likeButton) {
      likeButton.classList.add('success')
      setTimeout(() => likeButton.classList.remove('success'), 600)
    }
  }, [currentPet, isLikePending, startLoading, handleLikeAction, isPremium, limits, setUpgradeModal])

  const handlePass = useCallback(() => {
    if (!currentPet || isLikePending) return
    startLoading()
    addPassedPet(currentPet.id)
    rewind.push(currentPet.id)
    handlePassAction(currentPet.id, currentPet.id)
    const passButton = document.querySelector('.btn-pass')
    if (passButton) {
      passButton.classList.add('passed')
      setTimeout(() => passButton.classList.remove('passed'), 600)
    }
  }, [currentPet, isLikePending, startLoading, addPassedPet, handlePassAction, rewind])

  const handleRewind = useCallback(async () => {
    if (!isPremium) {
      setUpgradeModal({
        error: { message: 'Rewind est une option Premium', upgrade_message: 'Premium permet de revoir un profil passé récemment.' },
        upgradeAction: 'upgrade_to_premium',
      })
      return
    }
    const last = rewind.peek()
    if (!last) return
    try {
      await subscriptionApi.useRewind()
    } catch (err) {
      if (err.response?.status === 429) return
      throw err
    }
    rewind.pop()
    removePassedPet(last)
    const idx = allLoadedPets.findIndex(p => p?.id === last)
    if (idx >= 0) startTransition(() => setCurrentIndex(idx))
    else refetch?.().catch(() => {})
  }, [isPremium, rewind, removePassedPet, allLoadedPets, refetch, setUpgradeModal])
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

 const _handleResetFilters = useCallback(() => {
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
              Recherche de profils...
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
            <h2>Crée le profil de ton animal</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour commencer à découvrir des compagnons de balade, tu dois d'abord créer le profil de ton animal.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#f0fdf4', 
              borderRadius: '8px',
              border: '1px solid #86efac'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#16a34a' }}>
                <strong>💡 Un profil complet aide :</strong>
                <br />
                • Ajoute plusieurs photos
                <br />
                • Remplis la description
                <br />
                • Configure les préférences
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
            <h2>Sélectionne un animal actif</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour découvrir des profils, tu dois d'abord sélectionner un animal actif depuis la page d'accueil.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#f0f9ff', 
              borderRadius: '8px',
              border: '1px solid #bae6fd'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#0369a1' }}>
                💡 L'animal actif est utilisé pour découvrir. Tu peux le changer à tout moment depuis la page d'accueil.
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
            <h2>Configure ta localisation</h2>
            <p style={{ marginBottom: '1rem' }}>
              Pour accéder au matching, la localisation est obligatoire. Renseigne au minimum ta ville.
            </p>
            <div style={{ 
              marginBottom: '1.5rem', 
              padding: '1rem', 
              backgroundColor: '#fef3c7', 
              borderRadius: '8px',
              border: '1px solid #fde047'
            }}>
              <p style={{ margin: 0, fontSize: '0.875rem', color: '#d97706' }}>
                💡 Ta localisation sert à trouver des profils près de toi. Elle n'est jamais partagée.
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

  // Ne pas afficher "définir préférences" pendant le chargement : en réseau lent le cache peut ne pas être encore fusionné
  const mainPetHasPreferences = mainPet.preferences != null && typeof mainPet.preferences === 'object'
  if (!mainPetHasPreferences) {
    if (isLoadingPets) {
      return (
        <div className="matching-page">
          <div className="container">
            <div className="empty-state">
              <div className="empty-icon">🐾</div>
              <h2>Chargement...</h2>
              <p style={{ marginBottom: '1rem', color: '#6B7280' }}>
                Préparation de ton espace matching.
              </p>
              <SkeletonCard />
            </div>
          </div>
        </div>
      )
    }
    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">✨</div>
            <h2>Définis les préférences de ton animal</h2>
            <p>
              Pour proposer des profils pertinents, INWOOF a besoin des préférences de{' '}
              {mainPet.name || 'ton animal'}.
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
      'Impossible de charger les profils pour le moment.'

    return (
      <div className="matching-page">
        <div className="container">
          <div className="empty-state">
            <div className="empty-icon">⚠️</div>
            <h2>Problème de chargement</h2>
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
  const _sliderTrackStyle = buildMatchingSliderStyle(currentMaxDistance)

  const filteredPetsEmpty = pets.length === 0
  const showNoProfilesEmptyState = !isLoadingMatches && filteredPetsEmpty
  
  // Vérifier si c'est un nouvel utilisateur (pas encore de likes/passes)
  const isNewUser = recentlyLikedPets.size === 0 && allLoadedPets.length === 0 && !potentialData?.data?.data?.length
  
  // Vérifier si l'utilisateur n'a pas de localisation configurée
  const hasNoLocation = !userLocation || !userLocation.city || userLocation.city.trim() === ''
  
  const premiumFiltersActive = (() => {
    if (!isPremium) return false
    const stored = normalizePremiumFilters(getPremiumMatchingFilters(activePetId))
    return hasActivePremiumFilters(stored)
  })()

  // UX AMÉLIORÉ : États vides plus clairs et guidants
  const matchingEmptyState = isNewUser ? (
    <div className="empty-state">
      <div className="empty-icon">👋</div>
            <h2>Bienvenue !</h2>
      {hasNoLocation ? (
        <>
          <p className="empty-micro-copy">
            <strong>Première étape :</strong> Configurez votre localisation (obligatoire) pour découvrir des profils près de chez vous.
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
                <strong>Aucun profil dans votre zone pour le moment.</strong>
                <br />
                <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
                  {potentialData?.data?.message || 'De nouveaux utilisateurs nous rejoignent chaque jour. Élargissez le rayon ou revenez plus tard.'}
                </span>
              </>
            ) : (
              <>
                <strong>Chargement...</strong>
                <br />
                <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
                  Recherche de profils près de toi.
                </span>
              </>
            )}
          </p>
          <div className="empty-state-actions">
            {potentialData?.data?.data?.length === 0 && (
              <>
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    setDistanceFilter(MATCHING_MAX_RADIUS)
                    userApi.updateSettings({ max_distance: MATCHING_MAX_RADIUS }).then(() => {
                      queryClient.invalidateQueries({ queryKey: ['user-settings'], exact: false })
                    }).catch(() => {})
                    // Le changement de distanceFilter met à jour la queryKey → refetch automatique
                  }}
                >
                  Élargir le rayon (200 km)
                </button>
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={strictResetAndReloadSelection}
                  style={{ marginTop: '0.5rem' }}
                >
                  Relancer la recherche
                </button>
              </>
            )}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', width: '100%', marginTop: '1rem' }}>
              <Link to="/activities/new" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
                🎯 Créer une activité
              </Link>
              <Link to={activePetId ? `/pets/${activePetId}/edit` : '/pets'} className="btn btn-ghost" style={{ width: '100%', justifyContent: 'center' }}>
                Complétez votre profil
              </Link>
              <p className="empty-micro-copy" style={{ marginTop: '0.5rem', fontSize: '0.875rem', opacity: 0.8 }}>
                Revenez plus tard : de nouveaux profils arrivent régulièrement.
              </p>
              {/* <Link to="/home" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
                🚶 Planifier une balade
              </Link> */}
            </div>
          </div>
          <div className="empty-state-suggestions" style={{ marginTop: '1.5rem', paddingTop: '1.5rem', borderTop: '1px solid rgba(0,0,0,0.1)' }}>
            <p className="empty-micro-copy" style={{ marginBottom: '0.75rem', fontSize: '0.875rem', opacity: 0.9 }}>
              <strong>💡 Pourquoi créer une activité ?</strong>
              <br />
              Les activités augmentent ta visibilité et permettent aux autres propriétaires de te découvrir.
            </p>
          </div>
        </>
      )}
    </div>
  ) : (
    <div className="empty-state">
      <div className="empty-icon">🐾</div>
            <h2>Tu as vu tous les profils pour l'instant</h2>
            <p className="empty-micro-copy">
              <strong>Bonne nouvelle :</strong> Tu as vu tous les profils de cette sélection !
              <br />
              <span style={{ fontSize: '0.9rem', opacity: 0.8, marginTop: '0.5rem', display: 'block' }}>
                De nouveaux profils apparaissent régulièrement. Crée une activité pour rencontrer d'autres propriétaires.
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
            Tes filtres peuvent limiter les résultats. Essaie de les ajuster pour voir plus de profils.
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
        <p className="empty-micro-copy" style={{ marginBottom: '0.75rem', fontWeight: 600, color: 'var(--color-primary, #E46A4E)' }}>
          💡 Rencontre plus de profils en étant actif !
        </p>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
          <Link to="/activities/new" className="btn btn-primary" style={{ width: '100%', justifyContent: 'center' }}>
            🎯 Créer une activité
          </Link>
          {/* <Link to="/home" className="btn btn-secondary" style={{ width: '100%', justifyContent: 'center' }}>
            🚶 Planifier une balade
          </Link> */}
        </div>
        <p className="empty-micro-copy" style={{ marginTop: '0.75rem', fontSize: '0.875rem', opacity: 0.8 }}>
          Les activités augmentent ta visibilité et permettent aux autres propriétaires de te découvrir.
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
      showRewind={true}
      canRewind={rewind.stack.length > 0}
      isPending={isLikePending}
      getImageUrl={getMatchingImageUrl}
      showExactDistance={hasExactLocation}
      userCity={userLocation?.city || null}
      userCountry={userLocation?.country || null}
    />
  )

  const renderFiltersCard = () => {
    if (!mainPet) return null
    const _defaultDistanceSetting = settingsData?.data?.max_distance ?? 50
    // const radiusBadgeLabels = []
    // const premiumRadiusProgression = []

    return (
      <div className="matching-filters-card">
        <div className="matching-filters-header">
          <ActivePetBadge variant="default" className="matching-active-pet" />
          {isActiveSelection && (
            <span className="active-indicator" title="Animal actif pour le matching">⭐ Actif</span>
          )}
        </div>
        <div className="matching-filters-body">
          {/* <p className="matching-filters-hint">
            Priorité de proximité. Plus la valeur est faible, plus les profils proches apparaissent en premier.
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
          </div> */}
          <div className="matching-filters-actions">
            <Link
              to={`/pets/${mainPet.id}/preferences`}
              className="btn btn-outline btn-sm"
            >
              Préférences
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
              title="Gérer tes animaux et définir l'animal actif"
            >
              {isActiveSelection ? 'Changer d\'animal actif' : 'Définir un animal actif'}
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
            Explore les profils du quartier. Glisse à droite si intéressé, à gauche pour passer.
          </p>
        </div>

        <ContextualHelp
          title="Découverte rapide"
          content="Glisse à droite pour liker, à gauche pour passer. Les boutons en bas font la même chose."
          icon="🧭"
          variant="info"
        />

        <LegalDisclaimer type="matching" />
        <div className="matching-status-summary">
          <div className="status-item">
            <span className="status-label">Ville actuelle</span>
            <strong>{locationCityLabel}</strong>
          </div>
          {/* <div className="status-item">
            <span className="status-label">Proximité</span>
            <strong>{currentMaxDistance} km</strong>
            <span className="status-hint">
              Préférence de tri : les profils proches remontent en premier, sans bloquer votre sélection.
            </span>
          </div> */}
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
                : 'Fonctionnalités essentielles pour découvrir'}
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
              Voici d'autres profils qui pourraient t'intéresser :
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
          <div className="loading-more-indicator" role="status" aria-live="polite">
            <span className="spinner-small"></span>
            <span>Chargement...</span>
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
