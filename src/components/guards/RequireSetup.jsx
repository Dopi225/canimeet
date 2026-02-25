import { Navigate, Outlet, useLocation } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'

export default function RequireSetup() {
  const { user, isAuthenticated } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const location = useLocation()
  
  const { data: petsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  })

  const {
    data: locationData,
    isLoading: isLoadingLocation,
    error: locationError,
  } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
  })

  // CRITIQUE : Calculer directement (sans useMemo) pour forcer le re-render
  // à chaque changement de location.pathname et éviter que l'UI reste figée
  // IMPORTANT :
  // - On ne doit considérer qu'il n'y a PAS de pets / PAS de pet actif
  //   QUE si on a réellement des données de la base (tableau connu).
  // - Si la requête a échoué ou n'a pas encore renvoyé de données,
  //   on part du principe que tout est OK pour éviter des redirections abusives.
  const pets = Array.isArray(petsData?.data) ? petsData.data : null
  const hasPets = pets ? pets.length > 0 : true

  // Un pet actif est considéré comme présent si :
  // - la DB indique un pet avec is_matching_active = true
  // - OU le store a déjà un activePetId (persistance localStorage) correspondant à un pet chargé
  const hasActivePet = pets
    ? pets.some((pet) => pet?.is_matching_active === true) ||
      (!!activePetId && pets.some((pet) => pet?.id === activePetId))
    : true

  // Supporter les deux formats possibles de réponse API :
  // - { success: true, data: { city, latitude, ... } }
  // - { city, latitude, ... } directement (au cas où)
  // Normaliser la localisation :
  // - si l'API renvoie { success, data }, on prend data
  // - sinon on prend directement l'objet
  const rawLocation = locationData
  const userLocation =
    rawLocation && typeof rawLocation === 'object'
      ? (rawLocation.data && typeof rawLocation.data === 'object'
          ? rawLocation.data
          : rawLocation)
      : null
  // IMPORTANT :
  // On considère la localisation comme configurée dès qu'une ville existe.
  // Les coordonnées (latitude/longitude) peuvent être nulles si le géocodage ou le GPS ont échoué,
  // mais côté backend, Middleware::requireMatchingReady gère déjà le cas où les coords manquent.
  // Cas 1 : on a clairement une ville → localisation OK
  let hasLocation = !!(
    userLocation &&
    typeof userLocation.city === 'string' &&
    userLocation.city.trim() !== ''
  )

  // Cas 2 : erreur de chargement de /location :
  // on NE redirige pas agressivement, on laisse Middleware::requireMatchingReady
  // gérer le cas côté backend, pour éviter de téléporter l'utilisateur.
  if (locationError) {
    hasLocation = true
  }
  
  // NOTE : hasLocation est calculé mais non utilisé actuellement
  // (la redirection vers /location a été retirée au profit du modal global)
  // Conservé pour usage futur potentiel
  void hasLocation

  if (!isAuthenticated) {
    return null
  }

  if (isLoadingPets || isLoadingLocation) {
    return (
      <div className="layout">
        <div className="layout-loading">
          <div className="spinner" />
          <p>Chargement...</p>
        </div>
      </div>
    )
  }

  if (!hasPets) {
    return (
      <Navigate
        to="/pets/new"
        replace
        state={{ from: location.pathname, reason: 'no_pet' }}
      />
    )
  }

  if (!hasActivePet) {
    return (
      <Navigate
        to="/pets"
        replace
        state={{ from: location.pathname, reason: 'no_active_pet' }}
      />
    )
  }

  // NOTE :
  // On ne force plus de redirection front vers /location ici.
  // La présence / validité de la localisation est désormais gérée :
  // - par le modal global de confirmation dans `Layout`
  // - et par le backend (Middleware::requireMatchingReady) qui refusera les appels
  //   sensibles si la localisation est réellement manquante ou invalide.

  // Le remount des pages protégées est géré normalement par React Router.
  // On utilise une clé basée sur le pathname pour forcer un remount propre par route.
  return <Outlet key={`require-setup-${location.pathname}`} />
}
