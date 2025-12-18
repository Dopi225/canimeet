import { PHASE_1_CONFIG } from '@/config/phase1'
import './Phase1LaunchBanner.scss'

/**
 * Bandeau non intrusif – information de contexte (UI neutre)
 * Objectif: rassurer et donner du sens sans exposer le contexte produit.
 */
export default function Phase1LaunchBanner() {
  if (!PHASE_1_CONFIG.enabled) return null

  return (
    <div className="phase1-launch-banner" role="status" aria-live="polite">
      <div className="phase1-launch-banner__pill">{PHASE_1_CONFIG.label}</div>
      <div className="phase1-launch-banner__text">
        Des profils autour de vous sont mis en avant en priorité.
      </div>
    </div>
  )
}


