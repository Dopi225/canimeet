import { useState } from 'react'
import { useNavigate, Link, useLocation } from 'react-router-dom'
import { isMobile } from '@/lib/platformDetection'
import AppIcon from '@/components/icons/AppIcon'
import { getSafeInternalRedirectPath } from '@/lib/authRedirect'
import './Onboarding.scss'

const GOOD_EXPERIENCE_STEPS = [
  {
    title: 'Créer un animal',
    description: 'Ajoute au moins un profil (nom, photo, age, temperament). Sans animal, le matching et les activites ne sont pas accessibles.',
    icon: 'pets',
    to: '/pets/new', 
  },
  {
    title: 'Configurer ta ville',
    description: "Indique ta localisation pour voir des profils a matcher et des activites pres de chez toi. C'est obligatoire pour utiliser l'app.",
    icon: 'location',
    to: '/location',
  },
  {
    title: "Installer l'app sur ton telephone",
    description: "Sur mobile, ajoute INWOOF a l'ecran d'accueil pour un demarrage plus rapide et une session conservee.",
    icon: 'onboarding',
    to: null,
  },
]

const PWA_IOS_STEPS = [
  'Ouvrez INWOOF dans **Safari** (pas en navigation privée).',
  "Touchez l'icône **Partager** (carré avec flèche vers le haut) en bas de l'écran.",
  'Faites défiler le menu et touchez **« Sur l\'écran d\'accueil »**.',
  'Touchez **« Ajouter »** en haut à droite.',
  "L'icone INWOOF apparait sur ton ecran d'accueil : ouvre-la comme une app.",
]

const PWA_ANDROID_STEPS = [
  'Ouvrez INWOOF dans **Chrome**.',
  'Touchez le **menu** (trois points ⋮ en haut à droite).',
  'Touchez **« Installer l\'application »** ou **« Ajouter à l\'écran d\'accueil »**.',
  "Confirme. L'app est installee et apparait dans tes applications.",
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
  const location = useLocation()
  const [justRegistered] = useState(() => {
    try {
      const v = sessionStorage.getItem('justRegistered')
      if (v) {
        sessionStorage.removeItem('justRegistered')
        return true
      }
    } catch { /* ignore */ }
    return false
  })

  const markDoneAndGoHome = () => {
    try {
      localStorage.setItem('onboardingCompleted', 'true')
      localStorage.removeItem('hasSeenOnboarding')
      localStorage.removeItem('hasAcceptedSecurityRules')
    } catch { /* ignore */ }
    let target = null
    try {
      const stored = sessionStorage.getItem('postAuthRedirect')
      if (stored) {
        sessionStorage.removeItem('postAuthRedirect')
        target = getSafeInternalRedirectPath(stored)
      }
    } catch {
      /* ignore */
    }
    if (!target) {
      target = getSafeInternalRedirectPath(location.state?.from)
    }
    navigate(target || '/near-me', { replace: true })
  }

  const steps = deviceType === 'ios' ? PWA_IOS_STEPS : deviceType === 'android' ? PWA_ANDROID_STEPS : []

  return (
    <div className="onboarding-page">
      <div className="container">
        <div className="onboarding-header">
          <p className="onboarding-step-label" aria-hidden="true">Étape 1/4 : Bienvenue</p>
          <h1>Bienvenue sur INWOOF</h1>
          {justRegistered && (
            <p className="onboarding-just-registered">
              Tu viens de t'inscrire.
            </p>
          )}
          <p className="subtitle">
            Trouve des copains pour ton animal, participe a des activites et discute avec d'autres maitres. Suis les etapes ci-dessous pour bien demarrer.
          </p>
        </div>

        <div className="onboarding-card">
          <section className="onboarding-section onboarding-section--pwa" aria-labelledby="pwa-title">
            <h2 id="pwa-title" className="section-title">Étape 2/4 : Installer l'app (optionnel)</h2>

            {deviceType === null ? (
              <>
                <p className="description">
                  Pour une experience plus fluide, ajoute INWOOF a l'ecran d'accueil. Choisis ton type d'appareil pour voir les etapes.
                </p>
                {!isMobile() && (
                  <p className="onboarding-desktop-hint">
                    L'installation est surtout utile sur mobile. Sur ordinateur, tu peux continuer sur le site et utiliser les raccourcis ci-dessous.
                  </p>
                )}
                <div className="pwa-device-choice">
                  <p className="pwa-choice-intro">Quel type d'appareil utilises-tu ?</p>
                  <div className="pwa-choice-buttons">
                    <button
                      type="button"
                      className="btn btn-primary pwa-choice-btn"
                      onClick={() => setDeviceType('ios')}
                    >
                      <span className="pwa-choice-icon" aria-hidden="true"><AppIcon name="profile" /></span>
                      iPhone / iPad
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary pwa-choice-btn"
                      onClick={() => setDeviceType('android')}
                    >
                      <span className="pwa-choice-icon" aria-hidden="true"><AppIcon name="settings" /></span>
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
                    <span className="device-icon" aria-hidden="true"><AppIcon name={deviceType === 'ios' ? 'profile' : 'settings'} /></span>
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
                  <span aria-hidden="true"><AppIcon name="star" /></span>
                  Une fois installee, l'app s'ouvre plus vite et garde ta session active.
                </div>
                <div className="onboarding-et-apres">
                  <p className="onboarding-et-apres-title">Et après ?</p>
                  <p className="onboarding-et-apres-text">
                    En cliquant ci-dessous, tu iras sur <strong>Decouvrir</strong> (trouver des profils a matcher). Si tu n'as pas encore cree le profil de ton animal, on t'enverra d'abord sur la page de creation.
                  </p>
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
                  Étape 3/4 : À faire pour commencer
                </h2>
                <p className="section-desc">
                  Ces étapes sont importantes pour profiter pleinement d'INWOOF : matching, activités et messages.
                </p>
                <ul className="good-experience-list">
                  {GOOD_EXPERIENCE_STEPS.map((step, i) => (
                    <li key={step.title} className="good-experience-item">
                      <span className="good-experience-num" aria-hidden="true">{i + 1}</span>
                      <span className="good-experience-icon" aria-hidden="true"><AppIcon name={step.icon} /></span>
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
                  <li><strong>Matching</strong> — Swipez les profils, likez et voyez qui Tu a liké pour matcher.</li>
                  <li><strong>Activités</strong> — Consultez les sorties près de chez Tu et créez les vôtres.</li>
                  <li><strong>Messages</strong> — Une fois matché, discutez en privé avec les autres maîtres.</li>
                </ul>
              </section>
            </>
          )}

          <div className="onboarding-footer">
            <p className="onboarding-step-label onboarding-step-label--footer">Étape 4/4 : C'est parti</p>
            <p className="onboarding-et-apres-text onboarding-et-apres-text--footer">
              En cliquant ci-dessous, tu iras sur <strong>l'accueil</strong> (hub local). Si tu n'as pas encore cree le profil de ton animal, on te guidera pour le faire.
            </p>
            <button
              type="button"
              className="link-button"
              onClick={markDoneAndGoHome}
            >
              Passer et aller à l'accueil
            </button>
            <span className="help-text">
              Tu pourras rouvrir ce guide depuis le menu « Profil / Tutoriel ».
            </span>
          </div>
        </div>

        <div className="onboarding-shortcuts">
          <h3>Où aller ensuite</h3>
          <p className="onboarding-shortcuts-desc">Utilisez ces liens pour accomplir les étapes ou accéder aux fonctionnalités.</p>
          <div className="shortcuts-grid">
            <Link to="/pets/new" className="shortcut-card">
              <span className="icon"><AppIcon name="pets" /></span>
              <span>Créer un animal</span>
              <span className="shortcut-card-hint">Profil obligatoire pour le matching</span>
            </Link>
            <Link to="/location" className="shortcut-card">
              <span className="icon"><AppIcon name="location" /></span>
              <span>Configurer la localisation</span>
              <span className="shortcut-card-hint">Ville ou position pour voir les profils</span>
            </Link>
            <Link to="/matching" className="shortcut-card">
              <span className="icon"><AppIcon name="heart" /></span>
              <span>Lancer le matching</span>
              <span className="shortcut-card-hint">Découvrir des compagnons</span>
            </Link>
            <Link to="/activities" className="shortcut-card">
              <span className="icon"><AppIcon name="activities" /></span>
              <span>Voir les activités</span>
              <span className="shortcut-card-hint">Sorties et balades près de chez Tu</span>
            </Link>
            <Link to="/near-me" className="shortcut-card">
              <span className="icon"><AppIcon name="home" /></span>
              <span>Retour à l'accueil</span>
            </Link>
          </div>
        </div>
      </div>
    </div>
  )
}

