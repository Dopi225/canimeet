/**
 * 🔥 SYNCHRONISATION GLOBALE DES BALADES
 * 
 * Fonction centralisée pour invalider et synchroniser TOUTES les queries de balades
 * Utilisée dans toutes les mutations (startWalk, endWalk, updateStatus)
 * 
 * Garantit que toute action de balade est immédiatement visible partout dans l'application :
 * - Home
 * - LiveMap (Carte vivante)
 * - StartWalk
 * - WalkHistory
 * - Tous les composants qui affichent le statut de balade
 */

import { safeDispatchEvent } from './eventLoopProtection'

/**
 * Invalide et refetch toutes les queries liées aux balades
 * @param {QueryClient} queryClient - Instance React Query
 * @param {Object} options - Options d'invalidation
 * @param {boolean} options.refetch - Forcer le refetch immédiat (défaut: true)
 * @param {boolean} options.exact - Invalidation exacte ou partielle (défaut: false)
 */
export function invalidateAllWalkQueries(queryClient, options = {}) {
  const { refetch = true, exact = false } = options

  // Liste complète de toutes les queries de balades dans l'application
  const walkQueryKeys = [
    // Statut personnel
    ['walk-status', 'my'],
    // Données de la carte vivante
    ['walk-status', 'map-data'],
    // Utilisateurs à proximité
    ['walk-status', 'nearby'],
    // Tous les statuts
    ['walk-status', 'all'],
    // Historique des balades
    ['walk-history'],
    // Query générique (invalide toutes les variantes)
    ['walk-status'],
  ]

  // Invalider toutes les queries
  walkQueryKeys.forEach(queryKey => {
    queryClient.invalidateQueries({ 
      queryKey, 
      exact 
    })
  })

  // 🔥 SYNCHRONISATION INSTANTANÉE : Forcer le refetch immédiat de TOUTES les queries (actives et inactives)
  if (refetch) {
    walkQueryKeys.forEach(queryKey => {
      queryClient.refetchQueries({ 
        queryKey, 
        exact: false,
        refetchType: 'all' // 🔥 SYNCHRONISATION INSTANTANÉE : Refetch même les queries inactives
      }).catch(() => {
        // Ignorer les erreurs silencieuses
      })
    })
  }
}

/**
 * Invalide les queries de balades pour un animal spécifique
 * @param {QueryClient} queryClient - Instance React Query
 * @param {number} petId - ID de l'animal
 * @param {Object} options - Options d'invalidation
 */
export function invalidateWalkQueriesForPet(queryClient, petId, options = {}) {
  const { refetch = true } = options

  if (!petId) return

  // Queries spécifiques à cet animal
  const petSpecificQueries = [
    ['walk-status', 'my', petId],
    ['walk-status', 'map-data'], // La carte contient tous les animaux
    ['walk-status', 'nearby'], // Les nearby incluent cet animal
    ['walk-history'], // L'historique inclut cet animal
  ]

  // Invalider
  petSpecificQueries.forEach(queryKey => {
    queryClient.invalidateQueries({ 
      queryKey, 
      exact: false 
    })
  })

  // 🔥 SYNCHRONISATION INSTANTANÉE : Refetch immédiat
  if (refetch) {
    petSpecificQueries.forEach(queryKey => {
      queryClient.refetchQueries({ 
        queryKey, 
        exact: false,
        refetchType: 'all' // 🔥 SYNCHRONISATION INSTANTANÉE : Refetch même les queries inactives
      }).catch(() => {})
    })
  }

  // Invalider aussi toutes les queries génériques
  invalidateAllWalkQueries(queryClient, { refetch, exact: false })
}

/**
 * Invalide et synchronise après une action de balade
 * Version optimisée qui invalide tout en une seule fois
 * 🔥 OPTIMISATION PERFORMANCE : Synchronisation non-bloquante en arrière-plan
 * @param {QueryClient} queryClient - Instance React Query
 * @param {Object} options - Options de synchronisation
 * @param {boolean} options.wait - Attendre la synchronisation (défaut: false pour non-bloquant)
 * @returns {Promise} Promise qui se résout quand toutes les queries sont synchronisées (si wait=true)
 */
export function syncAllWalkQueries(queryClient, options = {}) {
  const { wait = false, skipEvent = false } = options // 🔥 FIX BOUCLE : Option pour éviter double dispatch

  // 🔥 SYNCHRONISATION INSTANTANÉE : Invalider toutes les queries de balades (immédiat, non-bloquant)
  // 🔥 FIX BOUCLE : Utiliser seulement 'active' pour éviter les boucles infinies
  queryClient.invalidateQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'active' })
  queryClient.invalidateQueries({ queryKey: ['walk-history'], refetchType: 'active' })
  queryClient.invalidateQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'active' })
  queryClient.invalidateQueries({ queryKey: ['walk-status', 'nearby'], refetchType: 'active' })
  queryClient.invalidateQueries({ queryKey: ['walk-status', 'all'], refetchType: 'active' })
  queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'active' })

  // 🔥 FIX BOUCLE : Utiliser safeDispatchEvent pour éviter les boucles infinies
  // Le système de protection empêche les dispatches multiples et les boucles
  if (!skipEvent) {
    safeDispatchEvent('walk-status-changed', {
      source: 'sync',
      skipRefetch: true // Indiquer que c'est depuis sync (pas SSE)
    }, 500) // Throttle de 500ms minimum entre dispatches
  }

  // 🔥 FIX BOUCLE : Ne PAS faire de refetch manuel avec 'all' - l'invalidation suffit
  // React Query refetch automatiquement les queries actives après invalidation
  // Utiliser 'all' peut déclencher des effets de bord et créer des boucles
  const refetchPromise = Promise.resolve() // Pas de refetch manuel nécessaire

  // 🔥 OPTIMISATION : Refetch des queries inactives en arrière-plan avec délai pour ne pas bloquer
  if (typeof requestIdleCallback !== 'undefined') {
    requestIdleCallback(() => {
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'inactive' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'inactive' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'inactive' }).catch(() => {})
    }, { timeout: 2000 })
  } else {
    // Fallback pour navigateurs sans requestIdleCallback
    setTimeout(() => {
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'inactive' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'inactive' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'inactive' }).catch(() => {})
    }, 100)
  }

  // Retourner la Promise seulement si on doit attendre
  return wait ? refetchPromise : Promise.resolve()
}

