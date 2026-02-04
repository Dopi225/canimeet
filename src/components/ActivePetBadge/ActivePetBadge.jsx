import { memo, useMemo } from 'react'
import Tooltip from '@/components/Tooltip/Tooltip'
import { useActivePetStore } from '@/store/activePetStore'
import { useQuery } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import './ActivePetBadge.scss'

/**
 * Composant réutilisable pour afficher le chien actif avec toutes ses informations
 * Affiche : avatar, nom, sexe, âge, badge "actif"
 * Utilisé partout dans l'app pour clarifier quel chien est concerné
 * 
 * Optimisations :
 * - Utilise getActivePetSafe() pour garantir des données non-null
 * - Mémoïsation pour éviter les re-renders inutiles
 * - Fallback élégant si pas de données
 */
const ActivePetBadge = memo(function ActivePetBadge({ 
  variant = 'default', // 'default', 'compact', 'banner', 'header'
  showLabel = true,
  showGender = true,
  showAge = true,
  showActiveBadge = true,
  className = ''
}) {
  const { user } = useAuthStore()
  const { activePetId, getActivePetSafe } = useActivePetStore()
  
  // Récupérer le pet actif de manière sûre (garantit des données non-null)
  const storeActivePet = getActivePetSafe()
  
  // Query pour récupérer les données complètes si pas dans le store
  // Utiliser refetchOnMount: false pour éviter les boucles infinies
  const { data: activePetData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id && !!activePetId && (!storeActivePet || !storeActivePet.name || !storeActivePet.profile_picture_url),
    staleTime: 5 * 60 * 1000, // 5 minutes - éviter les refetch inutiles
    refetchOnWindowFocus: false, // Désactiver pour éviter les boucles
    refetchOnReconnect: false, // Désactiver pour éviter les boucles
    refetchOnMount: false, // Désactiver pour éviter les boucles infinies
    select: (data) => {
      if (!data?.data || !activePetId) return null
      return data.data.find(pet => pet.id === activePetId) || null
    }
  })
  
  // Priorité au store pour mise à jour INSTANTANÉE
  // Utiliser useMemo pour éviter les recalculs inutiles
  const activePet = useMemo(() => {
    if (!activePetId) return null
    
    // Si le store a des données complètes, les utiliser
    if (storeActivePet && storeActivePet.name && storeActivePet.id === activePetId) {
      return storeActivePet
    }
    
    // Sinon, utiliser les données de la query si disponibles
    if (activePetData && activePetData.id === activePetId) {
      return activePetData
    }
    
    // Sinon, utiliser le store même si incomplet (mieux que rien)
    return storeActivePet
  }, [activePetId, storeActivePet, activePetData])

  // 🎨 UX POLISH : Construire le texte informatif complet (hook toujours appelé avant tout return)
  const infoText = useMemo(() => {
    if (!activePet || !activePetId) return ''
    const name = activePet.name || `Chien ${activePetId}`
    const parts = [name]
    if (showGender && activePet.gender) {
      parts.push(activePet.gender === 'male' ? 'Mâle' : 'Femelle')
    }
    if (showAge && activePet.age) {
      parts.push(`${activePet.age} ans`)
    }
    return parts.join(' · ')
  }, [activePet, activePetId, showGender, showAge])

  // Ne pas afficher si pas de pet actif
  if (!activePet || !activePetId) {
    return null
  }

  // Garantir que les propriétés essentielles existent
  const safeName = activePet.name || `Chien ${activePetId}`
  const safeImageUrl = activePet.profile_picture_url ? getImageUrl(activePet.profile_picture_url) : null
  const avatarSize = variant === 'compact' ? 32 : variant === 'header' ? 40 : variant === 'banner' ? 48 : 40

  return (
    <div 
      className={`active-pet-badge active-pet-badge--${variant} ${className}`}
      title={`Chien actif : ${infoText}`}
    >
      <div className="active-pet-avatar" style={{ width: `${avatarSize}px`, height: `${avatarSize}px` }}>
        {safeImageUrl ? (
          <LazyImage 
            src={safeImageUrl} 
            alt={safeName}
            placeholder="🐾"
          />
        ) : (
          <span className="pet-avatar-placeholder">🐾</span>
        )}
        {showActiveBadge && (
          <span className="active-badge" title="Chien actif pour le matching" aria-label="Chien actif">
            ⭐
          </span>
        )}
      </div>
      
      <div className="active-pet-info">
        {showLabel && (
          <span className="active-pet-label" aria-label="Chien actif">
            Chien actif
          </span>
        )}
        <span className="active-pet-name" title={safeName}>
          {safeName}
        </span>
        {showGender && activePet.gender && (
          <span 
            className="active-pet-gender" 
            title={`Sexe : ${activePet.gender === 'male' ? 'Mâle' : 'Femelle'}`}
            aria-label={`Sexe : ${activePet.gender === 'male' ? 'Mâle' : 'Femelle'}`}
          >
            {activePet.gender === 'male' ? '♂' : '♀'}
          </span>
        )}
        {showAge && activePet.age && (
          <span 
            className="active-pet-age" 
            title={`Âge : ${activePet.age} ans`}
            aria-label={`Âge : ${activePet.age} ans`}
          >
            {activePet.age}
          </span>
        )}
      </div>
    </div>
  )
}, (prevProps, nextProps) => {
  // Mémorisation pour éviter les re-renders inutiles
  // Comparer toutes les props pour éviter les re-renders inutiles
  return (
    prevProps.variant === nextProps.variant &&
    prevProps.showLabel === nextProps.showLabel &&
    prevProps.showGender === nextProps.showGender &&
    prevProps.showAge === nextProps.showAge &&
    prevProps.showActiveBadge === nextProps.showActiveBadge &&
    prevProps.className === nextProps.className
  )
})

ActivePetBadge.displayName = 'ActivePetBadge'

export default ActivePetBadge
