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
    description: 'Indiquez votre localisation pour voir des profils à matcher et des activités près de chez vous. C’est obligatoire pour utiliser l’app.',
    icon: '📍',
    to: '/location',
  },
  {
    title: 'Installer l’app sur votre téléphone',
    description: 'Sur mobile, ajoutez INWOOF à l’écran d’accueil pour un démarrage plus rapide et une session conservée.',
    icon: '📱',
    to: null,
  },
]

const PWA_IOS_STEPS = [
  'Ouvrez INWOOF dans **Safari** (pas en navigation privée).',
  'Touchez l’icône **Partager** (carré avec flèche vers le haut) en bas de l’écran.',
  'Faites défiler le menu et touchez **« Sur l’écran d’accueil »**.',
  'Touchez **« Ajouter »** en haut à droite.',
  'L’icône INWOOF apparaît sur votre écran d’accueil : ouvrez-la comme une app.',
]

const PWA_ANDROID_STEPS = [
  'Ouvrez INWOOF dans **Chrome**.',
  'Touchez le **menu** (trois points ⋮ en haut à droite).',
  'Touchez **« Installer l’application »** ou **« Ajouter à l’écran d’accueil »**.',
  'Confirmez. L’app est installée et apparaît dans vos applications.',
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
  const [pwaStepsDone, setPwaStepsDone] = useState({ ios: [], android: [] })
  const navigate = useNavigate()

  const markDoneAndGoHome = () => {
    try {
      localStorage.setItem('onboardingCompleted', 'true')
      localStorage.removeItem('hasSeenOnboarding')
      localStorage.removeItem('hasAcceptedSecurityRules')
    } catch { /* ignore */ }
    navigate('/')
  }

  const togglePwaStepDone = (device, index) => {
    setPwaStepsDone((prev) => {
      const list = prev[device] || []
      const has = list.includes(index)
      const next = has ? list.filter((i) => i !== index) : [...list, index].sort((a, b) => a - b)
      return { ...prev, [device]: next }
    })
  }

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

          <section className="onboarding-section onboarding-section--pwa" aria-labelledby="pwa-title">
            <h2 id="pwa-title" className="section-title">Installer INWOOF sur votre téléphone</h2>
            <p className="description">
              Pour une expérience fluide, ajoutez INWOOF à l’écran d’accueil. L’app s’ouvrira plus vite et gardera votre session.
            </p>

            {!isMobile() && (
              <p className="onboarding-desktop-hint">
                L’installation est surtout utile sur mobile. Sur ordinateur, vous pouvez continuer sur le site et utiliser les raccourcis ci-dessous.
              </p>
            )}

            <p className="hint">Sur iPhone : Safari uniquement. Sur Android : Chrome.</p>

            <div className="pwa-visual">
              <p className="pwa-intro">Choisissez votre appareil et suivez les étapes :</p>

              <div className="pwa-device-card pwa-device-card--ios">
                <div className="device-header">
                  <span className="device-icon" aria-hidden="true">🍎</span>
                  <div>
                    <h3>iPhone</h3>
                    <p>Utilisez Safari (l’installation ne fonctionne pas avec Chrome sur iPhone).</p>
                  </div>
                </div>
                <ol className="pwa-steps" start={1}>
                  {PWA_IOS_STEPS.map((step, i) => (
                    <li key={i} className={(pwaStepsDone.ios || []).includes(i) ? 'step-done' : ''}>
                      <span className="step-num" aria-hidden="true">{i + 1}</span>
                      <span className="step-text">{formatStepText(step)}</span>
                      <label className="pwa-step-confirm">
                        <input
                          type="checkbox"
                          checked={(pwaStepsDone.ios || []).includes(i)}
                          onChange={() => togglePwaStepDone('ios', i)}
                          aria-label={`Marquer l’étape ${i + 1} comme faite`}
                        />
                        <span>J’ai fait cette étape</span>
                      </label>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="pwa-device-card pwa-device-card--android">
                <div className="device-header">
                  <span className="device-icon" aria-hidden="true">🤖</span>
                  <div>
                    <h3>Android</h3>
                    <p>Utilisez Chrome pour installer l’app.</p>
                  </div>
                </div>
                <ol className="pwa-steps" start={1}>
                  {PWA_ANDROID_STEPS.map((step, i) => (
                    <li key={i} className={(pwaStepsDone.android || []).includes(i) ? 'step-done' : ''}>
                      <span className="step-num" aria-hidden="true">{i + 1}</span>
                      <span className="step-text">{formatStepText(step)}</span>
                      <label className="pwa-step-confirm">
                        <input
                          type="checkbox"
                          checked={(pwaStepsDone.android || []).includes(i)}
                          onChange={() => togglePwaStepDone('android', i)}
                          aria-label={`Marquer l’étape ${i + 1} comme faite`}
                        />
                        <span>J’ai fait cette étape</span>
                      </label>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="pwa-note">
                <span aria-hidden="true">💡</span>
                Une fois installée, l’app s’ouvre plus vite et garde votre session active.
              </div>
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


          <div className="onboarding-footer">
            <button
              type="button"
              className="link-button"
              onClick={markDoneAndGoHome}
            >
              Passer et aller à l’accueil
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
              <span>Retour à l’accueil</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}
