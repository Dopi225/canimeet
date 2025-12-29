import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'

/**
 * Hook pour gérer les rappels de balade planifiée
 * 
 * Justification produit : Réduire l'oubli des balades prévues avec rappels contextuels
 * 
 * Fonctionnalités :
 * - Toast automatique 15 min avant balade planifiée (si app ouverte)
 * - Badge de notification visuel si balade <2h
 * - Rappel si balade imminente (<30min)
 */
export function useWalkReminder() {
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const reminderShownRef = useRef(false)
  const checkIntervalRef = useRef(null)

  // Query pour le statut de balade actuel
  const { data: walkStatusData } = useQuery({
    queryKey: ['walk-status', 'my', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkStatusApi.getMyStatus(activePetId)
    },
    enabled: !!user && !!activePetId,
    staleTime: 0,
    refetchInterval: 60000, // Refetch toutes les minutes pour rappels précis
    refetchOnWindowFocus: true,
  })

  const currentStatus = walkStatusData?.data || null

  useEffect(() => {
    if (!currentStatus || currentStatus.status !== 'planned' || !currentStatus.planned_walk_time) {
      reminderShownRef.current = false
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current)
        checkIntervalRef.current = null
      }
      return
    }

    const checkReminder = () => {
      const now = new Date()
      const plannedTime = new Date(currentStatus.planned_walk_time)
      const diff = plannedTime - now

      // Ne pas afficher si la balade est passée
      if (diff <= 0) {
        reminderShownRef.current = false
        if (checkIntervalRef.current) {
          clearInterval(checkIntervalRef.current)
          checkIntervalRef.current = null
        }
        return
      }

      const minutesUntilWalk = Math.floor(diff / 60000)

      // Rappel 15 minutes avant
      if (minutesUntilWalk <= 15 && minutesUntilWalk > 14 && !reminderShownRef.current) {
        reminderShownRef.current = true
        const timeStr = plannedTime.toLocaleTimeString('fr-FR', { 
          hour: '2-digit', 
          minute: '2-digit' 
        })
        
        toast(
          () => (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ fontWeight: 600, fontSize: '1rem' }}>
                ⏰ Votre balade commence dans 15 minutes !
              </div>
              <div style={{ fontSize: '0.875rem', color: '#666' }}>
                Prévue à {timeStr}
                {currentStatus.planned_location_name && ` - ${currentStatus.planned_location_name}`}
              </div>
            </div>
          ),
          {
            duration: 10000,
            icon: '📅',
            position: 'top-center',
          }
        )
        
        logger.info('[useWalkReminder] Rappel 15min affiché', {
          plannedTime: currentStatus.planned_walk_time,
          location: currentStatus.planned_location_name
        })
      }

      // Rappel si balade imminente (<5 min) et pas encore rappelé
      if (minutesUntilWalk <= 5 && minutesUntilWalk > 0 && !reminderShownRef.current) {
        reminderShownRef.current = true
        toast(
          `🚶 Votre balade commence dans ${minutesUntilWalk} minute${minutesUntilWalk > 1 ? 's' : ''} !`,
          {
            duration: 8000,
            icon: '⏰',
            position: 'top-center',
          }
        )
      }
    }

    // Vérifier immédiatement
    checkReminder()

    // Vérifier toutes les minutes
    checkIntervalRef.current = setInterval(checkReminder, 60000)

    return () => {
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current)
        checkIntervalRef.current = null
      }
    }
  }, [currentStatus])

  // Retourner si une balade est imminente (<2h) pour affichage de badge
  const isImminent = (() => {
    if (!currentStatus || currentStatus.status !== 'planned' || !currentStatus.planned_walk_time) {
      return false
    }
    const now = new Date()
    const plannedTime = new Date(currentStatus.planned_walk_time)
    const diff = plannedTime - now
    return diff > 0 && diff <= 2 * 60 * 60000 // 2 heures
  })()

  return {
    isImminent,
    currentStatus,
  }
}

