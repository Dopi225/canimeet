import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { activityApi } from '../../services/api'
import './HubActivityTeaser.scss'

function formatWhen(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    return d.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

/**
 * Aperçu des prochaines activités — lien vers la liste complète.
 * @param {string} [cityFilter] — Si renseigné, filtre côté API (ville utilisateur).
 */
export default function HubActivityTeaser({ cityFilter }) {
  const city = typeof cityFilter === 'string' && cityFilter.trim() !== '' ? cityFilter.trim() : undefined

  const { data, isLoading } = useQuery({
    queryKey: ['activities', 'hub-teaser', city || 'all'],
    queryFn: () =>
      activityApi.getAll({
        upcoming: 'true',
        limit: 8,
        ...(city ? { city } : {}),
      }),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: true,
  })

  const items = data?.data ?? []

  const sectionTitle = city ? `Prochaines sorties à ${city}` : 'Prochaines sorties près de toi'

  return (
    <section className="hub-activity-teaser" aria-label="Activités à venir">
      <div className="hub-activity-teaser__head">
        <h2 className="hub-activity-teaser__title">{sectionTitle}</h2>
        <Link to="/activities" className="hub-activity-teaser__see-all">
          Tout voir
        </Link>
      </div>
      {isLoading && (
        <div className="hub-activity-teaser__skeleton" aria-hidden="true">
          <div className="hub-activity-teaser__sk-line hub-activity-teaser__sk-line--long" />
          <div className="hub-activity-teaser__sk-line" />
          <div className="hub-activity-teaser__sk-line hub-activity-teaser__sk-line--med" />
        </div>
      )}
      {!isLoading && items.length === 0 && (
        <p className="hub-activity-teaser__empty">
          {city
            ? `Aucune activité à ${city} pour l’instant. `
            : 'Aucune activité pour l’instant. '}
          <Link to="/activities/new">Propose une promenade ou un jeu</Link>
          {city && (
            <>
              {' '}
              ou{' '}
              <Link to="/activities">voir toutes les sorties</Link>
            </>
          )}
        </p>
      )}
      {!isLoading && items.length > 0 && (
        <ul className="hub-activity-teaser__list">
          {items.slice(0, 4).map((a) => (
            <li key={a.id}>
              <Link to={`/activities/${a.id}`} className="hub-activity-teaser__card">
                <span className="hub-activity-teaser__card-title">{a.title || 'Activité'}</span>
                <span className="hub-activity-teaser__card-meta">
                  {[a.location_name || a.location_address, formatWhen(a.activity_date)].filter(Boolean).join(' · ')}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
