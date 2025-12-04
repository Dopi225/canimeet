import { useState, useRef, useEffect } from 'react'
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
  const [optimizedSrc, setOptimizedSrc] = useState(src || null)
  const imgRef = useRef(null)
  const observerRef = useRef(null)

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
    
    // Supprimer les doublons tout en préservant l'ordre
    return [...new Set(variants)]
  }

  // Initialiser avec la première variante (WebP si disponible)
  // Le fallback gérera automatiquement les autres variantes si nécessaire
  useEffect(() => {
    if (src) {
      const variants = getImageVariants(src)
      const firstVariant = variants[0] || src
      if (optimizedSrc !== firstVariant) {
        // Utiliser requestAnimationFrame pour éviter les cascading renders
        requestAnimationFrame(() => {
          setOptimizedSrc(firstVariant)
          setIsLoaded(false)
          setHasError(false)
        })
      }
    } else {
      // Si src est null/undefined, réinitialiser l'état
      setOptimizedSrc(null)
      setIsLoaded(false)
      setHasError(true) // Afficher le placeholder si pas d'image
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src]) // optimizedSrc est intentionnellement exclu pour éviter les boucles infinies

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
        rootMargin: '50px', // Commencer le chargement 50px avant que l'image soit visible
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

  if (!src) {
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
      {!src && (
        <div className="lazy-image-placeholder" style={containerStyle}>
          <span>{placeholder}</span>
        </div>
      )}
      {src && !isLoaded && !hasError && (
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
            const variants = getImageVariants(src)
            const currentIndex = variants.indexOf(optimizedSrc)
            
            if (currentIndex < variants.length - 1) {
              // Essayer la variante suivante silencieusement
              const nextVariant = variants[currentIndex + 1]
              // Réinitialiser l'état de chargement pour réessayer
              setIsLoaded(false)
              setHasError(false) // Réinitialiser l'erreur pour permettre un nouvel essai
              setOptimizedSrc(nextVariant)
            } else {
              // Toutes les variantes ont été essayées, afficher le placeholder
              // Mais ne pas logger dans la console - c'est normal si l'image n'existe vraiment pas
              handleError()
            }
            
            // Retourner false pour empêcher l'erreur de remonter
            return false
          }}
          width={width}
          height={height}
          style={{
            ...style,
            aspectRatio: aspectRatio || (width && height ? `${width} / ${height}` : undefined)
          }}
        />
      )}
    </div>
  )
}

