import { useEffect, useMemo } from 'react'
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

  // Onboarding automatique lors de la première utilisation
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
      {/* Hero Section */}
      <section className="hero-section">
        <div className="hero-background">
          <div className="hero-gradient"></div>
          <div className="hero-pattern"></div>
        </div>
        <div className="container hero-content">
          <div className="hero-text">
            <h1 className="hero-title">
              <span className="hero-emoji">🐾</span>
              Bienvenue sur <span className="gradient-text">CaniMeet</span>
            </h1>
            <p className="hero-subtitle">
              L'application ludique et fun pour rencontrer d'autres propriétaires d'animaux.
              <br />
              <strong>Saillies, promenades, rencontres sociales et chat</strong> - Tout au même endroit !
            </p>
            <div className="hero-stats">
              <div className="stat-item">
                <span className="stat-number">💕</span>
                <span className="stat-label">Matching intelligent</span>
              </div>
              <div className="stat-item">
                <span className="stat-number">📍</span>
                <span className="stat-label">Activités locales</span>
              </div>
              <div className="stat-item">
                <span className="stat-number">💬</span>
                <span className="stat-label">Chat sécurisé</span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quick Actions */}
      <section className="quick-actions-section">
        <div className="container">
          <h2 className="section-title">Accès rapide</h2>
          <div className="quick-actions">
            <Link to="/matching" className="action-card action-primary">
              <div className="action-icon">💕</div>
              <h3>Matching</h3>
              <p>Trouvez des partenaires compatibles pour votre animal</p>
              <span className="action-arrow">→</span>
            </Link>

            <Link to="/activities" className="action-card action-secondary">
              <div className="action-icon">📍</div>
              <h3>Activités & Promenades</h3>
              <p>Organisez des sorties et événements près de chez vous</p>
              <span className="action-arrow">→</span>
            </Link>

            <Link to="/chat" className="action-card action-accent">
              <div className="action-icon">💬</div>
              <h3>Messages</h3>
              <p>Discutez avec les propriétaires de vos matches</p>
              <span className="action-arrow">→</span>
            </Link>

            <Link to="/pets" className="action-card">
              <div className="action-icon">🐶</div>
              <h3>Mes Animaux</h3>
              <p>Gérez les profils et préférences de vos animaux</p>
              <span className="action-arrow">→</span>
            </Link>

            <Link to="/matches" className="action-card">
              <div className="action-icon">❤️</div>
              <h3>Mes Matches</h3>
              <p>Voir vos correspondances et connexions</p>
              <span className="action-arrow">→</span>
            </Link>

            <Link to="/location" className="action-card">
              <div className="action-icon">🧭</div>
              <h3>Ma Localisation</h3>
              <p>Activez la localisation pour améliorer le matching</p>
              <span className="action-arrow">→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Features Section */}
      <section className="features-section">
        <div className="container">
          <h2 className="section-title">Découvrez nos fonctionnalités</h2>
          <p className="section-subtitle">
            CaniMeet vous offre tous les outils pour créer des rencontres réussies pour votre animal
          </p>
          
          <div className="features-grid">
            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">💕</div>
              </div>
              <h3>Matching Intelligent</h3>
              <p>
                Notre algorithme analyse la compatibilité entre animaux selon leur caractère, 
                leur taille, leur âge et leurs préférences. Trouvez le partenaire idéal en quelques swipes !
              </p>
              <ul className="feature-list">
                <li>✓ Filtres par ville et distance</li>
                <li>✓ Compatibilité en temps réel</li>
                <li>✓ Profils détaillés et vérifiés</li>
              </ul>
            </div>

            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">📍</div>
              </div>
              <h3>Activités Locales</h3>
              <p>
                Créez ou rejoignez des activités près de chez vous : promenades en groupe, 
                rencontres au parc, séances de reproduction, événements sociaux pour animaux.
              </p>
              <ul className="feature-list">
                <li>✓ Carte interactive avec géolocalisation</li>
                <li>✓ Recherche par ville et rayon</li>
                <li>✓ Organisation simplifiée</li>
              </ul>
            </div>

            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">💬</div>
              </div>
              <h3>Chat Sécurisé</h3>
              <p>
                Communiquez en toute sécurité avec les propriétaires de vos matches. 
                Échangez des messages, partagez des photos et organisez vos rencontres.
              </p>
              <ul className="feature-list">
                <li>✓ Messages en temps réel</li>
                <li>✓ Partage de photos</li>
                <li>✓ Signalement et blocage</li>
              </ul>
            </div>

            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">🐶</div>
              </div>
              <h3>Profils Complets</h3>
              <p>
                Créez des profils détaillés pour chacun de vos animaux avec photos, 
                informations de santé, préférences et caractère.
              </p>
              <ul className="feature-list">
                <li>✓ Galerie de photos</li>
                <li>✓ Informations de santé</li>
                <li>✓ Préférences personnalisées</li>
              </ul>
            </div>

            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">🧭</div>
              </div>
              <h3>Géolocalisation</h3>
              <p>
                Trouvez des animaux et activités à proximité grâce à notre système de géolocalisation 
                intelligent avec filtrage par distance.
              </p>
              <ul className="feature-list">
                <li>✓ Recherche par distance</li>
                <li>✓ Carte interactive Leaflet</li>
                <li>✓ Confidentialité respectée</li>
              </ul>
            </div>

            <div className="feature-card">
              <div className="feature-icon-wrapper">
                <div className="feature-icon">🛡️</div>
              </div>
              <h3>Sécurité & Confiance</h3>
              <p>
                Profils vérifiés, système de signalement, blocage d'utilisateurs et modération 
                active pour une expérience sécurisée.
              </p>
              <ul className="feature-list">
                <li>✓ Profils vérifiés</li>
                <li>✓ Signalement rapide</li>
                <li>✓ Modération active</li>
              </ul>
            </div>
          </div>
        </div>
      </section>

      {/* Why Section */}
      <section className="why-section">
        <div className="container">
          <h2 className="section-title">Pourquoi CaniMeet ?</h2>
          <div className="why-grid">
            <div className="why-card">
              <div className="why-icon">🎯</div>
              <h3>100% Gratuit</h3>
              <p>Toutes les fonctionnalités essentielles sont gratuites. Pas de frais cachés.</p>
            </div>
            <div className="why-card">
              <div className="why-icon">⚡</div>
              <h3>Rapide & Simple</h3>
              <p>Inscription en 2 minutes, matching en quelques swipes, rencontres organisées facilement.</p>
            </div>
            <div className="why-card">
              <div className="why-icon">🌍</div>
              <h3>Communauté Locale</h3>
              <p>Rencontrez des propriétaires près de chez vous pour des activités régulières.</p>
            </div>
            <div className="why-card">
              <div className="why-icon">❤️</div>
              <h3>Bienveillance</h3>
              <p>Une communauté respectueuse et bienveillante pour le bien-être de tous les animaux.</p>
            </div>
          </div>
        </div>
      </section>

      {/* My Pets Section */}
      {pets.length > 0 && (
        <section className="my-pets-section">
          <div className="container">
            <div className="section-header">
              <h2 className="section-title">Mes Animaux</h2>
              <Link to="/pets/new" className="btn btn-primary">
                + Ajouter un animal
              </Link>
            </div>
            <div className="pets-grid">
              {pets.map((pet) => (
                <Link key={pet.id} to={`/pets/${pet.id}`} className="pet-card">
                  <div className="pet-image-wrapper">
                    <LazyImage
                      src={getImageUrl(pet.profile_picture_url)}
                      alt={pet.name}
                      className="pet-image"
                      placeholder="🐾"
                    />
                    <div className="pet-overlay">
                      <span className="pet-view">Voir le profil →</span>
                    </div>
                  </div>
                  <div className="pet-info">
                    <h3>{pet.name}</h3>
                    <p>{pet.type} {pet.breed && `- ${pet.breed}`}</p>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* Empty State */}
      {pets.length === 0 && (
        <section className="empty-state-section">
          <div className="container">
            <div className="empty-state">
              <div className="empty-icon">🐾</div>
              <h2>Commencez votre aventure CaniMeet</h2>
              <p>
                Créez le profil de votre premier animal pour commencer à matcher et rencontrer 
                d'autres propriétaires passionnés !
              </p>
              <Link to="/pets/new" className="btn btn-primary btn-lg">
                Créer un profil animal
              </Link>
            </div>
          </div>
        </section>
      )}

      {/* CTA Section */}
      <section className="cta-section">
        <div className="container">
          <div className="cta-content">
            <h2>Prêt à commencer ?</h2>
            <p>Rejoignez la communauté CaniMeet et créez des rencontres inoubliables pour votre animal</p>
            <div className="cta-buttons">
              <Link to="/matching" className="btn btn-primary btn-lg">
                Découvrir des profils
              </Link>
              <Link to="/activities" className="btn btn-outline btn-lg">
                Voir les activités
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
