import { useEffect, useCallback } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { safeAddEventListener } from '@/utils/eventLoopProtection'
import logger from '@/lib/logger'

/**
 * 🔥 HOOK SYNCHRONISATION INSTANTANÉE - PRODUIT RÉFLEXE
 * 
 * OBJECTIF : Garantir que TOUTE action utilisateur est visible PARTOUT immédiatement
 * 
 * FONCTIONNALITÉS :
 * - Écoute des événements personnalisés (walk-status, match, like, activity, message)
 * - Invalidation immédiate et ciblée des queries concernées
 * - Propagation cross-page instantanée
 * - Polling intelligent pour données temps réel (10s)
 * 
 * RÉSULTAT : Perception de temps réel absolu, zéro décalage
 */
export const useInstantSync = () => {
  const queryClient = useQueryClient()

  // 🔥 INSTANTANÉ : Invalidation ciblée des queries critiques
  const invalidateCriticalQueries = useCallback(() => {
    const criticalQueries = [
      'walk-status',  // Statuts de balade
      'matches',      // Matches
      'likes',        // Likes
      'pets',         // Animaux
      'activities',   // Activités
      'notifications', // Notifications
      'chat',         // Messages
    ]

    criticalQueries.forEach(queryKey => {
      queryClient.invalidateQueries({
        queryKey: [queryKey],
        refetchType: 'active', // Refetch seulement les queries actives
        exact: false // Invalider toutes les variations de la query
      })
    })

    logger.debug('[useInstantSync] Queries critiques invalidées')
  }, [queryClient])

  // 🔥 INSTANTANÉ : Écouter les événements personnalisés pour synchronisation
  useEffect(() => {
    // Événement : Changement de statut de balade
    const handleWalkStatusChange = (event) => {
      logger.debug('[useInstantSync] 🚶 Changement statut balade:', event.detail)
      // 🔥 FIX BOUCLE : Utiliser 'active' uniquement pour éviter les boucles infinies
      // Le système de protection garantit qu'on ne traite pas le même événement deux fois
      queryClient.invalidateQueries({
        queryKey: ['walk-status'],
        refetchType: 'active', // 🔥 FIX BOUCLE : 'active' uniquement pour éviter les boucles
        exact: false
      })
      // Invalider aussi les activités (peuvent afficher les statuts)
      queryClient.invalidateQueries({
        queryKey: ['activities'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Nouveau match créé
    const handleMatchCreated = (event) => {
      logger.debug('[useInstantSync] 💕 Nouveau match:', event.detail)
      // Invalider uniquement les queries actives pour éviter les refetchs inutiles
      queryClient.invalidateQueries({
        queryKey: ['matches'],
        refetchType: 'active',
        exact: false
      })
      queryClient.invalidateQueries({
        queryKey: ['likes'],
        refetchType: 'active',
        exact: false
      })
      // Invalider aussi les notifications
      queryClient.invalidateQueries({
        queryKey: ['notifications'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Action like/dislike
    const handleLikeAction = (event) => {
      logger.debug('[useInstantSync] 👍 Action like:', event.detail)
      // Garder une invalidation ciblée et limitée aux queries actives
      queryClient.invalidateQueries({
        queryKey: ['likes'],
        refetchType: 'active',
        exact: false
      })
      queryClient.invalidateQueries({
        queryKey: ['matches'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Activité créée/modifiée
    const handleActivityChange = (event) => {
      logger.debug('[useInstantSync] 📍 Changement activité:', event.detail)
      queryClient.invalidateQueries({
        queryKey: ['activities'],
        refetchType: 'active',
        exact: false
      })
      // Invalider aussi les statuts (activités liées aux balades)
      queryClient.invalidateQueries({
        queryKey: ['walk-status'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Nouveau message
    const handleNewMessage = (event) => {
      logger.debug('[useInstantSync] 💬 Nouveau message:', event.detail)
      const { conversationId } = event.detail || {}
      
      // 🔥 FIX CRITIQUE : Invalider les messages (queryKey est ['messages', conversationId, conversationType])
      queryClient.invalidateQueries({
        queryKey: ['messages'],
        refetchType: 'active', // Refetch seulement les conversations actives
        exact: false
      })
      
      // 🔥 FIX CRITIQUE : Si conversationId fourni, refetch immédiatement cette conversation
      if (conversationId) {
        const conversationTypes = ['match', 'activity']
        Promise.all(
          conversationTypes.map((conversationType) => {
            const queryKey = ['messages', conversationId, conversationType]
            return queryClient.refetchQueries({ queryKey }).catch(() => {})
          })
        ).catch(() => {})
      }
      
      // Invalider aussi les conversations et notifications
      queryClient.invalidateQueries({
        queryKey: ['conversations'],
        refetchType: 'active',
        exact: false
      })
      queryClient.invalidateQueries({
        queryKey: ['notifications'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Profil modifié
    const handleProfileChange = (event) => {
      logger.debug('[useInstantSync] 👤 Changement profil:', event.detail)
      queryClient.invalidateQueries({
        queryKey: ['profile'],
        refetchType: 'active',
        exact: false
      })
      queryClient.invalidateQueries({
        queryKey: ['user'],
        refetchType: 'active',
        exact: false
      })
    }

    // Événement : Pet modifié
    const handlePetChange = (event) => {
      logger.debug('[useInstantSync] 🐾 Changement pet:', event.detail)
      queryClient.invalidateQueries({
        queryKey: ['pets'],
        refetchType: 'active',
        exact: false
      })
      queryClient.invalidateQueries({
        queryKey: ['pet'],
        refetchType: 'active',
        exact: false
      })
      // Invalider aussi le matching (les pets peuvent affecter les résultats)
      queryClient.invalidateQueries({
        queryKey: ['matching'],
        refetchType: 'active',
        exact: false
      })
    }

    // 🔥 FIX BOUCLE : Utiliser safeAddEventListener pour walk-status-changed pour éviter les boucles
    // Les autres événements peuvent utiliser addEventListener normal car ils ne créent pas de boucles
    const cleanupWalkStatus = safeAddEventListener('walk-status-changed', handleWalkStatusChange, 2000)
    
    window.addEventListener('match-created', handleMatchCreated)
    window.addEventListener('like-action', handleLikeAction)
    window.addEventListener('activity-changed', handleActivityChange)
    window.addEventListener('new-message', handleNewMessage)
    window.addEventListener('profile-changed', handleProfileChange)
    window.addEventListener('pet-changed', handlePetChange)

    return () => {
      cleanupWalkStatus()
      window.removeEventListener('match-created', handleMatchCreated)
      window.removeEventListener('like-action', handleLikeAction)
      window.removeEventListener('activity-changed', handleActivityChange)
      window.removeEventListener('new-message', handleNewMessage)
      window.removeEventListener('profile-changed', handleProfileChange)
      window.removeEventListener('pet-changed', handlePetChange)
    }
  }, [queryClient])

  // 🔥 INSTANTANÉ : Polling intelligent pour données temps réel (10s)
  useEffect(() => {
    let cancelled = false
    let timeoutId = null
    const pollIntervalMs = 10000
    const scheduleLowPriority = (work) => {
      if (typeof window.requestIdleCallback === 'function') {
        window.requestIdleCallback(() => {
          if (!cancelled) work()
        }, { timeout: 1200 })
      } else {
        setTimeout(() => {
          if (!cancelled) work()
        }, 0)
      }
    }

    const tick = () => {
      if (cancelled) return
      if (document.visibilityState === 'hidden') return
      if (window.__realtimeConnected) return
      if (!navigator.onLine) return

      // Invalider les données temps réel pour refetch automatique
      const realtimeQueries = [
        'walk-status',   // Statuts de balade (qui est en balade maintenant)
        'notifications', // Notifications non lues
      ]

      realtimeQueries.forEach((queryKey) => {
        scheduleLowPriority(() => {
          queryClient.invalidateQueries({
            queryKey: [queryKey],
            refetchType: 'active', // Seulement les queries actives
            exact: false
          })
        })
      })

      logger.debug('[useInstantSync] ⏱️ Polling temps réel (10s)')
    }

    const loop = () => {
      tick()
      if (!cancelled) timeoutId = setTimeout(loop, pollIntervalMs)
    }

    timeoutId = setTimeout(loop, pollIntervalMs)

    return () => {
      cancelled = true
      if (timeoutId) clearTimeout(timeoutId)
    }
  }, [queryClient])

  return {
    invalidateCriticalQueries
  }
}

export default useInstantSync
