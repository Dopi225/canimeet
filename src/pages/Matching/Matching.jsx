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
      ? (userLocation?.city?.trim() || userLocation?.region?.trim() || 'ta zone')
      : 'Définir ma ville'

  useEffect(() => {
    if (!isLoadingLocation && !hasLocation) {
      navigate('/location', { replace: true, state: { from: '/matching' } })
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
          <div className="matching-loading-center">
            <SkeletonCard className="matching-skeleton-card" />
            <p className="matching-loading-hint">Recherche de profils à proximité…</p>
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
            <p className="matching-empty-lead">
              Pour découvrir des chiens compatibles et organiser des balades, ajoute d&apos;abord la fiche de ton animal.
            </p>
            <div className="matching-callout matching-callout--success">
              <p>
                <strong>Un profil complet aide :</strong>
                <br />
                plusieurs photos, une description claire et des préférences à jour.
              </p>
            </div>
            <Link to="/pets/new" className="btn btn-primary">
              Créer mon premier animal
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
            <p className="matching-empty-lead">
              Pour voir des profils, choisis quel chien représente ta recherche (hub Accueil ou Mes animaux).
            </p>
            <div className="matching-callout matching-callout--info">
              <p>
                Le chien actif sert au matching et aux suggestions. Tu peux le changer à tout moment.
              </p>
            </div>
            <Link to="/near-me" className="btn btn-primary">
              Retour à l&apos;accueil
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
            <p className="matching-empty-lead">
              Le matching repose sur ta zone : indique au minimum ta ville et valide la position.
            </p>
            <div className="matching-callout matching-callout--warning">
              <p>
                Elle sert à proposer des profils et des sorties près de chez toi. Elle n&apos;est pas affichée comme une adresse exacte aux autres.
              </p>
            </div>
            <Link to="/location" state={{ from: '/matching' }} className="btn btn-primary">
              Configurer ma localisation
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
              <h2>Chargement…</h2>
              <p className="matching-muted-p">Préparation de ton espace Découvrir.</p>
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
            <p className="matching-empty-lead">{message}</p>
            <div className="matching-callout matching-callout--warning">
              <p>
                <strong>Conseil :</strong> vérifie que ton animal actif est bien configuré et que ta localisation est enregistrée.
              </p>
            </div>
            <div className="matching-error-actions">
              <Link to="/pets" className="btn btn-primary">
                Vérifier mes animaux
              </Link>
              <button
                type="button"
                onClick={() => refetch()}
                className="btn btn-outline"
                aria-label="Réessayer de charger les profils"
              >
                Réessayer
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
      <h2>Bienvenue</h2>
      {hasNoLocation ? (
        <>
          <p className="empty-micro-copy">
            <strong>Première étape :</strong> configure ta localisation pour voir des profils près de chez toi.
            <span className="empty-micro-copy--block-muted">
              C&apos;est rapide et sécurisé : ville ou zone approximative, pas d&apos;adresse affichée aux autres.
            </span>
          </p>
          <div className="empty-state-actions">
            <Link to="/location" state={{ from: '/matching' }} className="btn btn-primary">
              Configurer ma localisation
            </Link>
            <Link to="/onboarding" className="btn btn-ghost empty-state-actions--ghost-spaced">
              Voir le guide de démarrage
            </Link>
          </div>
        </>
      ) : (
        <>
          <p className="empty-micro-copy">
            {potentialData?.data?.data?.length === 0 ? (
              <>
                <strong>Aucun profil dans ta zone pour le moment.</strong>
                <span className="empty-micro-copy--block-muted">
                  {potentialData?.data?.message ||
                    'De nouveaux membres arrivent souvent. Élargis le rayon ou repasse un peu plus tard.'}
                </span>
              </>
            ) : (
              <>
                <strong>Chargement…</strong>
                <span className="empty-micro-copy--block-muted">Recherche de profils près de toi.</span>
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
                  }}
                >
                  Élargir le rayon (200 km)
                </button>
                <button
                  type="button"
                  className="btn btn-outline empty-state-actions--ghost-spaced"
                  onClick={strictResetAndReloadSelection}
                >
                  Relancer la recherche
                </button>
              </>
            )}
            <div className="empty-actions-stack">
              <Link to="/activities/new" className="btn btn-primary">
                Proposer une sortie
              </Link>
              <Link to={activePetId ? `/pets/${activePetId}/edit` : '/pets'} className="btn btn-ghost">
                Compléter le profil de mon chien
              </Link>
              <p className="empty-micro-copy empty-micro-copy--fine">
                De nouveaux profils arrivent régulièrement : pense à repasser sur l&apos;accueil.
              </p>
            </div>
          </div>
          <div className="empty-state-suggestions">
            <p className="empty-suggestions-lead">
              <strong>Pourquoi proposer une sortie ?</strong>
              <br />
              Une activité locale augmente ta visibilité et lance des conversations en dehors du seul swipe.
            </p>
          </div>
        </>
      )}
    </div>
  ) : (
    <div className="empty-state">
      <div className="empty-icon">🐾</div>
      <h2>Tu as parcouru toute la sélection</h2>
      <p className="empty-micro-copy">
        <strong>Bonne nouvelle :</strong> tu as vu les profils disponibles pour l&apos;instant.
        <span className="empty-micro-copy--block-muted">
          De nouveaux chiens s&apos;affichent souvent. Une sortie publique aide aussi à rencontrer d&apos;autres maîtres.
        </span>
      </p>
      {premiumFiltersActive && (
        <div className="empty-premium-box">
          <p className="empty-micro-copy">
            <strong>Filtres Premium actifs</strong>
            <br />
            Ils peuvent réduire le nombre de cartes. Ajuste-les pour élargir les résultats.
          </p>
        </div>
      )}
      <div className="empty-state-actions empty-state-actions--spaced">
        <button type="button" className="btn btn-primary" onClick={strictResetAndReloadSelection}>
          Revoir des profils
        </button>
        {premiumFiltersActive && (
          <Link to="/premium/filters" className="btn btn-outline empty-state-actions--ghost-spaced">
            Ajuster mes filtres Premium
          </Link>
        )}
      </div>
      <div className="empty-state-suggestions">
        <p className="empty-cta-highlight">Rencontre plus de monde en restant actif sur les sorties.</p>
        <div className="empty-actions-stack">
          <Link to="/activities/new" className="btn btn-primary">
            Proposer une sortie
          </Link>
        </div>
        <p className="empty-micro-copy empty-micro-copy--foot">
          Les sorties rendent ton profil plus visible et créent des occasions de balades réelles.
        </p>
      </div>
    </div>
  )

  // Cartes adjacentes montées mais invisibles pour précharger les images (réduit NS_BINDING_ABORTED au swipe)
  const nextPet = Array.isArray(pets) && currentIndex + 1 < pets.length ? pets[currentIndex + 1] : null
  const prevPet = Array.isArray(pets) && currentIndex > 0 ? pets[currentIndex - 1] : null

  const renderMatchingCard = (pet, visible = true) => (
    <MatchingCard
      pet={pet}
      onLike={visible ? handleLike : undefined}
      onPass={visible ? handlePass : undefined}
      onRewind={visible ? handleRewind : undefined}
      showRewind={visible}
      canRewind={rewind.stack.length > 0}
      isPending={visible && isLikePending}
      getImageUrl={getMatchingImageUrl}
      showExactDistance={hasExactLocation}
      userCity={userLocation?.city || null}
      userCountry={userLocation?.country || null}
    />
  )

  const matchingContent = showNoProfilesEmptyState || !currentPet ? matchingEmptyState : (
    <div className="matching-cards-stack">
      {currentPet && (
        <div className="matching-card-visible">
          {renderMatchingCard(currentPet, true)}
        </div>
      )}
      {nextPet && (
        <div
          className="matching-card-preload"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          {renderMatchingCard(nextPet, false)}
        </div>
      )}
      {prevPet && (
        <div
          className="matching-card-preload"
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0,
            pointerEvents: 'none',
            zIndex: -1,
          }}
        >
          {renderMatchingCard(prevPet, false)}
        </div>
      )}
    </div>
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
        <Link to="/activities/new" className="btn btn-outline btn-sm">
          Proposer une sortie
        </Link>
        <Link to="/subscription" className="btn btn-primary btn-sm" title="Boost de visibilité">
          Booster ma visibilité
        </Link>
      </div>
    )
  }



  return (
    <div className="matching-page">
      <div className="container">
        <div className="page-header">
          <h1>Découvrir des chiens</h1>
          <p className="page-subtitle">
            Suggestions autour de {locationCityLabel}. Un profil chien détaillé améliore la qualité des matchs.
          </p>
        </div>

        <ContextualHelp
          title="Découverte rapide"
          content="Glisse à droite pour liker, à gauche pour passer. Les boutons en bas font la même chose."
          icon="🧭"
          variant="info"
        />

        <LegalDisclaimer type="matching" />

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

