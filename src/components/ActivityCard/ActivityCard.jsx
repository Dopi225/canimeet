import { memo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import format from 'date-fns/format'
import fr from 'date-fns/locale/fr'
import LightLoader from '@/components/LightLoader/LightLoader'
import LazyImage from '@/components/LazyImage/LazyImage'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import { useActivePetStore } from '@/store/activePetStore'
import { getImageUrl } from '@/lib/imageUtils'
import './ActivityCard.scss'

// AUDIT 2025 : Composant mémorisé pour éviter re-renders inutiles
const ActivityCard = memo(function ActivityCard({ 
  activity,
  onLeave,
  isJoining,
  isLeaving,
  user,
  myPets,
  getActivityTypeLabel,
  showExactDistance = false,
  pendingAction = null,
}) {
  const navigate = useNavigate()
  const { getActivePetSafe } = useActivePetStore()
  const activePet = getActivePetSafe()
  // CORRECTION UX : Vérifier si on est le créateur
  const isOwner = activity.user_id === user?.id
  
  // CORRECTION UX : Le créateur ne peut pas participer à sa propre activité
  const isParticipating = !isOwner && activity.participants?.some(
    p => p.user_id === user?.id && p.status === 'accepted'
  )
  const participantPet = activity.participants?.find(
    p => p.user_id === user?.id && p.status === 'accepted'
  )
  const isFull = activity.participants_count >= activity.max_participants
  const participantPetName = participantPet?.pet_name || participantPet?.name || 'Votre chien'
  const participantPetImage = participantPet?.pet_picture || participantPet?.profile_picture_url || null
  const participantPetImageUrl = participantPetImage ? getImageUrl(participantPetImage) : null
  const isJoinLoading = Boolean(
    isJoining &&
    pendingAction?.activityId === activity.id &&
    pendingAction?.type === 'join'
  )
  const isLeaveLoading = Boolean(
    isLeaving &&
    pendingAction?.activityId === activity.id &&
    pendingAction?.type === 'leave'
  )

  const cardStateClass = [
    isJoinLoading || isLeaveLoading ? 'activity-card--pending' : '',
    isParticipating ? 'activity-card--participating' : ''
  ].filter(Boolean).join(' ')

  return (
    <div className={`activity-card ${cardStateClass}`}>
      <div className="activity-header">
        <h3>{activity.title}</h3>
        <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
      </div>

      {activity.description && (
        <p className="activity-description">{activity.description}</p>
      )}

      <div className="activity-info">
        <div className="info-item">
          <strong>Date:</strong>{' '}
          {format(new Date(activity.activity_date), 'PPP à HH:mm', { locale: fr })}
        </div>
        {activity.location_name && (
          <div className="info-item">
            <strong>Lieu:</strong> {activity.location_name}
          </div>
        )}
        {showExactDistance && activity.distance_km !== null && (
          <div className="info-item">
            <strong>Distance:</strong> ~ {Math.round(activity.distance_km)} km
          </div>
        )}
        <div className="info-item">
          <strong>Participants:</strong> {activity.participants_count} / {activity.max_participants}
        </div>
        {(() => {
          // Afficher tous les chiens organisateurs (participants du créateur)
          const ownerPets = activity.participants?.filter(
            p => p.user_id === activity.user_id && p.status === 'accepted'
          ) || []
          
          if (ownerPets.length > 0) {
            const petNames = ownerPets.map(p => p.pet_name || 'Chien').join(', ')
            return (
              <div className="info-item">
                <strong>Animal{ownerPets.length > 1 ? 'x' : ''}:</strong> {petNames}
              </div>
            )
          } else if (activity.pet_name) {
            // Fallback : afficher le chien principal si aucun participant trouvé
            return (
              <div className="info-item">
                <strong>Animal:</strong> {activity.pet_name}
              </div>
            )
          }
          return null
        })()}
      </div>

      {isParticipating && (
        <div className="activity-participation-inline" aria-live="polite">
          <span className="participation-chip">Votre chien participe</span>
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
              <span className="pet-role">Chien utilisé pour cette activité</span>
            </div>
          </div>
        </div>
      )}

      <div className="activity-actions">
        {activePet && (
          <div className="activity-action-context" aria-live="polite">
            <span className="context-label">Chien actif pour cette action</span>
            <ActivePetBadge
              variant="compact"
              showLabel={false}
              showGender={true}
              showAge={true}
              showActiveBadge={true}
            />
            <span className="context-hint">Utilisé pour rejoindre ou quitter</span>
          </div>
        )}
        <Link
          to={`/activities/${activity.id}`}
          className="btn btn-outline"
          title="Voir le détail de l’activité"
          aria-label="Voir le détail de l’activité"
        >
          Voir détails
        </Link>
        {/* CORRECTION UX : Ne pas afficher les boutons de participation si on est le créateur */}
        {!isOwner && (
          <>
            {isParticipating ? (
              <button
                className="btn btn-danger"
                onClick={() => onLeave(activity.id, participantPet?.pet_id)}
                disabled={isLeaving}
                aria-busy={isLeaveLoading}
                title="Quitter cette activité"
              >
                {isLeaveLoading ? (
                  <span className="btn-loader">
                    <LightLoader size="small" variant="inline" />
                    <span>Retrait...</span>
                  </span>
                ) : (
                  'Quitter'
                )}
              </button>
            ) : (
              <button
                className="btn btn-primary"
                onClick={() => {
                  // CORRECTION UX : Rediriger vers la page de détail pour choisir le chien
                  // Passer un état pour indiquer qu'on veut participer
                  navigate(`/activities/${activity.id}`, {
                    state: { action: 'join' }
                  })
                }}
                disabled={isJoining || isFull || !myPets.length}
                title={isFull ? 'Activité complète' : !myPets.length ? 'Ajoutez un animal' : 'Choisir un chien et participer'}
                aria-busy={isJoinLoading}
              >
                {isJoinLoading ? (
                  <span className="btn-loader">
                    <LightLoader size="small" variant="inline" />
                    <span>En cours...</span>
                  </span>
                ) : (
                  isFull ? 'Complet' : 'Rejoindre'
                )}
              </button>
            )}
          </>
        )}
        {isOwner && (
          <span className="activity-owner-badge" title="Vous êtes l'organisateur de cette activité">
            👤 Organisateur
          </span>
        )}
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // AUDIT 2025 : Comparaison personnalisée pour éviter re-renders inutiles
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
    prevProps.isJoining === nextProps.isJoining &&
    prevProps.isLeaving === nextProps.isLeaving &&
    prevProps.pendingAction?.activityId === nextProps.pendingAction?.activityId &&
    prevProps.pendingAction?.type === nextProps.pendingAction?.type
  )
})

ActivityCard.displayName = 'ActivityCard'

export default ActivityCard

