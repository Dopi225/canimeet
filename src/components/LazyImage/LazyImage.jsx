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
  width,
  height,
  aspectRatio
}) {
  const [isLoaded, setIsLoaded] = useState(false)
  const [hasError, setHasError] = useState(false)
  const [isInView, setIsInView] = useState(false)
  const imgRef = useRef(null)

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setIsInView(true)
            observer.disconnect()
          }
        })
      },
      {
        rootMargin: '50px', // Commencer le chargement 50px avant que l'image soit visible
        threshold: 0.01,
      }
    )

    if (imgRef.current) {
      observer.observe(imgRef.current)
    }

    return () => {
      if (imgRef.current) {
        observer.unobserve(imgRef.current)
      }
      observer.disconnect()
    }
  }, [])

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
      {!isLoaded && !hasError && (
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
      {isInView && (
        <img
          src={src}
          alt={alt}
          className={`lazy-image ${isLoaded ? 'loaded' : ''}`}
          onLoad={handleLoad}
          onError={handleError}
          loading="lazy"
          decoding="async"
          width={width}
          height={height}
          style={{ aspectRatio: aspectRatio || (width && height ? `${width} / ${height}` : undefined) }}
        />
      )}
    </div>
  )
}

