import { useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { isMobile } from '@/lib/platformDetection'
import './Onboarding.scss'

const GOOD_EXPERIENCE_STEPS = [
  {
    title: 'Créer un animal',
    description: 'Ajoutez au moins un profil (nom, photo, âge, tempérament). Sans animal, le matching et les activités ne sont pas accessibles.',
    icon: '🐶',
    to: '/pets/new',
  },
  {
    title: 'Configurer votre ville',
    description: "Indiquez votre localisation pour voir des profils à matcher et des activités près de chez vous. C'est obligatoire pour utiliser l'app.",
    icon: '📍',
    to: '/location',
  },
  {
    title: "Installer l'app sur votre téléphone",
    description: "Sur mobile, ajoutez INWOOF à l'écran d'accueil pour un démarrage plus rapide et une session conservée.",
    icon: '📱',
    to: null,
  },
]

const PWA_IOS_STEPS = [
  'Ouvrez INWOOF dans **Safari** (pas en navigation privée).',
  "Touchez l'icône **Partager** (carré avec flèche vers le haut) en bas de l'écran.",
  'Faites défiler le menu et touchez **« Sur l\'écran d\'accueil »**.',
  'Touchez **« Ajouter »** en haut à droite.',
  "L'icône INWOOF apparaît sur votre écran d'accueil : ouvrez-la comme une app.",
]

const PWA_ANDROID_STEPS = [
  'Ouvrez INWOOF dans **Chrome**.',
  'Touchez le **menu** (trois points ⋮ en haut à droite).',
  'Touchez **« Installer l\'application »** ou **« Ajouter à l\'écran d\'accueil »**.',
  "Confirmez. L'app est installée et apparaît dans vos applications.",
]

function formatStepText(text) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g)
  return parts.map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={i}>{part.slice(2, -2)}</strong>
      : part
  )
}

export default function Onboarding() {
  const [deviceType, setDeviceType] = useState(null)
  const navigate = useNavigate()

  const markDoneAndGoHome = () => {
    try {
      localStorage.setItem('onboardingCompleted', 'true')
      localStorage.removeItem('hasSeenOnboarding')
      localStorage.removeItem('hasAcceptedSecurityRules')
    } catch { /* ignore */ }
    navigate('/matching', { replace: true })
  }

  const steps = deviceType === 'ios' ? PWA_IOS_STEPS : deviceType === 'android' ? PWA_ANDROID_STEPS : []

  return (
    <div className="onboarding-page">
      <div className="container">
        <div className="onboarding-header">
          <h1>Bienvenue sur INWOOF</h1>
          <p className="subtitle">
            Trouvez des copains pour votre animal, participez à des activités et discutez avec d'autres maîtres. Voici ce qu'il faut faire pour bien utiliser l'app.
          </p>
        </div>

        <div className="onboarding-card">
          <section className="onboarding-section onboarding-section--pwa" aria-labelledby="pwa-title">
            <h2 id="pwa-title" className="section-title">Installer INWOOF sur votre téléphone</h2>

            {deviceType === null ? (
              <>
                <p className="description">
                  Pour une expérience fluide, ajoutez INWOOF à l'écran d'accueil. Choisissez votre type d'appareil pour voir les étapes.
                </p>
                {!isMobile() && (
                  <p className="onboarding-desktop-hint">
                    L'installation est surtout utile sur mobile. Sur ordinateur, vous pouvez continuer sur le site et utiliser les raccourcis ci-dessous.
                  </p>
                )}
                <div className="pwa-device-choice">
                  <p className="pwa-choice-intro">Quel type d'appareil utilisez-vous ?</p>
                  <div className="pwa-choice-buttons">
                    <button
                      type="button"
                      className="btn btn-primary pwa-choice-btn"
                      onClick={() => setDeviceType('ios')}
                    >
                      <span className="pwa-choice-icon" aria-hidden="true">🍎</span>
                      iPhone / iPad
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary pwa-choice-btn"
                      onClick={() => setDeviceType('android')}
                    >
                      <span className="pwa-choice-icon" aria-hidden="true">🤖</span>
                      Android
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <p className="description">
                  {deviceType === 'ios'
                    ? "Utilisez Safari (l'installation ne fonctionne pas avec Chrome sur iPhone)."
                    : 'Utilisez Chrome pour installer l\'app.'}
                </p>
                <div className="pwa-device-card pwa-device-card--single">
                  <div className="device-header">
                    <span className="device-icon" aria-hidden="true">{deviceType === 'ios' ? '🍎' : '🤖'}</span>
                    <h3>{deviceType === 'ios' ? 'iPhone / iPad' : 'Android'}</h3>
                  </div>
                  <ol className="pwa-steps pwa-steps--no-checkbox" start={1}>
                    {steps.map((step, i) => (
                      <li key={i}>
                        <span className="step-num" aria-hidden="true">{i + 1}</span>
                        <span className="step-text">{formatStepText(step)}</span>
                      </li>
                    ))}
                  </ol>
                  <button
                    type="button"
                    className="link-button pwa-change-device"
                    onClick={() => setDeviceType(null)}
                  >
                    Changer d'appareil
                  </button>
                </div>
                <div className="pwa-note">
                  <span aria-hidden="true">💡</span>
                  Une fois installée, l'app s'ouvre plus vite et garde votre session active.
                </div>
                <div className="onboarding-actions">
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={markDoneAndGoHome}
                  >
                    J'ai installé l'app
                  </button>
                </div>
              </>
            )}
          </section>

          {deviceType !== null && (
            <>
              <section className="onboarding-section onboarding-section--intro" aria-labelledby="good-experience-title">
                <h2 id="good-experience-title" className="section-title">
                  Pour une bonne expérience, faites ces 3 choses
                </h2>
                <p className="section-desc">
                  Ces étapes sont importantes pour profiter pleinement d'INWOOF : matching, activités et messages.
                </p>
                <ul className="good-experience-list">
                  {GOOD_EXPERIENCE_STEPS.map((step, i) => (
                    <li key={step.title} className="good-experience-item">
                      <span className="good-experience-num" aria-hidden="true">{i + 1}</span>
                      <span className="good-experience-icon" aria-hidden="true">{step.icon}</span>
                      <div className="good-experience-content">
                        <h3>{step.title}</h3>
                        <p>{step.description}</p>
                        {step.to && (
                          <Link to={step.to} className="good-experience-link">
                            {step.title} →
                          </Link>
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="onboarding-section onboarding-section--usage" aria-labelledby="usage-title">
                <h2 id="usage-title" className="section-title section-title--small">
                  Ensuite : comment bien utiliser l'app
                </h2>
                <ul className="usage-tips">
                  <li><strong>Matching</strong> — Swipez les profils, likez et voyez qui vous a liké pour matcher.</li>
                  <li><strong>Activités</strong> — Consultez les sorties près de chez vous et créez les vôtres.</li>
                  <li><strong>Messages</strong> — Une fois matché, discutez en privé avec les autres maîtres.</li>
                </ul>
              </section>
            </>
          )}

          <div className="onboarding-footer">
            <button
              type="button"
              className="link-button"
              onClick={markDoneAndGoHome}
            >
              Passer et aller à l'accueil
            </button>
            <span className="help-text">
              Vous pourrez rouvrir ce guide depuis le menu « Profil / Tutoriel ».
            </span>
          </div>
        </div>

        <div className="onboarding-shortcuts">
          <h3>Accès directs</h3>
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
              <span>Retour à l'accueil</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
