import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import './CookieConsentBanner.scss'

const STORAGE_KEY = 'inwoof_cookie_consent'
const POLICY_VERSION = '1.0'

function getStoredConsent() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const data = JSON.parse(raw)
    if (data?.version !== POLICY_VERSION) return null
    return data
  } catch {
    return null
  }
}

function setStoredConsent(choice) {
  try {
    const payload = {
      ...choice,
      version: POLICY_VERSION,
      timestamp: new Date().toISOString(),
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payload))
  } catch {
    // ignore
  }
}

export default function CookieConsentBanner() {
  const [visible, setVisible] = useState(false)
  const [customizeOpen, setCustomizeOpen] = useState(false)
  const [analytics, setAnalytics] = useState(true)

  useEffect(() => {
    const stored = getStoredConsent()
    if (stored === null) {
      setVisible(true)
    } else {
      setAnalytics(stored.analytics !== false)
    }
  }, [])

  const acceptAll = () => {
    setStoredConsent({ accepted: true, analytics: true })
    setVisible(false)
    setCustomizeOpen(false)
  }

  const refuseAll = () => {
    setStoredConsent({ accepted: true, analytics: false })
    setVisible(false)
    setCustomizeOpen(false)
  }

  const saveCustomize = () => {
    setStoredConsent({ accepted: true, analytics })
    setVisible(false)
    setCustomizeOpen(false)
  }

  if (!visible) return null

  return (
    <div className="cookie-consent-banner" role="dialog" aria-labelledby="cookie-banner-title" aria-describedby="cookie-banner-desc">
      <div className="cookie-consent-inner">
        <h2 id="cookie-banner-title" className="cookie-consent-title">
          Utilisation des cookies
        </h2>
        <p id="cookie-banner-desc" className="cookie-consent-desc">
          Nous utilisons des cookies <strong>strictement nécessaires</strong> au fonctionnement du site (session, sécurité).
          Les cookies <strong>analytiques</strong> nous aident à améliorer l&apos;expérience ; vous pouvez les refuser.
          Voir notre <Link to="/legal/privacy">Politique de confidentialité</Link>.
        </p>

        {!customizeOpen ? (
          <div className="cookie-consent-actions">
            <button type="button" className="btn btn-primary btn-sm" onClick={acceptAll}>
              Tout accepter
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={refuseAll}>
              Tout refuser
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCustomizeOpen(true)}>
              Personnaliser
            </button>
          </div>
        ) : (
          <div className="cookie-consent-customize">
            <p className="cookie-consent-necessary">
              <strong>Cookies strictement nécessaires</strong> : toujours actifs (connexion, sécurité, préférences de base).
            </p>
            <label className="cookie-consent-check">
              <input
                type="checkbox"
                checked={analytics}
                onChange={(e) => setAnalytics(e.target.checked)}
              />
              <span>Cookies analytiques (amélioration du service)</span>
            </label>
            <div className="cookie-consent-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={saveCustomize}>
                Enregistrer mes choix
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setCustomizeOpen(false)}>
                Retour
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
