import { useState, useEffect } from 'react'
import { getPlatformInfo, isIOS, isAndroid, isMobile, isPWA, getBrowser } from '@/lib/platformDetection'

/**
 * Hook pour détecter la plateforme et le navigateur
 * 
 * @returns {object} { platform, browser, isIOS, isAndroid, isMobile, isPWA }
 * 
 * @example
 * const { platform, isIOS, isAndroid } = usePlatform()
 * 
 * if (isIOS) {
 *   // Code spécifique iOS
 * }
 */
export function usePlatform() {
  const [platformInfo, setPlatformInfo] = useState(() => getPlatformInfo())

  useEffect(() => {
    // Mettre à jour les informations de plateforme
    setPlatformInfo(getPlatformInfo())

    // Écouter les changements d'orientation (peu probable mais sécurité)
    const handleOrientationChange = () => {
      setTimeout(() => {
        setPlatformInfo(getPlatformInfo())
      }, 100)
    }

    window.addEventListener('orientationchange', handleOrientationChange)

    return () => {
      window.removeEventListener('orientationchange', handleOrientationChange)
    }
  }, [])

  return {
    ...platformInfo,
    isIOS: isIOS(),
    isAndroid: isAndroid(),
    isMobile: isMobile(),
    isPWA: isPWA(),
    browser: getBrowser(),
  }
}

