import { useState, useRef, useEffect } from 'react'
import toast from 'react-hot-toast'
import {
  buildActivityShareMessage,
  copyToClipboard,
  getAbsoluteUrl,
  openMessengerShare,
  openWhatsAppShare,
  tryNativeShare,
} from '@/lib/share'
import { getPublicActivityUrl } from '@/config/env'

export default function ShareActivityMenu({ activity }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef(null)

  const publicUrl = getPublicActivityUrl(activity.id)
  const ogUrl = getAbsoluteUrl(`/api/share/activity/${activity.id}`)
  const shareMessage = buildActivityShareMessage(activity, publicUrl)

  useEffect(() => {
    if (!open) return
    const onDoc = (e) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    const onKey = (e) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const handleNative = async () => {
    const ok = await tryNativeShare({
      title: activity.title,
      text: shareMessage,
      url: publicUrl,
    })
    if (ok) {
      setOpen(false)
      return
    }
    try {
      await copyToClipboard(shareMessage)
      toast.success('Message copié')
    } catch {
      toast.error('Partage non disponible')
    }
    setOpen(false)
  }

  const handleCopyLink = async () => {
    try {
      await copyToClipboard(publicUrl)
      toast.success('Lien copié')
    } catch {
      toast.error('Impossible de copier')
    }
    setOpen(false)
  }

  return (
    <div className="share-activity-menu" ref={wrapRef}>
      <button
        type="button"
        className="share-activity-menu__trigger"
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((v) => !v)}
      >
        Partager
        <span className="share-activity-menu__chevron" aria-hidden="true">
          {open ? '▴' : '▾'}
        </span>
      </button>
      {open && (
        <ul className="share-activity-menu__dropdown" role="menu">
          <li role="none">
            <button type="button" role="menuitem" className="share-activity-menu__item" onClick={handleNative}>
              Partager…
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="share-activity-menu__item"
              onClick={() => {
                openWhatsAppShare(shareMessage)
                setOpen(false)
              }}
            >
              WhatsApp
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="share-activity-menu__item"
              onClick={() => {
                openMessengerShare(ogUrl)
                setOpen(false)
              }}
              title="Ouvre le partage Facebook dans le navigateur (aperçu du lien)"
            >
              Facebook — aperçu du lien
            </button>
          </li>
          <li role="none">
            <button type="button" role="menuitem" className="share-activity-menu__item" onClick={handleCopyLink}>
              Copier le lien
            </button>
          </li>
          <li role="none">
            <button
              type="button"
              role="menuitem"
              className="share-activity-menu__item"
              onClick={async () => {
                try {
                  await copyToClipboard(shareMessage)
                  toast.success('Texte copié (Instagram, SMS…)')
                  window.open('https://www.instagram.com/direct/inbox/', '_blank', 'noopener,noreferrer')
                } catch {
                  toast.error('Impossible de copier')
                }
                setOpen(false)
              }}
            >
              Copier pour Instagram / SMS
            </button>
          </li>
        </ul>
      )}
    </div>
  )
}
