import { useState, useRef, useEffect } from 'react'
import './Tooltip.scss'

/**
 * Composant Tooltip réutilisable et accessible
 * Affiche une info-bulle contextuelle au survol ou au focus
 */
export default function Tooltip({ 
  children, 
  content, 
  position = 'top', // 'top' | 'bottom' | 'left' | 'right'
  delay = 200, // Délai avant affichage (ms)
  disabled = false,
  className = '',
}) {
  const [isVisible, setIsVisible] = useState(false)
  const [tooltipPosition, setTooltipPosition] = useState(position)
  const timeoutRef = useRef(null)
  const tooltipRef = useRef(null)
  const wrapperRef = useRef(null)

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  // Ajuster la position du tooltip si nécessaire (sync state from layout)
  useEffect(() => {
    if (!isVisible || !tooltipRef.current || !wrapperRef.current) return
    const tooltip = tooltipRef.current
    const wrapper = wrapperRef.current
    const rect = wrapper.getBoundingClientRect()
    const tooltipRect = tooltip.getBoundingClientRect()
    const viewportWidth = window.innerWidth
    const viewportHeight = window.innerHeight
    let nextPosition = position
    if (position === 'top' && rect.top - tooltipRect.height < 0) nextPosition = 'bottom'
    else if (position === 'bottom' && rect.bottom + tooltipRect.height > viewportHeight) nextPosition = 'top'
    else if (position === 'left' && rect.left - tooltipRect.width < 0) nextPosition = 'right'
    else if (position === 'right' && rect.right + tooltipRect.width > viewportWidth) nextPosition = 'left'
    // eslint-disable-next-line react-hooks/set-state-in-effect -- dérivation position depuis layout/viewport
    setTooltipPosition(nextPosition)
  }, [isVisible, position])

  const showTooltip = () => {
    if (disabled) return
    timeoutRef.current = setTimeout(() => {
      setIsVisible(true)
    }, delay)
  }

  const hideTooltip = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current)
    }
    setIsVisible(false)
  }

  if (!content || disabled) {
    return <>{children}</>
  }

  return (
    <span
      ref={wrapperRef}
      className={`tooltip-wrapper ${className}`}
      onMouseEnter={showTooltip}
      onMouseLeave={hideTooltip}
      onFocus={showTooltip}
      onBlur={hideTooltip}
    >
      {children}
      {isVisible && (
        <span
          ref={tooltipRef}
          className={`tooltip tooltip-${tooltipPosition}`}
          role="tooltip"
          aria-live="polite"
        >
          {content}
        </span>
      )}
    </span>
  )
}

