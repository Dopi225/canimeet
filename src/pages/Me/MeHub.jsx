import { Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import AppIcon from '../../components/icons/AppIcon'
import LazyImage from '../../components/LazyImage/LazyImage'
import { useAuthStore } from '../../store/authStore'
import { useActivePetStore } from '../../store/activePetStore'
import { useSubscriptionLimits } from '../../hooks/useSubscriptionLimits'
import { getImageUrl } from '../../lib/imageUtils'
import { petApi } from '../../services/api'
import './MeHub.scss'

const LINKS = [
  { to: '/profile', icon: 'profile', label: 'Mon profil', desc: 'Photo, identité, compte' },
  { to: '/pets', icon: 'pets', label: 'Mes animaux', desc: 'Fiches, préférences, chien actif' },
  { to: '/location', icon: 'location', label: 'Ma zone', desc: 'Ville et rayon pour matching et sorties' },
  { to: '/settings', icon: 'settings', label: 'Paramètres', desc: 'Confidentialité et notifications' },
  { to: '/subscription', icon: 'premium', label: 'Abonnement', desc: 'Premium et facturation' },
  { to: '/onboarding', icon: 'onboarding', label: 'Tutoriel', desc: 'Revoir installation et règles' },
]

/**
 * Point d’entrée « Moi » : identité, chien actif, statut Premium, puis raccourcis.
 */
export default function MeHub() {
  const { user } = useAuthStore()
  const { activePetId, getActivePetSafe } = useActivePetStore()
  const { isPremium } = useSubscriptionLimits()
  const storePet = getActivePetSafe()

  const { data: petRow } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id && !!activePetId && (!storePet || !storePet.name),
    staleTime: 60 * 1000,
    select: (data) => {
      const list = Array.isArray(data?.data) ? data.data : []
      return list.find((p) => p.id === activePetId) || null
    },
  })

  const activePet = storePet?.id === activePetId && storePet?.name ? storePet : petRow
  const firstName = user?.first_name?.trim() || ''
  const greeting = firstName ? `Salut ${firstName}` : 'Ton espace'

  return (
    <div className="me-hub page-content">
      <header className="me-hub__hero">
        <Link to="/profile" className="me-hub__avatar-wrap" aria-label="Ouvrir mon profil">
          {user?.profile_picture_url ? (
            <div className="me-hub__avatar">
              <LazyImage
                src={getImageUrl(user.profile_picture_url)}
                alt=""
              />
            </div>
          ) : (
            <div className="me-hub__avatar me-hub__avatar--placeholder" aria-hidden="true">
              <AppIcon name="profile" className="app-icon" strokeWidth={1.5} />
            </div>
          )}
        </Link>
        <div className="me-hub__hero-text">
          <h1 className="me-hub__title">{greeting}</h1>
          <p className="me-hub__subtitle">Compte, animaux, zone et options</p>
          {isPremium && (
            <span className="me-hub__premium-pill">
              <AppIcon name="premium" className="app-icon" strokeWidth={1.6} />
              Premium
            </span>
          )}
        </div>
      </header>

      {activePetId && (
        <section className="me-hub__active-pet" aria-label="Chien actif pour le matching">
          <div className="me-hub__active-pet-inner">
            {activePet?.profile_picture_url ? (
              <div className="me-hub__pet-thumb">
                <LazyImage
                  src={getImageUrl(activePet.profile_picture_url)}
                  alt=""
                />
              </div>
            ) : (
              <div className="me-hub__pet-thumb me-hub__pet-thumb--placeholder">
                <AppIcon name="pets" className="app-icon" strokeWidth={1.5} />
              </div>
            )}
            <div className="me-hub__active-pet-copy">
              <span className="me-hub__active-pet-label">Actif pour Découvrir</span>
              <span className="me-hub__active-pet-name">{activePet?.name || 'Chien sélectionné'}</span>
            </div>
            <Link to="/pets" className="me-hub__active-pet-link">
              Changer
            </Link>
          </div>
        </section>
      )}

      <nav className="me-hub__grid" aria-label="Menu personnel">
        {LINKS.map((item) => (
          <Link key={item.to} to={item.to} className="me-hub__card">
            <AppIcon name={item.icon} className="app-icon me-hub__icon" />
            <span className="me-hub__card-label">{item.label}</span>
            <span className="me-hub__card-desc">{item.desc}</span>
          </Link>
        ))}
      </nav>
    </div>
  )
}
