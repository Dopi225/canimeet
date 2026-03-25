import { memo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import format from 'date-fns/format'
import fr from 'date-fns/locale/fr'
import LightLoader from '@/components/LightLoader/LightLoader'
import LazyImage from '@/components/LazyImage/LazyImage'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import { useActivePetStore } from '@/store/activePetStore'
import { getImageUrl } from '@/lib/imageUtils'
import ShareActivityMenu from './ShareActivityMenu'
import './ActivityCard.scss'

const ActivityCard = memo(function ActivityCard({
  activity,
  onLeave,
  isLeaving,
  user,
  myPets,
  getActivityTypeLabel,
  showExactDistance = false,
  leavingActivityId = null,
}) {
  const navigate = useNavigate()
  const { getActivePetSafe } = useActivePetStore()
  const activePet = getActivePetSafe()
  const isOwner = activity.user_id === user?.id

  const isParticipating = !isOwner && activity.participants?.some(
    (p) => p.user_id === user?.id && p.status === 'accepted'
  )
  const participantPet = activity.participants?.find(
    (p) => p.user_id === user?.id && p.status === 'accepted'
  )
  const isFull = activity.participants_count >= activity.max_participants
  const participantPetName = participantPet?.pet_name || participantPet?.name || 'Ton chien'
  const participantPetImage = participantPet?.pet_picture || participantPet?.profile_picture_url || null
  const participantPetImageUrl = participantPetImage ? getImageUrl(participantPetImage) : null
  const isLeaveLoading = Boolean(isLeaving && leavingActivityId != null && Number(leavingActivityId) === Number(activity.id))

  const cardStateClass = [
    isLeaveLoading ? 'activity-card--pending' : '',
    isParticipating ? 'activity-card--participating' : '',
  ]
    .filter(Boolean)
    .join(' ') 

  const typeClass =
    activity.activity_type === 'walk'
      ? 'activity-card__type--walk'
      : activity.activity_type === 'meetup'
        ? 'activity-card__type--meetup'
        : activity.activity_type === 'breeding'
          ? 'activity-card__type--breeding'
          : 'activity-card__type--other'

  const dateObj = activity.activity_date ? new Date(activity.activity_date) : null
  const dateLine =
    dateObj && !Number.isNaN(dateObj.getTime())
      ? format(dateObj, "EEE d MMM · HH:mm", { locale: fr })
      : null

  const ownerPets =
    activity.participants?.filter((p) => p.user_id === activity.user_id && p.status === 'accepted') || []
  const organizerPetLine =
    ownerPets.length > 0
      ? ownerPets.map((p) => p.pet_name || 'Chien').join(', ')
      : activity.pet_name || null

  const spotsLeft = Math.max(0, (activity.max_participants || 0) - (activity.participants_count || 0))

  return (
    <article className={`activity-card activity-card--premium ${cardStateClass}`}>
      <header className="activity-card__top">
        <span className={`activity-card__type-pill ${typeClass}`}>{getActivityTypeLabel(activity.activity_type)}</span>
        {dateLine && <time className="activity-card__when" dateTime={activity.activity_date}>{dateLine}</time>}
      </header>

      <h3 className="activity-card__title">{activity.title}</h3>

      {activity.description && (
        <p className="activity-card__excerpt">{activity.description}</p>
      )}

      <div className="activity-card__meta-grid">
        {activity.location_name && (
          <div className="activity-card__meta">
            <span className="activity-card__meta-label">Lieu</span>
            <span className="activity-card__meta-value">{activity.location_name}</span>
          </div>
        )}
        {showExactDistance && activity.distance_km !== null && activity.distance_km !== undefined && (
          <div className="activity-card__meta">
            <span className="activity-card__meta-label">Distance</span>
            <span className="activity-card__meta-value">~ {Math.round(activity.distance_km)} km</span>
          </div>
        )}
        <div className="activity-card__meta">
          <span className="activity-card__meta-label">Places</span>
          <span className="activity-card__meta-value">
            {activity.participants_count} / {activity.max_participants}
            {spotsLeft > 0 && !isFull && (
              <span className="activity-card__spots-left"> · {spotsLeft} libre{spotsLeft > 1 ? 's' : ''}</span>
            )}
          </span>
        </div>
        {organizerPetLine && (
          <div className="activity-card__meta activity-card__meta--wide">
            <span className="activity-card__meta-label">Organisateur</span>
            <span className="activity-card__meta-value">{organizerPetLine}</span>
          </div>
        )}
      </div>

      {isParticipating && (
        <div className="activity-participation-inline" aria-live="polite">
          <span className="participation-chip">Tu participes avec</span>
          <div className="participation-pet">
            <div className="pet-avatar">
              {participantPetImageUrl ? (
                <LazyImage
                  src={participantPetImageUrl}
                  alt={participantPetName}
                  aspectRatio="1/1"
                  placeholder="🐾"
                />
              ) : (
                <span className="pet-avatar-fallback">🐾</span>
              )}
            </div>
            <div className="pet-meta">
              <span className="pet-name">{participantPetName}</span>
              <span className="pet-role">Chien inscrit sur cette sortie</span>
            </div>
          </div>
        </div>
      )}

      <div className="activity-card__actions">
        <div className="activity-card__actions-row">
          {!isOwner && (
            <>
              {isParticipating ? (
                <button
                  className="btn btn-danger activity-card__btn-primary"
                  onClick={() => onLeave(activity.id, participantPet?.pet_id)}
                  disabled={isLeaving}
                  aria-busy={isLeaveLoading}
                  type="button"
                >
                  {isLeaveLoading ? (
                    <span className="btn-loader">
                      <LightLoader size="small" variant="inline" />
                      <span>Retrait…</span>
                    </span>
                  ) : (
                    'Quitter'
                  )}
                </button>
              ) : (
                <button
                  className="btn btn-primary activity-card__btn-primary"
                  type="button"
                  onClick={() =>
                    navigate(`/activities/${activity.id}`, {
                      state: { action: 'join' },
                    })
                  }
                  disabled={isFull || !myPets.length}
                  aria-busy={false}
                  title={
                    isFull ? 'Sortie complète' : !myPets.length ? 'Ajoute un animal' : 'Choisir un chien et participer'
                  }
                >
                  {isFull ? 'Complet' : 'Rejoindre'}
                </button>
              )}
            </>
          )}
          <Link
            to={`/activities/${activity.id}`}
            className="btn btn-outline activity-card__btn-secondary"
            title="Voir la fiche complète"
          >
            Détails
          </Link>
          <ShareActivityMenu activity={activity} />
        </div>

        {activePet && (
          <div className="activity-action-context" aria-live="polite">
            <span className="context-label">Chien actif (autres actions)</span>
            <ActivePetBadge variant="compact" showLabel={false} showGender showAge showActiveBadge />
          </div>
        )}

        {isOwner && (
          <span className="activity-owner-badge" title="Tu es l’organisateur">
            Organisateur
          </span>
        )}
      </div>
    </article>
  )
}, (prevProps, nextProps) => {
  const prev = prevProps.activity
  const next = nextProps.activity
  return (
    prev.id === next.id &&
    prev.title === next.title &&
    prev.description === next.description &&
    prev.activity_date === next.activity_date &&
    prev.location_name === next.location_name &&
    prev.distance_km === next.distance_km &&
    prev.participants_count === next.participants_count &&
    prev.max_participants === next.max_participants &&
    prev.activity_type === next.activity_type &&
    JSON.stringify(prev.participants) === JSON.stringify(next.participants) &&
    prevProps.isLeaving === nextProps.isLeaving &&
    prevProps.leavingActivityId === nextProps.leavingActivityId
  )
})

ActivityCard.displayName = 'ActivityCard'

export default ActivityCard
