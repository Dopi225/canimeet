import { useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import './FirstStepsBanner.scss'

const STORAGE_KEYS = {
  DISMISSED: 'firstStepsBannerDismissed',
  ONBOARDING_DONE: 'onboardingCompleted',
}

export default function FirstStepsBanner() {
  const { user } = useAuthStore()
  const [dismissed, setDismissed] = useState(() => {
    try {
      return sessionStorage.getItem(STORAGE_KEYS.DISMISSED) === '1'
    } catch {
      return false
    }
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 60 * 1000,
  })

  const { data: locationData } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
  })

  const rawLocation = locationData?.data ?? locationData
  const hasLocation = !!(
    rawLocation &&
    typeof rawLocation === 'object' &&
    typeof rawLocation.city === 'string' &&
    rawLocation.city.trim() !== ''
  )
  const pets = Array.isArray(petsData?.data) ? petsData.data : []
  const hasPet = pets.length > 0

  const showBanner = useMemo(() => {
    if (dismissed || !user?.id) return false
    try {
      if (sessionStorage.getItem(STORAGE_KEYS.ONBOARDING_DONE) !== 'true') return false
    } catch {
      return false
    }
    return !hasPet || !hasLocation
  }, [dismissed, user?.id, hasPet, hasLocation])

  const handleDismiss = () => {
    try {
      sessionStorage.setItem(STORAGE_KEYS.DISMISSED, '1')
      setDismissed(true)
    } catch { /* ignore */ }
  }

  if (!showBanner) return null

  return (
    <div className="first-steps-banner" role="region" aria-label="Mes premières étapes">
      <div className="first-steps-banner__inner">
        <h3 className="first-steps-banner__title">Mes premières étapes</h3>
        <ul className="first-steps-banner__list">
          <li className="first-steps-banner__item first-steps-banner__item--done">
            <span className="first-steps-banner__check" aria-hidden="true">✓</span>
            Compte créé
          </li>
          <li className={`first-steps-banner__item ${hasPet ? 'first-steps-banner__item--done' : ''}`}>
            {hasPet ? (
              <span className="first-steps-banner__check" aria-hidden="true">✓</span>
            ) : (
              <span className="first-steps-banner__dot" aria-hidden="true">○</span>
            )}
            {hasPet ? 'Profil animal créé' : <Link to="/pets/new">Créer le profil de mon animal</Link>}
          </li>
          <li className={`first-steps-banner__item ${hasLocation ? 'first-steps-banner__item--done' : ''}`}>
            {hasLocation ? (
              <span className="first-steps-banner__check" aria-hidden="true">✓</span>
            ) : (
              <span className="first-steps-banner__dot" aria-hidden="true">○</span>
            )}
            {hasLocation ? 'Localisation configurée' : <Link to="/location">Configurer ma localisation</Link>}
          </li>
        </ul>
        <button
          type="button"
          className="first-steps-banner__dismiss"
          onClick={handleDismiss}
          aria-label="Masquer ce bandeau"
        >
          ✕
        </button>
      </div>
    </div>
  )
}
