import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import './Onboarding.scss' 

const STEPS = [
  {
    id: 'intro',
    title: 'Bienvenue sur INWOOF 🐾',
    description:
      '3 actions rapides pour démarrer : créer un animal, définir la ville, installer l’app.',
    hint: 'Vos données restent sous votre contrôle (RGPD).',
    actions: [
      {
        label: 'Créer mon animal',
        to: '/pets/new',
      },
      {
        label: 'Configurer ma ville',
        to: '/location',
      },
      {
        label: 'Installer l’app (PWA)',
        to: null,
      },
    ],
  },
  {
    id: 'pet',
    title: 'Créer un animal',
    description: 'Un animal est requis pour accéder au matching et aux activités.',
    actions: [
      {
        label: 'Créer un animal',
        to: '/pets/new',
      },
      {
        label: 'Aller au matching',
        to: '/matching',
      },
    ],
  },
  {
    id: 'location',
    title: 'Configurer la ville',
    description: 'La ville est obligatoire pour voir des profils à matcher.',
    actions: [
      {
        label: 'Définir ma ville',
        to: '/location',
      },
      {
        label: 'Voir les activités',
        to: '/activities',
      },
    ],
  },
  {
    id: 'pwa',
    title: 'Installer l’app (PWA)',
    description: 'Ajoutez INWOOF à l’écran d’accueil pour une expérience fluide.',
    hint: 'Sur iPhone : Partager → “Sur l’écran d’accueil”. Sur Android/Chrome : “Installer l’app”.',
    actions: [
      {
        label: 'J’ai installé l’app',
        to: '/',
      },
      {
        label: 'Revenir au matching',
        to: '/matching',
      },
    ],
  },
]

export default function Onboarding() {
  const [stepIndex, setStepIndex] = useState(0)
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

  const goNext = () => {
    if (stepIndex < STEPS.length - 1) {
      setStepIndex(stepIndex + 1)
      return
    }

    const missingItems = []
    if (!hasPets) {
      missingItems.push('un animal')
    }
    if (!hasLocation) {
      missingItems.push('une ville')
    }

    if (missingItems.length > 0) {
      toast(
        `Pour accéder au matching, ajoutez : ${missingItems.join(' et ')}.`,
        { icon: 'ℹ️', duration: 6000 }
      )
    } else {
      toast.success('Parfait — tout est prêt.', {
        duration: 4000
      })
    }

    try {
      localStorage.setItem('onboardingCompleted', 'true')
      localStorage.removeItem('hasSeenOnboarding')
      localStorage.removeItem('hasAcceptedSecurityRules')
    } catch {
      // ignore
    }
    navigate('/')
  }

  const handleActionClick = (action) => {
    if (action.to) {
      navigate(action.to)
      return
    }
    goNext()
  }

  const progress = Math.round(((stepIndex + 1) / STEPS.length) * 100)

  return (
    <div className="onboarding-page">
      <div className="container">
        <div className="onboarding-header">
          <h1>Démarrage rapide</h1>
          <p className="subtitle">
            Simple, clair, efficace.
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

          <div className="onboarding-content" role="region" aria-label={`Étape ${stepIndex + 1} : ${currentStep.title}`} aria-current="step">
            <h2>{currentStep.title}</h2>
            <p className="description">{currentStep.description}</p>
            {currentStep.hint && <p className="hint">{currentStep.hint}</p>}
            {currentStep.id === 'pwa' && (
              <div className="pwa-visual">
                <div className="pwa-device-card">
                  <div className="device-header">
                    <span className="device-icon" aria-hidden="true">🍎</span>
                    <div>
                      <h3>iPhone (Safari)</h3>
                      <p>Ajout rapide en 3 gestes.</p>
                    </div>
                  </div>
                  <ol className="pwa-steps">
                    <li>
                      <span className="step-icon" aria-hidden="true">⬆️</span>
                      Touchez <strong>Partager</strong>
                    </li>
                    <li>
                      <span className="step-icon" aria-hidden="true">➕</span>
                      Choisissez <strong>Sur l’écran d’accueil</strong>
                    </li>
                    <li>
                      <span className="step-icon" aria-hidden="true">✅</span>
                      Confirmez l’ajout
                    </li>
                  </ol>
                </div>

                <div className="pwa-device-card">
                  <div className="device-header">
                    <span className="device-icon" aria-hidden="true">🤖</span>
                    <div>
                      <h3>Android (Chrome)</h3>
                      <p>Installation en 2 clics.</p>
                    </div>
                  </div>
                  <ol className="pwa-steps">
                    <li>
                      <span className="step-icon" aria-hidden="true">⋮</span>
                      Ouvrez le menu <strong>Options</strong>
                    </li>
                    <li>
                      <span className="step-icon" aria-hidden="true">📲</span>
                      Appuyez sur <strong>Installer l’app</strong>
                    </li>
                    <li>
                      <span className="step-icon" aria-hidden="true">✨</span>
                      Lancez INWOOF depuis l’écran d’accueil
                    </li>
                  </ol>
                </div>

                <div className="pwa-note">
                  <span aria-hidden="true">💡</span>
                  L’app s’ouvre plus vite et garde votre session active.
                </div>
              </div>
            )}

            <div className="onboarding-actions">
              {currentStep.actions.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  className="btn btn-primary"
                  onClick={() => handleActionClick(action)}
                >
                  {action.label}
                </button>
              ))}
            </div>
          </div>

          <div className="onboarding-footer">
            <button
              type="button"
              className="link-button"
              onClick={() => {
                try {
                  localStorage.setItem('onboardingCompleted', 'true')
                  localStorage.removeItem('hasSeenOnboarding')
                  localStorage.removeItem('hasAcceptedSecurityRules')
                } catch {
                  // ignore
                }
                navigate('/')
              }}
            >
              Passer et aller à l’accueil
            </button>
            <span className="help-text">
              Vous pourrez rouvrir ce guide à tout moment depuis le menu « Profil / Tutoriel ».
            </span>
          </div>
        </div>

        <div className="onboarding-shortcuts">
          <h3>Accès direct</h3>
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
            <Link to="/" className="shortcut-card">
              <span className="icon">🏠</span>
              <span>Retour à l’accueil</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}


