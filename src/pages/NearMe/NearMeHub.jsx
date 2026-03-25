import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { locationApi, petApi } from '../../services/api'
import { useAuthStore } from '../../store/authStore'
import AppIcon from '../../components/icons/AppIcon'
import LocalHubHeader from '../../components/LocalHub/LocalHubHeader'
import ProfileCompletionMeter from '../../components/LocalHub/ProfileCompletionMeter'
import HubActivityTeaser from '../../components/LocalHub/HubActivityTeaser'
import HubWalkingNowStrip from '../../components/LocalHub/HubWalkingNowStrip'
import TrustInline from '../../components/LocalHub/TrustInline'
import './NearMeHub.scss'

/**
 * Hub d’accueil connecté : contexte local, progression, raccourcis, activités.
 */
export default function NearMeHub() {
  const { user } = useAuthStore()

  const { data: locationData } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
  })

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 1,
  })

  const rawLocation = locationData?.data ?? locationData
  const hasLocationConfigured = !!(
    rawLocation &&
    typeof rawLocation === 'object' &&
    typeof rawLocation.city === 'string' &&
    rawLocation.city.trim() !== ''
  )
  const cityLabel = hasLocationConfigured ? rawLocation.city.trim() : ''

  const pets = Array.isArray(petsData?.data) ? petsData.data : []
  const hasPet = pets.length > 0

  return (
    <div className="near-me-hub page-content">
      <LocalHubHeader cityLabel={cityLabel} hasLocation={hasLocationConfigured} />

      <ProfileCompletionMeter hasPet={hasPet} hasLocation={hasLocationConfigured} />

      <section className="near-me-hub__actions" aria-labelledby="near-me-hub-actions-heading">
        <h2 id="near-me-hub-actions-heading" className="near-me-hub__eyebrow">
          Par où commencer
        </h2>
        <div className="near-me-hub__dual-primary" role="group" aria-label="Matching et sorties">
          <Link to="/matching" className="near-me-hub__action near-me-hub__action--primary">
            <span className="near-me-hub__action-title">Découvrir des chiens</span>
            <span className="near-me-hub__action-desc">Profils à proximité, likes et matchs</span>
          </Link>
          <Link to="/activities" className="near-me-hub__action near-me-hub__action--primary-alt">
            <span className="near-me-hub__action-title">Balades et sorties</span>
            <span className="near-me-hub__action-desc">Liste, carte et création — ancré sur ta zone</span>
          </Link>
        </div>
        <div className="near-me-hub__action-row near-me-hub__action-row--pair" role="group" aria-label="Raccourcis">
          <Link to="/matches" className="near-me-hub__tile">
            <AppIcon name="community" className="app-icon near-me-hub__tile-icon" strokeWidth={1.7} />
            <span className="near-me-hub__tile-label">Matchs</span>
          </Link>
          <Link to="/pets" className="near-me-hub__tile">
            <AppIcon name="pets" className="app-icon near-me-hub__tile-icon" strokeWidth={1.7} />
            <span className="near-me-hub__tile-label">Mes animaux</span>
          </Link>
        </div>
        <Link to="/activities/new" className="near-me-hub__cta-secondary">
          Proposer une balade ou une activité
        </Link>
      </section>

      <HubWalkingNowStrip />

      <HubActivityTeaser cityFilter={cityLabel || undefined} />
      <TrustInline />
    </div>
  )
}
