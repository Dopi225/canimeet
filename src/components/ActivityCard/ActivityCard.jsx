import { memo } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { format } from 'date-fns'
import { fr } from 'date-fns/locale'
import './ActivityCard.scss'

// AUDIT 2025 : Composant mémorisé pour éviter re-renders inutiles
const ActivityCard = memo(function ActivityCard({ 
  activity, 
  onJoin,
  onLeave,
  isJoining,
  isLeaving,
  user,
  myPets,
  getActivityTypeLabel,
  showExactDistance = false,
}) {
  const navigate = useNavigate()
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

  return (
    <div className="activity-card">
      <div className="activity-header">
        <h3>{activity.title}</h3>
        <div className="activity-badges">
          <span className="activity-type">{getActivityTypeLabel(activity.activity_type)}</span>
          {/* 🔥 NOUVEAU : Badge de statut de l'activité */}
          {activity.status === 'cancelled' && (
            <span className="activity-status cancelled" title="Cette activité a été annulée">
              ❌ Annulée
            </span>
          )}
          {activity.status === 'completed' && (
            <span className="activity-status completed" title="Cette activité est terminée">
              ✅ Terminée
            </span>
          )}
        </div>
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

      <div className="activity-actions">
        <Link to={`/activities/${activity.id}`} className="btn btn-outline">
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
              >
                Quitter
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
              >
                {isFull ? 'Complet' : 'Rejoindre'}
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
    prevProps.isLeaving === nextProps.isLeaving
  )
})

ActivityCard.displayName = 'ActivityCard'

export default ActivityCard

