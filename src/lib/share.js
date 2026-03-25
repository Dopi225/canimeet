/**
 * Utilitaires de partage (Web Share API + fallbacks).
 * Objectif: permettre le partage vers Facebook/WhatsApp/SMS/copie lien sans dépendre du backend.
 */
import { getPublicActivityUrl } from '@/config/env'

export function getAbsoluteUrl(pathname) {
  if (typeof window === 'undefined') return pathname
  const origin = window.location?.origin || ''
  return `${origin}${pathname.startsWith('/') ? pathname : `/${pathname}`}`
}

export function openFacebookShare(url) {
  try {
    const shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
    window.open(shareUrl, '_blank', 'noopener,noreferrer')
  } catch {
    // ignore
  }
}

export async function copyToClipboard(text) {
  if (typeof navigator === 'undefined') throw new Error('navigator unavailable')
  if (navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return true
  }

  // Fallback legacy
  const textarea = document.createElement('textarea')
  textarea.value = text
  textarea.setAttribute('readonly', '')
  textarea.style.position = 'fixed'
  textarea.style.left = '-9999px'
  document.body.appendChild(textarea)
  textarea.select()
  const ok = document.execCommand('copy')
  document.body.removeChild(textarea)
  return ok
}

export async function tryNativeShare(shareData) {
  if (typeof navigator === 'undefined') return false
  if (typeof navigator.share !== 'function') return false

  try {
    await navigator.share(shareData)
    return true
  } catch (e) {
    // AbortError = l’utilisateur a fermé le partage → pas une erreur
    if (e?.name === 'AbortError') return true
    return false
  }
}

export function buildActivityShareMessage(activity, publicUrl = null) {
  const url = publicUrl || getPublicActivityUrl(activity?.id)
  const isWalk = activity?.activity_type === 'walk'
  const headline = isWalk
    ? '🐶 On organise une balade sur INWOOF'
    : '🐶 Une sortie avec les chiens sur INWOOF'
  const titleLine = activity?.title ? `« ${activity.title} »` : null
  const locationLine = activity?.location_name ? `📍 ${activity.location_name}` : null
  return [
    headline,
    titleLine,
    'Tu veux voir ça ou venir avec ton chien ?',
    '',
    locationLine,
    '',
    url,
  ].filter(Boolean).join('\n')
}

export function openWhatsAppShare(text) {
  const shareUrl = `https://wa.me/?text=${encodeURIComponent(text)}`
  window.open(shareUrl, '_blank', 'noopener,noreferrer')
}

export function openMessengerShare(url) {
  const shareUrl = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`
  window.open(shareUrl, '_blank', 'noopener,noreferrer')
}


