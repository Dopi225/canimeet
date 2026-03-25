import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { walkStatusApi } from '../../services/api'
import { useAuthStore } from '../../store/authStore'
import './HubWalkingNowStrip.scss'

const MAX_KM = 35

/**
 * Bandeau discret : chiens signalés « en balade » à proximité (API nearby).
 * Masqué si aucun résultat après filtre distance (quand coords user dispo).
 */
export default function HubWalkingNowStrip() {
  const { user } = useAuthStore()

  const { data, isLoading } = useQuery({
    queryKey: ['walk-status', 'hub-strip', user?.id],
    queryFn: () => walkStatusApi.getNearby({ status: 'walking_now', limit: 40 }),
    enabled: !!user?.id,
    staleTime: 30 * 1000,
    refetchInterval: 45 * 1000,
    refetchOnWindowFocus: true,
  })

  const raw = data?.data
  const list = Array.isArray(raw) ? raw : []

  const filtered = list.filter((item) => {
    if (item?.distance_km == null || item.distance_km === '') return true
    const km = Number(item.distance_km)
    if (Number.isNaN(km)) return true
    return km <= MAX_KM
  })

  const top = filtered.slice(0, 6)

  if (isLoading || top.length === 0) {
    return null
  }

  const label =
    top.length === 1
      ? `${top[0].pet_name || 'Un chien'} est en balade`
      : `${top.length} chiens en balade près de toi`

  return (
    <section className="hub-walking-strip" aria-label="Balades en cours à proximité">
      <div className="hub-walking-strip__row">
        <span className="hub-walking-strip__pulse" aria-hidden="true" />
        <div className="hub-walking-strip__text">
          <span className="hub-walking-strip__title">{label}</span>
          <span className="hub-walking-strip__names">
            {top
              .map((s) => s.pet_name)
              .filter(Boolean)
              .join(' · ')}
          </span>
        </div>
        <Link to="/activities" className="hub-walking-strip__link">
          Voir les sorties
        </Link>
      </div>
    </section>
  )
}
