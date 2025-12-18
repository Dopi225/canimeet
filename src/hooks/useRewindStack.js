import { useCallback, useEffect, useMemo, useState } from 'react'
import { useActivePetStore } from '@/store/activePetStore'

/**
 * Rewind (Premium) — pile de profils "passés" dans la session
 *
 * Objectif produit:
 * - Permettre de "revoir" un profil passé récemment, sans backend dédié et sans changement DB.
 *
 * Contraintes:
 * - Strictement non destructif
 * - Stockage session-only (sessionStorage), isolé par animal actif
 * - Best-effort (si sessionStorage indisponible, on dégrade silencieusement)
 */
export function useRewindStack({ maxSize = 20 } = {}) {
  const { activePetId } = useActivePetStore()

  const key = useMemo(
    () => `matching_rewind_stack_${activePetId || 'global'}`,
    [activePetId]
  )

  const load = useCallback(() => {
    try {
      const raw = sessionStorage.getItem(key)
      if (!raw) return []
      const parsed = JSON.parse(raw)
      return Array.isArray(parsed) ? parsed.filter(Boolean) : []
    } catch {
      return []
    }
  }, [key])

  const [stack, setStack] = useState(load)

  useEffect(() => {
    // Recharger quand l'animal actif change (isolation par profil)
    setStack(load())
  }, [load])

  useEffect(() => {
    try {
      sessionStorage.setItem(key, JSON.stringify(stack))
    } catch {
      // Ignore (quota / privacy mode)
    }
  }, [key, stack])

  const push = useCallback(
    (petId) => {
      if (!petId) return
      setStack((prev) => {
        const next = [petId, ...prev.filter((id) => id !== petId)]
        return next.slice(0, Math.max(1, maxSize))
      })
    },
    [maxSize]
  )

  const peek = useCallback(() => stack[0] ?? null, [stack])

  const pop = useCallback(() => {
    let popped = null
    setStack((prev) => {
      if (!prev.length) return prev
      popped = prev[0]
      return prev.slice(1)
    })
    return popped
  }, [])

  const clear = useCallback(() => setStack([]), [])

  return { key, stack, push, peek, pop, clear }
}


