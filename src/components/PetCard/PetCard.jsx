import { memo } from 'react'
import { Link } from 'react-router-dom'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import './PetCard.scss'

// AUDIT 2025 : Composant mémorisé pour éviter re-renders inutiles
const PetCard = memo(function PetCard({ 
  pet, 
  onSetActive,
  isSettingActive 
}) {
  return (
    <div className="pet-card">
      <Link to={`/pets/${pet.id}`} className="pet-card-link">
        <div className="pet-image">
          {getImageUrl(pet.profile_picture_url) ? (
            <LazyImage 
              src={getImageUrl(pet.profile_picture_url)} 
              alt={pet.name} 
              placeholder="🐾" 
            />
          ) : (
            <div className="pet-placeholder">🐾</div>
          )}
          {pet.is_matching_active && (
            <div className="active-badge" title="Animal actif pour le matching">
              ⭐ Actif
            </div>
          )}
        </div>
        <div className="pet-info">
          <h3>{pet.name}</h3>
          <p className="pet-type">{pet.type} - {pet.breed || 'Race non spécifiée'}</p>
          <p className="pet-age">{pet.age || 'Âge non spécifié'}</p>
        </div>
      </Link>
      <div className="pet-actions">
        <button
          className={`btn btn-sm ${pet.is_matching_active ? 'btn-primary' : 'btn-outline'}`}
          onClick={() => onSetActive(pet.id, !pet.is_matching_active)}
          disabled={isSettingActive}
        >
          {pet.is_matching_active ? 'Désactiver' : 'Activer'} le matching
        </button>
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // AUDIT 2025 : Comparaison personnalisée pour éviter re-renders inutiles
  const prev = prevProps.pet
  const next = nextProps.pet
  return (
    prev.id === next.id &&
    prev.name === next.name &&
    prev.type === next.type &&
    prev.breed === next.breed &&
    prev.age === next.age &&
    prev.profile_picture_url === next.profile_picture_url &&
    prev.is_matching_active === next.is_matching_active &&
    prevProps.isSettingActive === nextProps.isSettingActive
  )
})

PetCard.displayName = 'PetCard'

export default PetCard

