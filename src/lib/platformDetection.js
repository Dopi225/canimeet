/**
 * Détection de plateforme pour garantir la cohérence entre Android et iOS
 * 
 * Ce module détecte la plateforme (Android/iOS) et le navigateur
 * pour permettre des adaptations spécifiques si nécessaire
 */

/**
 * Détecte si l'utilisateur est sur iOS
 * @returns {boolean}
 */
export function isIOS() {
  if (typeof window === 'undefined') return false
  
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
         (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1) ||
         window.navigator.standalone === true
}

/**
 * Détecte si l'utilisateur est sur Android
 * @returns {boolean}
 */
export function isAndroid() {
  if (typeof window === 'undefined') return false
  
  return /Android/.test(navigator.userAgent) ||
         document.referrer.includes('android-app://')
}

/**
 * Détecte si l'utilisateur est sur un appareil mobile (iOS ou Android)
 * @returns {boolean}
 */
export function isMobile() {
  return isIOS() || isAndroid()
}

/**
 * Détecte le navigateur
 * @returns {string} 'safari' | 'chrome' | 'firefox' | 'samsung' | 'other'
 */
export function getBrowser() {
  if (typeof window === 'undefined') return 'other'
  
  const ua = navigator.userAgent.toLowerCase()
  
  if (ua.includes('safari') && !ua.includes('chrome') && !ua.includes('crios')) {
    return 'safari'
  }
  if (ua.includes('chrome')) {
    return 'chrome'
  }
  if (ua.includes('firefox')) {
    return 'firefox'
  }
  if (ua.includes('samsung')) {
    return 'samsung'
  }
  
  return 'other'
}

/**
 * Détecte si on est en mode PWA (standalone)
 * @returns {boolean}
 */
export function isPWA() {
  if (typeof window === 'undefined') return false
  
  return window.matchMedia('(display-mode: standalone)').matches ||
         window.navigator.standalone === true ||
         document.referrer.includes('android-app://')
}

/**
 * Retourne la plateforme complète
 * @returns {object} { platform: 'ios' | 'android' | 'desktop', browser: string, isPWA: boolean }
 */
export function getPlatformInfo() {
  return {
    platform: isIOS() ? 'ios' : isAndroid() ? 'android' : 'desktop',
    browser: getBrowser(),
    isPWA: isPWA(),
    isMobile: isMobile(),
  }
}

/**
 * Ajoute une classe CSS au body pour cibler la plateforme
 * Utile pour les styles CSS spécifiques
 */
export function addPlatformClass() {
  if (typeof document === 'undefined') return
  
  const info = getPlatformInfo()
  const body = document.body
  
  // Supprimer les classes existantes
  body.classList.remove('platform-ios', 'platform-android', 'platform-desktop')
  body.classList.remove('browser-safari', 'browser-chrome', 'browser-firefox', 'browser-samsung')
  body.classList.remove('is-pwa', 'is-mobile')
  
  // Ajouter les nouvelles classes
  body.classList.add(`platform-${info.platform}`)
  body.classList.add(`browser-${info.browser}`)
  
  if (info.isPWA) {
    body.classList.add('is-pwa')
  }
  
  if (info.isMobile) {
    body.classList.add('is-mobile')
  }
}

// Initialiser automatiquement au chargement
if (typeof window !== 'undefined') {
  // Attendre que le DOM soit prêt
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addPlatformClass)
  } else {
    addPlatformClass()
  }
}

