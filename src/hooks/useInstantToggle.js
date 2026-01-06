import { useState, useCallback } from 'react'
import { useInstantFeedback } from './useInstantFeedback'

/**
 * ⚡ HOOK TOGGLE INSTANTANÉ
 * 
 * Pour les switches/toggles qui doivent réagir instantanément
 * - Feedback haptique immédiat
 * - Changement d'état local instantané
 * - Optimistic UI par défaut
 */
export function useInstantToggle(options = {}) {
  const {
    initialValue = false, 
    onChange,
    hapticFeedback = true,
  } = options

  const [value, setValue] = useState(initialValue)
  const [isPending, setIsPending] = useState(false)

  const { executeWithFeedback } = useInstantFeedback({
    hapticFeedback,
  })

  const toggle = useCallback(async () => {
    const newValue = !value
    
    // 1. Réaction immédiate (< 50ms)
    setValue(newValue)
    setIsPending(true)

    try {
      // 2. Exécuter avec feedback
      if (onChange) {
        await executeWithFeedback(() => onChange(newValue))
      }
    } catch (error) {
      // Rollback en cas d'erreur
      setValue(value)
      throw error
    } finally {
      setIsPending(false)
    }
  }, [value, onChange, executeWithFeedback])

  return {
    value,
    toggle,
    isPending,
  }
}

