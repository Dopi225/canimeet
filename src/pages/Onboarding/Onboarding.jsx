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
    title: 'Étape 1 — Bienvenue sur INWOOF 🐾',
    description: 'Pour démarrer, faites ces 3 actions dans l’ordre :',
    stepsList: [
      'Créez un animal (profil avec photo et infos).',
      'Configurez votre ville (obligatoire pour le matching).',
      'Installez l’app sur votre téléphone (optionnel mais recommandé).',
    ],
    hint: 'Vos données restent sous votre contrôle (RGPD).',
    actions: [
      { label: 'Étape 1 : Créer mon animal', to: '/pets/new' },
      { label: 'Étape 2 : Configurer ma ville', to: '/location' },
      { label: 'Étape 3 : Installer l’app (PWA)', to: null },
    ],
  },
  {
    id: 'pet',
    title: 'Étape 2 — Créer un animal',
    description: 'Sans animal, vous ne pouvez pas accéder au matching ni aux activités.',
    stepsList: [
      'Cliquez sur « Créer un animal » ci-dessous.',
      'Renseignez le nom, une photo, l’âge et le tempérament.',
      'Enregistrez : votre animal apparaîtra dans le matching.',
    ],
    actions: [
      { label: 'Créer un animal', to: '/pets/new' },
      { label: 'Aller au matching', to: '/matching' },
    ],
  },
  {
    id: 'location',
    title: 'Étape 3 — Configurer votre ville',
    description: 'La ville est obligatoire pour voir des profils à matcher et des activités proches.',
    stepsList: [
      'Cliquez sur « Définir ma ville » ci-dessous.',
      'Saisissez votre ville ou autorisez la détection GPS.',
      'Validez : le matching et les activités utiliseront cette localisation.',
    ],
    actions: [
      { label: 'Définir ma ville', to: '/location' },
      { label: 'Voir les activités', to: '/activities' },
    ],
  },
  {
    id: 'pwa',
    title: 'Étape 4 — Installer l’app (PWA)',
    description: 'Ajoutez INWOOF à l’écran d’accueil pour ouvrir l’app comme une application.',
    stepsList: [
      'iPhone : menu Partager → « Sur l’écran d’accueil » → Ajouter.',
      'Android / Chrome : menu (⋮) → « Installer l’app » ou « Ajouter à l’écran d’accueil ».',
      'Ouvrez ensuite INWOOF depuis l’icône sur votre écran.',
    ],
    hint: 'L’app se lance plus vite et garde votre session.',
    actions: [
      { label: 'J’ai installé l’app', to: '/' },
      { label: 'Revenir au matching', to: '/matching' },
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
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
  })

  const pets = petsData?.data || []
  const hasPets = pets.length > 0
  // Même règle que Matching : localisation réellement enregistrée (ville + coords)
  const hasLocation = !!(
    locationData?.data &&
    typeof locationData.data.city === 'string' &&
    locationData.data.city.trim() !== '' &&
    locationData.data.latitude != null &&
    locationData.data.longitude != null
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
            {currentStep.stepsList && currentStep.stepsList.length > 0 && (
              <ol className="onboarding-steps-list" aria-label="Instructions détaillées">
                {currentStep.stepsList.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            )}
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


