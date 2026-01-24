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
    title: 'Bienvenue sur CaniMeet 🐾',
    description:
      'On va à l’essentiel : créez le profil de votre animal, activez la localisation et commencez à matcher.',
    hint: 'Vos données sont protégées et restent sous votre contrôle (RGPD).',
    actions: [
      {
        label: 'Commencer',
        to: null,
      },
    ],
  },
  {
    id: 'pet',
    title: '1. Créez le profil de votre animal',
    description: 'Ajoutez au moins un animal pour débloquer le matching et les activités.',
    actions: [
      {
        label: 'Créer un animal',
        to: '/pets/new',
      },
      {
        label: 'J’ai déjà un animal',
        to: null,
      },
    ],
  },
  {
    id: 'location',
    title: '2. Activez votre localisation',
    description: 'Indispensable pour trouver des profils et activités autour de vous.',
    actions: [
      {
        label: 'Configurer la localisation',
        to: '/location',
      },
    ],
  },
  {
    id: 'done',
    title: 'Vous êtes prêt à utiliser CaniMeet 🎉',
    description:
      'Vous pouvez maintenant explorer les profils et rejoindre des activités.',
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
            4 étapes simples pour démarrer rapidement.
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
              {stepIndex < STEPS.length - 1 && (
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={goNext}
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


