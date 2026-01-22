import { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import './Onboarding.scss' 

const STEPS = [
  {
    id: 'intro',
    title: 'Bienvenue sur CaniMeet 🐾',
    description:
      'En quelques étapes, vous allez rendre votre profil (et celui de votre animal) prêt pour des suggestions pertinentes, les activités et la messagerie.',
    actions: [
      {
        label: 'Compris, continuer',
        to: null,
      },
    ],
  },
  {
    id: 'pwa-install',
    title: '📱 Ajouter CaniMeet sur l’écran d’accueil',
    description:
      'Ajoutez CaniMeet à votre écran d’accueil pour y accéder plus vite et recevoir vos notifications.',
    content: (
      <div className="pwa-install-content">
        <div className="pwa-benefits">
          <h3>Pourquoi le faire ?</h3>
          <ul>
            <li>✅ <strong>Accès rapide</strong> : Lancez l'app directement depuis l'écran d'accueil</li>
            <li>✅ <strong>Fonctionnement hors ligne</strong> : Utilisez certaines fonctionnalités sans internet</li>
            <li>✅ <strong>Notifications push</strong> : Recevez des alertes pour vos matches et messages</li>
            <li>✅ <strong>Expérience native</strong> : Interface optimisée comme une vraie app</li>
          </ul>
        </div>

        <div className="pwa-instructions">
          <h3>Comment installer :</h3>
          
          <div className="pwa-instruction-item">
            <h4>📱 Sur Android (Chrome/Samsung Internet) :</h4>
            <ol>
              <li>Ouvrez le menu (⋮) en haut à droite</li>
              <li>Appuyez sur <strong>"Ajouter à l'écran d'accueil"</strong> ou <strong>"Installer l'application"</strong></li>
              <li>Confirmez l'installation</li>
              <li>L'icône CaniMeet apparaîtra sur votre écran d'accueil !</li>
            </ol>
            <div className="pwa-note">
              💡 <strong>Astuce :</strong> Vous pouvez aussi voir une bannière en bas de l'écran proposant l'installation automatiquement.
            </div>
          </div>

          <div className="pwa-instruction-item">
            <h4>🍎 Sur iPhone/iPad (Safari) :</h4>
            <ol>
              <li>Appuyez sur le bouton <strong>Partager</strong> (□↑) en bas de l'écran</li>
              <li>Faites défiler et appuyez sur <strong>"Sur l'écran d'accueil"</strong></li>
              <li>Personnalisez le nom si vous le souhaitez</li>
              <li>Appuyez sur <strong>"Ajouter"</strong> en haut à droite</li>
              <li>L'icône CaniMeet apparaîtra sur votre écran d'accueil !</li>
            </ol>
            <div className="pwa-note">
              💡 <strong>Astuce :</strong> Une fois installée, l'app s'ouvrira en plein écran sans la barre d'adresse Safari.
            </div>
          </div>

          <div className="pwa-instruction-item">
            <h4>💻 Sur ordinateur (Chrome/Edge) :</h4>
            <ol>
              <li>Cliquez sur l'icône d'installation (⊕) dans la barre d'adresse</li>
              <li>Ou allez dans le menu (⋮) → <strong>"Installer CaniMeet"</strong></li>
              <li>L'app s'ouvrira dans une fenêtre dédiée</li>
            </ol>
          </div>
        </div>

        <div className="pwa-tip">
          <strong>💡 Conseil :</strong> Vous pouvez continuer maintenant et le faire plus tard. Cela reste optionnel.
        </div>
      </div>
    ),
    actions: [
      {
        label: 'J\'ai installé l\'app',
        to: null,
      },
      {
        label: 'Je l\'installerai plus tard',
        to: null,
      },
    ],
  },
  {
    id: 'security',
    title: '🛡️ Règles de Sécurité & Modération',
    description: 'Avant de commencer, veuillez lire attentivement les règles de sécurité.',
    requiresScroll: true,
    content: (
      <div className="security-content">
        <h3>Règles essentielles</h3>
        <ul>
          <li><strong>Respect mutuel</strong> : Traitez tous les utilisateurs et leurs animaux avec respect</li>
          <li><strong>Supervision obligatoire</strong> : Toutes les rencontres entre animaux doivent être supervisées par un adulte responsable</li>
          <li><strong>Santé animale</strong> : Assurez-vous que votre animal est à jour de ses vaccinations avant toute rencontre</li>
          <li><strong>Authenticité</strong> : Utilisez des photos réelles et des informations exactes</li>
          <li><strong>Signalement</strong> : Signalez tout comportement inapproprié via le système de signalement</li>
        </ul>
        
        <h3>Comportements interdits</h3>
        <ul>
          <li>Violence, harcèlement ou maltraitance</li>
          <li>Insultes, menaces ou contenus offensants</li>
          <li>Faux profils ou informations mensongères</li>
          <li>Spam ou publicité non autorisée</li>
          <li>Exploitation animale</li>
        </ul>

        <h3>Sanctions</h3>
        <p>
          Les violations des règles peuvent entraîner des avertissements, suspensions temporaires ou bannissements définitifs. 
          La modération automatique surveille les messages et peut bloquer ou masquer les contenus inappropriés.
        </p>

        <p className="security-note">
          <strong>Important :</strong> En utilisant CaniMeet, vous acceptez de respecter ces règles. 
          Consultez notre <Link to="/legal/moderation">Politique de Modération</Link> pour plus de détails.
        </p>
      </div>
    ),
    actions: [
      {
        label: 'J\'ai lu et j\'accepte les règles',
        to: null,
      },
    ],
  },
  {
    id: 'pet',
    title: '1. Créez le profil de votre animal',
    description:
      'Ajoutez au moins un animal avec son nom, son type, sa race, son âge et quelques informations de base.',
    actions: [
      {
        label: 'Créer mon premier animal',
        to: '/pets/new',
      },
      {
        label: 'J’ai déjà créé un animal',
        to: null,
      },
    ],
  },
  {
    id: 'preferences',
    title: '2. Définissez ses préférences de matching',
    description:
      'Indiquez le type, la taille, l’âge et les activités préférées pour un matching plus intelligent.',
    hint: 'Vous pourrez toujours les modifier depuis la fiche de votre animal.',
    actions: [
      {
        label: 'Ouvrir la page Mes animaux',
        to: '/pets',
      },
    ],
  },
  {
    id: 'location',
    title: '3. Activez votre localisation',
    description:
      'La localisation permet de trouver des animaux et des activités près de chez vous, avec une priorisation par proximité.',
    actions: [
      {
        label: 'Configurer ma localisation',
        to: '/location',
      },
    ],
  },
  {
    id: 'activities',
    title: '4. Découvrez les activités',
    description:
      'Organisez des promenades, rencontres ou séances de reproduction locales, et rejoignez des activités existantes.',
    actions: [
      {
        label: 'Voir les activités',
        to: '/activities',
      },
    ],
  },
  {
    id: 'matching',
    title: '5. Lancez le matching',
    description:
      'Une fois votre animal, ses préférences et votre localisation configurés, vous pouvez swiper des profils compatibles.',
    actions: [
      {
        label: 'Aller au matching',
        to: '/matching',
      },
    ],
  },
  {
    id: 'chat',
    title: '6. Discutez avec vos matches',
    description:
      'Dès que deux propriétaires se likent mutuellement, un match est créé et vous pouvez discuter dans le chat.',
    actions: [
      {
        label: 'Voir mes messages',
        to: '/chat',
      },
    ],
  },
  {
    id: 'features',
    title: '✨ Découvrez toutes les fonctionnalités',
    description:
      'CaniMeet offre de nombreuses fonctionnalités pour vous et votre animal. Voici un aperçu complet :',
    content: (
      <div className="features-content">
        <div className="feature-grid">
          <div className="feature-card">
            <div className="feature-icon">💕</div>
            <h3>Matching intelligent</h3>
            <p>Swipez des profils d'animaux compatibles selon vos préférences (type, taille, âge, localisation)</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">💬</div>
            <h3>Chat en temps réel</h3>
            <p>Discutez avec vos matches, échangez des photos et organisez des rencontres</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📍</div>
            <h3>Activités locales</h3>
            <p>Créez ou rejoignez des promenades, rencontres sociales ou séances de reproduction près de chez vous</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🐶</div>
            <h3>Profils détaillés</h3>
            <p>Créez des profils complets pour vos animaux avec photos, préférences et informations de santé</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🧭</div>
            <h3>Géolocalisation</h3>
            <p>Trouvez des animaux et activités à proximité avec une priorisation intelligente</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🔔</div>
            <h3>Notifications</h3>
            <p>Recevez des alertes pour vos matches, messages, likes et activités</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📅</div>
            <h3>Suivi des chaleurs</h3>
            <p>Pour les femelles : suivez les cycles de chaleurs et planifiez les saillies</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">💖</div>
            <h3>Mes likes</h3>
            <p>Consultez qui vous a liké et gérez vos interactions</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🎯</div>
            <h3>Matches</h3>
            <p>Voyez tous vos matches mutuels et accédez rapidement au chat</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">🛡️</div>
            <h3>Sécurité & Modération</h3>
            <p>Signalement de comportements inappropriés et modération automatique</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">⚙️</div>
            <h3>Paramètres personnalisés</h3>
            <p>Configurez vos préférences de matching, notifications et confidentialité</p>
          </div>

          <div className="feature-card">
            <div className="feature-icon">📱</div>
            <h3>Accès rapide</h3>
            <p>Ajout à l’écran d’accueil, notifications, expérience fluide sur mobile</p>
          </div>
        </div>

        <div className="features-tip">
          <strong>💡 Astuce :</strong> Explorez chaque section du menu pour découvrir toutes les possibilités. Vous pouvez revenir à ce tutoriel à tout moment depuis le menu Profil.
        </div>
      </div>
    ),
    actions: [
      {
        label: 'J\'ai compris',
        to: null,
      },
    ],
  },
  {
    id: 'done',
    title: 'Vous êtes prêt à utiliser CaniMeet 🎉',
    description:
      'Tout est en place. Vous pouvez explorer les profils, créer des activités et discuter après un match.',
    actions: [
      {
        label: 'Retour à l\'accueil',
        to: '/',
      },
    ],
  },
]

export default function Onboarding() {
  const [stepIndex, setStepIndex] = useState(0)
  const [hasScrolled, setHasScrolled] = useState(false)
  const scrollContainerRef = useRef(null)
  const navigate = useNavigate()
  const { user } = useAuthStore()

  // Vérifier l'état du profil pour afficher des messages de validation
  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user?.id,
  })

  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user,
  })

  const pets = petsData?.data || []
  const hasPets = pets.length > 0
  const hasLocation = locationData?.data && (
    (locationData.data.latitude && locationData.data.longitude) ||
    locationData.data.city
  )

  const currentStep = STEPS[stepIndex]
  const requiresScroll = currentStep.requiresScroll || false

  useEffect(() => {
    if (requiresScroll && scrollContainerRef.current) {
      const container = scrollContainerRef.current
      const checkScroll = () => {
        const scrolled = container.scrollTop + container.clientHeight >= container.scrollHeight - 10
        setHasScrolled(scrolled)
      }
      container.addEventListener('scroll', checkScroll)
      checkScroll() // Vérifier immédiatement
      return () => container.removeEventListener('scroll', checkScroll)
    } else {
      // Utiliser setTimeout pour éviter setState synchrone dans l'effet
      setTimeout(() => {
        setHasScrolled(true) // Pas besoin de scroll
      }, 0)
    }
  }, [stepIndex, requiresScroll])

  const goNext = () => {
    if (requiresScroll && !hasScrolled) {
      return // Empêcher de continuer si le scroll n'est pas terminé
    }
    if (stepIndex < STEPS.length - 1) {
      setStepIndex(stepIndex + 1)
      setHasScrolled(false) // Réinitialiser pour la prochaine étape
      return
    }
    
    // Validation finale : vérifier que le profil est suffisamment complet
    const missingItems = []
    if (!hasPets) {
      missingItems.push('au moins un animal')
    }
    if (!hasLocation) {
      missingItems.push('une localisation')
    }
    
    if (missingItems.length > 0) {
      toast(
        `Pour des suggestions plus pertinentes, pensez à ajouter : ${missingItems.join(' et ')}.`,
        { icon: 'ℹ️', duration: 6000 }
      )
    } else {
      toast.success('Parfait — votre profil est prêt.', {
        duration: 4000
      })
    }
    
    // 🔥 FIX AUDIT : Unifier en une seule clé pour éviter incohérences
    try {
      localStorage.setItem('onboardingCompleted', 'true')
      // Nettoyer les anciennes clés pour migration
      localStorage.removeItem('hasSeenOnboarding')
      localStorage.removeItem('hasAcceptedSecurityRules')
    } catch {
      // Ignorer les erreurs de stockage
    }
    navigate('/')
  }

  const handleActionClick = (action) => {
    if (action.to) {
      navigate(action.to)
    } else {
      goNext()
    }
  }

  const progress = Math.round(((stepIndex + 1) / STEPS.length) * 100)

  return (
    <div className="onboarding-page">
      <div className="container">
        <div className="onboarding-header">
          <h1>Guide de prise en main</h1>
          <p className="subtitle">
            Suivez ces quelques étapes pour profiter pleinement de CaniMeet.
          </p>
        </div>

        <div className="onboarding-card">
          <div className="onboarding-progress">
            <div className="progress-bar">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="progress-label">
              Étape {stepIndex + 1} / {STEPS.length}
            </span>
          </div>

          <div className="onboarding-content">
            <h2>{currentStep.title}</h2>
            <p className="description">{currentStep.description}</p>
            {currentStep.hint && <p className="hint">{currentStep.hint}</p>}

            {currentStep.content && (
              <div 
                ref={scrollContainerRef}
                className={`onboarding-scrollable-content ${requiresScroll ? 'requires-scroll' : ''}`}
              >
                {currentStep.content}
                {requiresScroll && !hasScrolled && (
                  <div className="scroll-indicator">
                    <p>⬇️ Veuillez faire défiler jusqu'en bas pour continuer</p>
                  </div>
                )}
              </div>
            )}

            <div className="onboarding-actions">
              {currentStep.actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  className={`btn btn-primary ${requiresScroll && !hasScrolled ? 'disabled' : ''}`}
                  onClick={() => handleActionClick(action)}
                  disabled={requiresScroll && !hasScrolled}
                >
                  {action.label}
                </button>
              ))}
              {stepIndex < STEPS.length - 1 && (
                <button
                  type="button"
                  className={`btn btn-ghost ${requiresScroll && !hasScrolled ? 'disabled' : ''}`}
                  onClick={goNext}
                  disabled={requiresScroll && !hasScrolled}
                >
                  Étape suivante
                </button>
              )}
            </div>
          </div>

          <div className="onboarding-footer">
            <button
              type="button"
              className="link-button"
              onClick={() => {
                // 🔥 FIX AUDIT : Unifier en une seule clé pour éviter incohérences
                try {
                  localStorage.setItem('onboardingCompleted', 'true')
                  // Nettoyer les anciennes clés pour migration
                  localStorage.removeItem('hasSeenOnboarding')
                  localStorage.removeItem('hasAcceptedSecurityRules')
                } catch {
                  // ignore
                }
                navigate('/')
              }}
            >
              Passer le tutoriel et revenir à l'accueil
            </button>
            <span className="help-text">
              Vous pourrez rouvrir ce guide à tout moment depuis le menu « Profil / Tutoriel ».
            </span>
          </div>
        </div>

        <div className="onboarding-shortcuts">
          <h3>Accès rapide</h3>
          <div className="shortcuts-grid">
            <Link to="/pets/new" className="shortcut-card">
              <span className="icon">🐶</span>
              <span>Créer un animal</span>
            </Link>
            <Link to="/location" className="shortcut-card">
              <span className="icon">🧭</span>
              <span>Configurer la localisation</span>
            </Link>
            <Link to="/matching" className="shortcut-card">
              <span className="icon">💕</span>
              <span>Lancer le matching</span>
            </Link>
            <Link to="/activities" className="shortcut-card">
              <span className="icon">📍</span>
              <span>Voir les activités</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}


