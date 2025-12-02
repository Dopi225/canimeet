import { useState, useRef, useEffect } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import './Onboarding.scss'

const STEPS = [
  {
    id: 'intro',
    title: 'Bienvenue sur MattingMatch 🐾',
    description:
      'Nous allons vous guider pour rendre votre profil et celui de votre animal prêts pour le matching, les activités et le chat.',
    actions: [
      {
        label: 'Compris, continuer',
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
          <strong>Important :</strong> En utilisant PetsMatch, vous acceptez de respecter ces règles. 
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
      'La localisation permet de trouver des animaux et des activités près de chez vous, avec un filtrage par distance.',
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
    id: 'done',
    title: 'Vous êtes prêt à utiliser MattingMatch 🎉',
    description:
      'Votre compte peut maintenant utiliser l’ensemble des fonctionnalités : matching, activités, chat et suivi des chaleurs (pour les femelles).',
    actions: [
      {
        label: 'Retour à l’accueil',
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
      setHasScrolled(true) // Pas besoin de scroll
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
    try {
      localStorage.setItem('hasSeenOnboarding', 'true')
      localStorage.setItem('hasAcceptedSecurityRules', 'true')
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
          <h1>Guide de démarrage</h1>
          <p className="subtitle">
            Suivez ces quelques étapes pour profiter pleinement de MattingMatch.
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
                try {
                  localStorage.setItem('hasSeenOnboarding', 'true')
                } catch {
                  // ignore
                }
                navigate('/')
              }}
            >
              Passer le tutoriel et revenir à l’accueil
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


