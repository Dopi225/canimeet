import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { PHASE_1 } from '@/config/phase1'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import { trackingApi } from '@/services/api'
import './Phase1Modals.scss'

/**
 * Modales contextuelles "intelligentes" (UI neutre)
 * - Like reçu (Free uniquement: tease Premium sans paywall bloquant)
 * - Profils proches (tous: renforce la perception de pertinence)
 *
 * Déclencheurs (CustomEvent):
 * - window.dispatchEvent(new CustomEvent('phase1:like_received'))
 * - window.dispatchEvent(new CustomEvent('phase1:local_profiles', { detail: { count } }))
 */
export default function Phase1Modals() {
  const navigate = useNavigate()
  const { isPremium } = useSubscriptionLimits()
  const [likeModalOpen, setLikeModalOpen] = useState(false)
  const [localModalOpen, setLocalModalOpen] = useState(false)
  const [localCount, setLocalCount] = useState(null)

  const storage = useMemo(() => {
    try {
      return window.sessionStorage
    } catch {
      return null
    }
  }, [])

  useEffect(() => {
    if (!PHASE_1) return

    const onLikeReceived = () => {
      if (isPremium) return
      if (storage?.getItem('phase1_like_modal_shown') === '1') return
      storage?.setItem('phase1_like_modal_shown', '1')
      setLikeModalOpen(true)
    }

    const onLocalProfiles = (e) => {
      if (storage?.getItem('phase1_local_modal_shown') === '1') return
      const count = e?.detail?.count
      if (typeof count === 'number') setLocalCount(count)
      storage?.setItem('phase1_local_modal_shown', '1')
      setLocalModalOpen(true)
    }

    window.addEventListener('phase1:like_received', onLikeReceived)
    window.addEventListener('phase1:local_profiles', onLocalProfiles)
    return () => {
      window.removeEventListener('phase1:like_received', onLikeReceived)
      window.removeEventListener('phase1:local_profiles', onLocalProfiles)
    }
  }, [isPremium, storage])

  if (!PHASE_1) return null

  const closeAll = () => {
    setLikeModalOpen(false)
    setLocalModalOpen(false)
  }

  const handlePremiumClick = async () => {
    try {
      await trackingApi.track('premium_clicks')
    } catch {
      // tracking best-effort
    }
    closeAll()
    navigate('/subscription')
  }

  return (
    <>
      {likeModalOpen && (
        <div className="phase1-modal-overlay" onClick={closeAll}>
          <div className="phase1-modal" onClick={(e) => e.stopPropagation()}>
            <div className="phase1-modal__header">
              <div className="phase1-modal__icon">❤️</div>
              <div>
                <div className="phase1-modal__title">Vous avez reçu un like !</div>
                <div className="phase1-modal__subtitle">
                  Astuce
                </div>
              </div>
            </div>

            <div className="phase1-modal__body">
              <p>
                Avec Premium, vous pouvez voir qui vous a liké et gagner du temps pour matcher.
              </p>
            </div>

            <div className="phase1-modal__footer">
              <button className="phase1-btn phase1-btn--primary" onClick={handlePremiumClick}>
                Découvrir Premium
              </button>
              <button className="phase1-btn phase1-btn--ghost" onClick={closeAll}>
                Plus tard
              </button>
            </div>
          </div>
        </div>
      )}

      {localModalOpen && (
        <div className="phase1-modal-overlay" onClick={closeAll}>
          <div className="phase1-modal" onClick={(e) => e.stopPropagation()}>
            <div className="phase1-modal__header">
              <div className="phase1-modal__icon">📍</div>
              <div>
                <div className="phase1-modal__title">Profils autour de vous</div>
                <div className="phase1-modal__subtitle">
                  Info
                </div>
              </div>
            </div>

            <div className="phase1-modal__body">
              <p>
                {typeof localCount === 'number'
                  ? `Bonne nouvelle : ${localCount} profil${localCount > 1 ? 's' : ''} autour de vous dans cette sélection.`
                  : 'Bonne nouvelle : des profils autour de vous sont mis en avant dans cette sélection.'}
              </p>
            </div>

            <div className="phase1-modal__footer">
              <button className="phase1-btn phase1-btn--primary" onClick={closeAll}>
                Ok
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}


