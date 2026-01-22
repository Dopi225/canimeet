import { useState, useRef, useEffect } from 'react'
import './InstantButton.scss'

/**
 * ⚡ BOUTON INSTANTANÉ
 * 
 * Garantit une réaction visuelle < 50ms au clic
 * - Feedback immédiat
 * - État pending visible
 * - Haptic feedback (mobile)
 * - Transitions fluides
 */
export default function InstantButton({
  children,
  onClick,
  disabled = false,
  pending = false,
  variant = 'primary',
  size = 'medium',
  className = '',
  ...props
}) {
  const [isClicked, setIsClicked] = useState(false) 
  const [isPending, setIsPending] = useState(pending)
  const timeoutRef = useRef(null)
  const clickTimeRef = useRef(null)

  useEffect(() => {
    setIsPending(pending)
  }, [pending])

  const handleClick = async (e) => {
    // 1. Feedback immédiat (< 50ms)
    clickTimeRef.current = Date.now()
    setIsClicked(true)
    setIsPending(true)

    // Haptic feedback immédiat (mobile)
    if ('vibrate' in navigator) {
      navigator.vibrate(10) // Vibration très courte
    }

    // 2. Exécuter l'action
    try {
      if (onClick) {
        await onClick(e)
      }
    } catch (error) {
      // Erreur : feedback haptique différent
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
      throw error
    } finally {
      // 3. Réinitialiser après animation
      const elapsed = Date.now() - clickTimeRef.current
      const delay = Math.max(0, 150 - elapsed) // Animation 150ms minimum

      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }

      timeoutRef.current = setTimeout(() => {
        setIsClicked(false)
        setIsPending(false)
      }, delay)
    }
  }

  useEffect(() => {
    return () => {
      if (timeoutRef.current) {
        clearTimeout(timeoutRef.current)
      }
    }
  }, [])

  const buttonClasses = [
    'instant-button',
    `instant-button--${variant}`,
    `instant-button--${size}`,
    isClicked && 'instant-button--clicked',
    isPending && 'instant-button--pending',
    disabled && 'instant-button--disabled',
    className,
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <button
      className={buttonClasses}
      onClick={handleClick}
      disabled={disabled || isPending}
      aria-busy={isPending}
      {...props}
    >
      <span className="instant-button__content">
        {isPending ? (
          <>
            <span className="instant-button__spinner"></span>
            <span className="instant-button__text">{children}</span>
          </>
        ) : (
          <span className="instant-button__text">{children}</span>
        )}
      </span>
    </button>
  )
}

