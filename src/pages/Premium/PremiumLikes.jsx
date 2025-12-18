import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { likeApi, petApi } from '@/services/api'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import PremiumFeatureLock from '@/components/PremiumFeatureLock/PremiumFeatureLock'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import './PremiumPages.scss'

export default function PremiumLikes() {
  const { isPremium, upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const { user } = useAuthStore()
  const { activePetId, setActivePet } = useActivePetStore()

  // ✅ Teasing Free (zéro fuite de data) : placeholder de cartes floutées
  const teaserLikes = useMemo(() => {
    return Array.from({ length: 6 }, (_, i) => ({
      id: `teaser-${i}`,
      pet_id: null,
      pet_name: 'Profil Premium',
      pet_picture: null,
      type: 'Chien',
      breed: '—',
      age: '—',
      owner_city: '—',
    }))
  }, [])

  // ✅ MOBILE/PWA: s’assurer qu’un animal actif est défini (sinon la page paraît “vide”)
  const { data: petsData, isFetched: isPetsFetched } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) throw new Error('User ID not available')
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user?.id,
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchOnMount: 'always',
    retry: 1,
    gcTime: 5 * 60 * 1000,
  })

  useEffect(() => {
    if (activePetId) return
    if (!isPetsFetched) return
    const pets = petsData?.data || []
    if (!Array.isArray(pets) || pets.length === 0) return
    const petToActivate = pets.find((p) => p?.is_matching_active === true) || pets[0]
    if (petToActivate?.id) {
      setActivePet(petToActivate.id, petToActivate)
    }
  }, [activePetId, isPetsFetched, petsData?.data, setActivePet])
  
  const { data, isLoading } = useQuery({
    queryKey: ['premium-likes', activePetId],
    queryFn: () => likeApi.getReceivedLikes(),
    // ✅ Ne jamais appeler l’API Premium pour les comptes Free
    enabled: isPremium && !!activePetId,
  })
  
  const likes = isPremium ? (data?.data || []) : teaserLikes
  const likesCount = Array.isArray(likes) ? likes.length : 0

  return (
    <div className="premium-page">
      <div className="container">
        <h1>Qui vous a liké ?</h1>
        <p className="page-subtitle">
          {isPremium 
            ? `${likesCount} ${likesCount > 1 ? 'personnes vous ont liké' : 'personne vous a liké'}`
            : 'Gagnez du temps : voyez qui vous a liké'
          }
        </p>

        {!isPremium && (
          <div className="premium-info-banner">
            <div className="info-icon">💎</div>
            <div className="info-content">
              <h3>Plus de clarté</h3>
              <p>Premium vous permet de voir qui vous a liké, pour répondre plus vite aux bons profils.</p>
              <Link to="/subscription" className="btn btn-primary">
                Découvrir Premium
              </Link>
            </div>
          </div>
        )}

        {isLoading ? (
          <div className="loading-state">Chargement...</div>
        ) : isPremium && likesCount === 0 ? (
          <div className="empty-state">
            <div className="empty-icon">❤️</div>
            <h2>Personne ne vous a liké pour le moment</h2>
            <p>
              Continuez à découvrir des profils : dès qu’un like arrive, il apparaîtra ici.
            </p>
            <div className="empty-state-actions">
              <Link to="/matching" className="btn btn-primary">
                Découvrir des profils
              </Link>
            </div>
          </div>
        ) : (
          <div className="premium-likes-grid">
            {likes.map((like) => (
              <PremiumFeatureLock
                key={like.id}
                feature="likes"
                message="Premium permet de voir qui vous a liké"
                showBlur={!isPremium}
              >
                <div className="like-card">
                  <div className="like-image">
                    {like.pet_picture && getImageUrl(like.pet_picture) ? (
                      <LazyImage 
                        src={getImageUrl(like.pet_picture)} 
                        alt={like.pet_name || 'Profil'} 
                        placeholder="🐾" 
                      />
                    ) : (
                      <div className="like-placeholder">🐾</div>
                    )}
                    <div className="like-badge">❤️</div>
                  </div>
                  <div className="like-info">
                    <h3>{like.pet_name || 'Sans nom'}</h3>
                    <p className="like-type">
                      {like.type && like.type.charAt(0).toUpperCase() + like.type.slice(1)}
                      {like.breed && ` - ${like.breed}`}
                    </p>
                    {like.age && <p className="like-age">{like.age}</p>}
                    {like.owner_city && (
                      <p className="like-location">📍 {like.owner_city}</p>
                    )}
                  </div>
                </div>
              </PremiumFeatureLock>
            ))}
          </div>
        )}
      </div>
      
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}

