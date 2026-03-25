import { useState, useRef, useEffect } from 'react'
import { safeImage } from '@/lib/imageUtils'
import './LazyImage.scss'

/** 
 * Composant d'image avec lazy loading et placeholder
 * Optimise le chargement des images pour améliorer les performances
 */
export default function LazyImage({ 
  src, 
  alt, 
  className = '', 
  placeholder = '🐾',
  onLoad,
  onError,
  onClick,
  style,
  width,
  height,
  aspectRatio,
  srcSet, // Support pour srcset responsive
  sizes // Support pour sizes attribute
}) {
  const [isLoaded, setIsLoaded] = useState(false)
  const [hasError, setHasError] = useState(false)
  // CRITIQUE PWA : Détecter si on est en mode PWA au chargement
  const isPWA = typeof window !== 'undefined' && (
    window.matchMedia('(display-mode: standalone)').matches || 
    window.navigator.standalone || 
    document.referrer.includes('android-app://')
  )
  const [isInView, setIsInView] = useState(isPWA) // CRITIQUE PWA : Charger immédiatement en PWA
  // CRITIQUE : Normaliser src avec safeImage pour éviter les problèmes avec null/undefined
  const normalizedSrcRef = useRef(safeImage(src))
  const [optimizedSrc, setOptimizedSrc] = useState(normalizedSrcRef.current)
  const imgRef = useRef(null)
  const observerRef = useRef(null)
  /** Retry unique après erreur réseau (toutes variantes échouées) */
  const retryCountRef = useRef(0)
  const retryTimeoutRef = useRef(null)
  const retryOnVisibleObserverRef = useRef(null)

  // Générer toutes les variantes possibles de l'URL (jpeg, webp, jpg, png, etc.)
  // CRITIQUE : Essayer toutes les variantes possibles pour éviter les 404
  // CRITIQUE : Gérer les paramètres de query (ex: ?v=timestamp)
  const getImageVariants = (imageSrc) => {
    if (!imageSrc) return []
    
    const variants = []
    
    // Séparer l'URL de base et les paramètres de query
    const [baseUrl, queryParams] = imageSrc.split('?')
    const queryString = queryParams ? `?${queryParams}` : ''
    
    // Si l'URL contient une extension, créer toutes les variantes possibles
    if (baseUrl.match(/\.(jpg|jpeg|png|gif|webp)$/i)) {
      const extension = baseUrl.match(/\.([^.]+)$/i)?.[1]?.toLowerCase()
      
      // PRIORITÉ : Toujours essayer l'original en premier, puis les variantes
      variants.push(imageSrc) // Original en premier
      
      if (extension && ['jpg', 'jpeg', 'png', 'gif'].includes(extension)) {
        // Si l'original est jpeg/jpg/png/gif, essayer WebP ensuite (le backend convertit souvent)
        const webpVariant = baseUrl.replace(/\.(jpg|jpeg|png|gif)$/i, '.webp') + queryString
        if (webpVariant !== imageSrc) variants.push(webpVariant)
        
        // Puis essayer les autres variantes au cas où
        if (extension !== 'jpeg') {
          const jpegVariant = baseUrl.replace(/\.(jpg|png|gif|webp)$/i, '.jpeg') + queryString
          if (jpegVariant !== imageSrc && jpegVariant !== webpVariant) variants.push(jpegVariant)
        }
        if (extension !== 'jpg') {
          const jpgVariant = baseUrl.replace(/\.(jpeg|png|gif|webp)$/i, '.jpg') + queryString
          if (jpgVariant !== imageSrc && jpgVariant !== webpVariant) variants.push(jpgVariant)
        }
        if (extension !== 'png') {
          const pngVariant = baseUrl.replace(/\.(jpg|jpeg|gif|webp)$/i, '.png') + queryString
          if (pngVariant !== imageSrc && pngVariant !== webpVariant) variants.push(pngVariant)
        }
      } else if (extension === 'webp') {
        // Si l'original est déjà WebP, essayer les autres formats ensuite
        const jpegVariant = baseUrl.replace(/\.webp$/i, '.jpeg') + queryString
        const jpgVariant = baseUrl.replace(/\.webp$/i, '.jpg') + queryString
        const pngVariant = baseUrl.replace(/\.webp$/i, '.png') + queryString
        if (jpegVariant !== imageSrc) variants.push(jpegVariant)
        if (jpgVariant !== imageSrc) variants.push(jpgVariant)
        if (pngVariant !== imageSrc) variants.push(pngVariant)
      }
      // Autres formats : on garde juste l'original
    } else {
      // Pas d'extension, essayer avec toutes les extensions possibles
      variants.push(imageSrc) // Original sans extension en premier
      variants.push(imageSrc + '.webp' + queryString)
      variants.push(imageSrc + '.jpeg' + queryString)
      variants.push(imageSrc + '.jpg' + queryString)
      variants.push(imageSrc + '.png' + queryString)
    }
    
    // Si des paramètres existent (ex: ?w=960), ajouter des variantes sans query en fallback
    if (queryString) {
      const variantsWithoutQuery = variants.map((variant) => variant.split('?')[0])
      variants.push(...variantsWithoutQuery)
    }

    // Supprimer les doublons tout en préservant l'ordre
    return [...new Set(variants)]
  }

  // Initialiser avec la première variante (WebP si disponible)
  // Le fallback gérera automatiquement les autres variantes si nécessaire
  useEffect(() => {
    // CRITIQUE : Utiliser safeImage pour normaliser src et éviter les boucles infinies
    const normalizedSrc = safeImage(src)
    
    // CRITIQUE : Éviter les mises à jour inutiles si src n'a pas vraiment changé
    // Comparer avec la valeur précédente stockée dans le ref
    if (normalizedSrc === normalizedSrcRef.current) {
      return // Pas de changement, éviter le re-render
    }
    
    // Mettre à jour la référence
    normalizedSrcRef.current = normalizedSrc
    
    if (normalizedSrc) {
      retryCountRef.current = 0
      const variants = getImageVariants(normalizedSrc)
      const firstVariant = variants[0] || normalizedSrc
      // Ne mettre à jour que si vraiment différent pour éviter les boucles
      if (optimizedSrc !== firstVariant && optimizedSrc !== normalizedSrc) {
        setOptimizedSrc(firstVariant)
        setIsLoaded(false)
        setHasError(false)
      }
    } else {
      // Si src est null, réinitialiser l'état UNIQUEMENT si nécessaire
      // Éviter les mises à jour inutiles qui causent des boucles
      // CRITIQUE : Ne mettre à jour que si l'état actuel n'est pas déjà correct
      if (optimizedSrc !== null || !hasError) {
        setOptimizedSrc(null)
        setIsLoaded(false)
        setHasError(true) // Afficher le placeholder si pas d'image
      }
    }
    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]) // optimizedSrc et hasError sont intentionnellement exclus pour éviter les boucles infinies

  // Réessayer quand l'élément redevient visible après un échec ou un abort (ex. swipe rapide puis retour)
  useEffect(() => {
    if (!hasError || !normalizedSrcRef.current) return
    const el = imgRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries[0]?.isIntersecting) return
        const variants = getImageVariants(normalizedSrcRef.current)
        const first = variants[0]
        if (first) {
          setHasError(false)
          setIsLoaded(false)
          setOptimizedSrc(first)
        }
        observer.disconnect()
        retryOnVisibleObserverRef.current = null
      },
      { rootMargin: '50px', threshold: 0.01 }
    )
    retryOnVisibleObserverRef.current = observer
    observer.observe(el)
    return () => {
      observer.disconnect()
      retryOnVisibleObserverRef.current = null
    }
  }, [hasError])

  useEffect(() => {
    // Nettoyer l'observer précédent s'il existe
    if (observerRef.current) {
      observerRef.current.disconnect()
    }

    const currentImgRef = imgRef.current
    if (!currentImgRef) return

    // CRITIQUE PWA : Détecter si on est en mode PWA (standalone)
    const isPWA = window.matchMedia('(display-mode: standalone)').matches || 
                  window.navigator.standalone || 
                  document.referrer.includes('android-app://')

    // CRITIQUE PWA : En mode PWA, charger les images immédiatement sans lazy loading
    // pour éviter les problèmes de chargement
    if (isPWA) {
      setIsInView(true)
      return
    }

    // Vérifier si IntersectionObserver est disponible
    if (typeof IntersectionObserver === 'undefined') {
      // Fallback : charger immédiatement si IntersectionObserver n'est pas disponible
      setIsInView(true)
      return
    }

    // AUDIT 2025 : Optimisation lazy loading - précharger plus tôt pour meilleure fluidité
    // Détecter la connexion pour adapter le rootMargin
    const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection
    const isSlowConnection = connection && (connection.effectiveType === 'slow-2g' || connection.effectiveType === '2g')
    
    // rootMargin adaptatif selon la connexion :
    // - Connexion rapide : 200px (précharger tôt pour fluidité maximale)
    // - Connexion lente : 50px (économiser la bande passante)
    const rootMargin = isSlowConnection ? '50px' : '200px'
    
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsInView(true)
            observer.disconnect()
            observerRef.current = null
          }
        })
      },
      {
        rootMargin, // Précharger plus tôt pour connexions rapides
        threshold: 0.01,
      }
    )

    observerRef.current = observer
    observer.observe(currentImgRef)

    // CRITIQUE PWA : Timeout de sécurité pour charger l'image même si l'observer ne se déclenche pas
    // Cela garantit que les images se chargent même en PWA avec des problèmes d'observer
    const safetyTimeout = setTimeout(() => {
      if (!isInView) {
        setIsInView(true)
        if (observerRef.current) {
          observerRef.current.disconnect()
          observerRef.current = null
        }
      }
    }, 500) // Charger après 500ms maximum même si l'observer ne se déclenche pas

    return () => {
      clearTimeout(safetyTimeout)
      if (observerRef.current && currentImgRef) {
        try {
          observerRef.current.unobserve(currentImgRef)
        } catch {
          // Ignorer si l'élément n'est plus observé
        }
        observerRef.current.disconnect()
        observerRef.current = null
      }
    }
  }, [isInView])

  const handleLoad = () => {
    setIsLoaded(true)
    if (onLoad) onLoad()
  }

  const handleError = () => {
    setHasError(true)
    if (onError) onError()
  }

  // CRITIQUE : Utiliser safeImage pour normaliser src et éviter les problèmes avec null/undefined
  const normalizedSrc = safeImage(src)
  
  if (!normalizedSrc) {
    return (
      <div className={`lazy-image-placeholder ${className}`} ref={imgRef}>
        <span>{placeholder}</span>
      </div>
    )
  }

  // Calculer le style pour prévenir le layout shift
  const containerStyle = {}
  if (width) containerStyle.width = width
  if (height) containerStyle.height = height
  if (aspectRatio) containerStyle.aspectRatio = aspectRatio
  if (!aspectRatio && width && height) {
    containerStyle.aspectRatio = `${width} / ${height}`
  }

  return (
    <div 
      className={`lazy-image-container ${className}`} 
      ref={imgRef}
      style={containerStyle}
    >
      {!normalizedSrc && (
        <div className="lazy-image-placeholder" style={containerStyle}>
          <span>{placeholder}</span>
        </div>
      )}
      {normalizedSrc && !isLoaded && !hasError && (
        <div className="lazy-image-placeholder" style={containerStyle}>
          <span>{placeholder}</span>
          <div className="lazy-image-skeleton" />
        </div>
      )}
      {hasError && (
        <div className="lazy-image-placeholder" style={containerStyle}>
          <span>{placeholder}</span>
        </div>
      )}
      {isInView && optimizedSrc && !hasError && (
        <img
          src={optimizedSrc}
          srcSet={srcSet || undefined} // Utiliser srcset si fourni
          sizes={sizes || (width ? `${width}px` : '100vw')} // Sizes par défaut ou personnalisé
          alt={alt}
          className={`lazy-image ${isLoaded ? 'loaded' : ''}`}
          onClick={onClick}
          onLoad={handleLoad}
          loading={isPWA ? 'eager' : 'lazy'} // CRITIQUE PWA : Charger immédiatement en PWA
          decoding="async"
          fetchpriority={isPWA ? 'high' : 'auto'} // CRITIQUE PWA : Priorité haute en PWA
          style={{
            ...style,
            aspectRatio: aspectRatio || (width && height ? `${width} / ${height}` : undefined),
            // Corriger l'orientation EXIF à l'affichage
            imageOrientation: 'from-image',
            // S'assurer que l'image ne se déforme pas
            objectFit: 'cover',
            objectPosition: 'center'
          }}
          onError={(e) => {
            // CRITIQUE : Empêcher TOUTE propagation de l'erreur pour éviter les 404 dans la console
            try {
              e.preventDefault()
              e.stopPropagation()
              e.stopImmediatePropagation()
              
              // Empêcher l'erreur d'être loggée - désactiver tous les gestionnaires
              if (e.target) {
                e.target.onerror = null
              }
            } catch {
              // Ignorer les erreurs de prévention
            }
            
            // Ne pas logger l'erreur dans la console - c'est normal qu'une variante échoue
            const variants = getImageVariants(normalizedSrc)
            const currentIndex = variants.indexOf(optimizedSrc)
            
            if (currentIndex < variants.length - 1) {
              // Essayer la variante suivante silencieusement
              const nextVariant = variants[currentIndex + 1]
              // Réinitialiser l'état de chargement pour réessayer
              setIsLoaded(false)
              setHasError(false) // Réinitialiser l'erreur pour permettre un nouvel essai
              setOptimizedSrc(nextVariant)
            } else {
              // Toutes les variantes ont été essayées : un retry unique après délai (réseau lent/transitoire)
              if (retryCountRef.current < 1) {
                retryCountRef.current = 1
                const firstVariant = variants[0]
                if (retryTimeoutRef.current) clearTimeout(retryTimeoutRef.current)
                retryTimeoutRef.current = setTimeout(() => {
                  retryTimeoutRef.current = null
                  setHasError(false)
                  setIsLoaded(false)
                  setOptimizedSrc(firstVariant)
                }, 1500)
              } else {
                handleError()
              }
            }
            
            // Retourner false pour empêcher l'erreur de remonter
            return false
          }}
          width={width}
          height={height}
        />
      )}
    </div>
  )
}

