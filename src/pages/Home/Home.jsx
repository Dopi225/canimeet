import { useEffect, useMemo, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import './Home.scss'

export default function Home() {
  const { user } = useAuthStore()
  const navigate = useNavigate()

  const { data: petsData, error } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) {
        throw new Error('User ID not available')
      }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
  })

  // Mémoïsation : éviter les recalculs
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])

  // Onboarding automatique lors de la première utilisation : 
  // si aucun animal et que le tutoriel n'a jamais été vu, on redirige vers /onboarding
  useEffect(() => {
    if (!user || !petsData) return
    if (pets.length > 0) return
    try {
      const hasSeen = localStorage.getItem('hasSeenOnboarding') === 'true'
      if (!hasSeen) {
        navigate('/onboarding', { replace: true })
      }
    } catch {
      // Ignorer les erreurs de stockage
    }
  }, [user, petsData, pets.length, navigate])

  return (
    <div className="home-page">
      <div className="container">
        <div className="hero">
          <h1>Bienvenue sur CaniMeet 🐾</h1>
          <p className="hero-subtitle">
            L'application ludique et fun pour rencontrer d'autres propriétaires d'animaux
          </p>
        </div>

        <div className="quick-actions">
          <Link to="/matching" className="action-card">
            <div className="action-icon">💕</div>
            <h3>Matching</h3>
            <p>Trouvez des partenaires pour votre animal</p>
          </Link>

          <Link to="/activities" className="action-card">
            <div className="action-icon">📍</div>
            <h3>Activités & promenades</h3>
            <p>Organisez des sorties et événements près de chez vous</p>
          </Link>

          <Link to="/pets" className="action-card">
            <div className="action-icon">🐶</div>
            <h3>Mes Animaux</h3>
            <p>Gérez les profils et préférences de vos animaux</p>
          </Link>

          <Link to="/matches" className="action-card">
            <div className="action-icon">❤️</div>
            <h3>Mes Matches</h3>
            <p>Voir vos correspondances</p>
          </Link>

          <Link to="/chat" className="action-card">
            <div className="action-icon">💬</div>
            <h3>Messages</h3>
            <p>Discutez avec les propriétaires</p>
          </Link>

          <Link to="/location" className="action-card">
            <div className="action-icon">🧭</div>
            <h3>Ma localisation</h3>
            <p>Activez la localisation pour améliorer le matching</p>
          </Link>

          <Link to="/settings" className="action-card">
            <div className="action-icon">⚙️</div>
            <h3>Paramètres</h3>
            <p>Ajustez vos préférences de distance et d’âge</p>
          </Link>
        </div>

        {pets.length > 0 && (
          <div className="my-pets-section">
            <h2>Mes Animaux</h2>
            <div className="pets-grid">
              {pets.map((pet) => (
                <Link key={pet.id} to={`/pets/${pet.id}`} className="pet-card">
                  <LazyImage
                    src={getImageUrl(pet.profile_picture_url)}
                    alt={pet.name}
                    className="pet-image"
                    placeholder="🐾"
                  />
                  <h3>{pet.name}</h3>
                  <p>{pet.type} - {pet.breed}</p>
                </Link>
              ))}
            </div>
            <Link to="/pets/new" className="btn btn-primary">
              Ajouter un animal
            </Link>
          </div>
        )}

        {pets.length === 0 && (
          <div className="empty-state">
            <div className="empty-icon">🐾</div>
            <h2>Commencez par créer un profil pour votre animal</h2>
            <p>Ajoutez votre premier animal pour commencer à matcher !</p>
            <Link to="/pets/new" className="btn btn-primary">
              Créer un profil animal
            </Link>
          </div>
        )}
      </div>
    </div>
  )
}

