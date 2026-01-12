import { useQueryClient } from '@tanstack/react-query'

/**
 * Hook personnalisé pour gérer la logique optimistic update lors du démarrage d'une balade
 * Centralise la logique partagée entre LiveMap, WalkQuickActions et QuickWalkButton
 * 
 * @param {Object} options
 * @param {Object} options.user - Utilisateur actuel
 * @param {Array} options.pets - Liste des animaux de l'utilisateur
 * @param {Object} options.bounds - Bounds de la carte (optionnel, pour LiveMap)
 * @param {number} options.zoom - Zoom de la carte (optionnel, pour LiveMap)
 * @returns {Function} Fonction pour effectuer l'optimistic update
 */
export function useOptimisticWalkStart({ user, pets, bounds = null, zoom = null }) {
  const queryClient = useQueryClient()

  /**
   * Effectue l'optimistic update pour le démarrage d'une balade
   * 
   * @param {number} petId - ID de l'animal
   * @returns {Object} Objet avec previousStatus et previousMapData pour rollback
   */
  const performOptimisticUpdate = async (petId) => {
    // 🔥 FIX #1 : Vérifier si une balade est déjà en cours AVANT la mutation (évite erreur 409)
    const currentStatus = queryClient.getQueryData(['walk-status', 'my', petId])
    if (currentStatus?.data?.status === 'walking_now') {
      // Annuler la mutation si une balade est déjà en cours
      throw new Error('Une balade est déjà en cours. Terminez-la d\'abord.')
    }

    // Annuler les queries en cours
    await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
    await queryClient.cancelQueries({ queryKey: ['walk-status', 'map-data'] })

    // Sauvegarder les données précédentes pour rollback
    const previousStatus = queryClient.getQueryData(['walk-status', 'my', petId])
    const previousMapData = queryClient.getQueryData(['walk-status', 'map-data'])

    // 🔥 FIX CRITIQUE #2 : Mise à jour optimiste du statut
    queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
      if (!oldData) {
        return {
          success: true,
          data: {
            status: 'walking_now',
            pet_id: petId,
            start_time: new Date().toISOString()
          }
        }
      }
      return {
        ...oldData,
        data: {
          ...oldData.data,
          status: 'walking_now',
          start_time: new Date().toISOString()
        }
      }
    })

    // 🔥 FIX CRITIQUE #2 : Ajouter l'utilisateur actuel dans le cache de la carte
    const currentUser = user
    const currentPet = pets?.find(p => p.id === petId)

    if (currentUser && currentPet) {
      // 🔥 FIX CRITIQUE : Mettre à jour TOUTES les variantes de map-data pour garantir la visibilité immédiate
      // Cela inclut toutes les query keys possibles (avec/sans bounds/zoom)
      const allMapDataQueries = queryClient.getQueryCache().findAll({ 
        queryKey: ['walk-status', 'map-data'],
        exact: false 
      })

      // Si aucune query n'existe, créer une query par défaut
      const mapDataQueryKeys = allMapDataQueries.length > 0
        ? allMapDataQueries.map(q => q.queryKey)
        : [['walk-status', 'map-data']]

      // Mettre à jour toutes les variantes de map-data
      mapDataQueryKeys.forEach(mapDataQueryKey => {
        queryClient.setQueryData(mapDataQueryKey, (oldData) => {
        if (!oldData) {
          // Si pas de données, créer une structure minimale
          return {
            success: true,
            data: {
              walking_now: [{
                id: `${currentUser.id}_${petId}`,
                user_id: currentUser.id,
                pet_id: petId,
                lat: null,
                lon: null,
                pet_name: currentPet.name,
                owner_name: `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim(),
                start_time: new Date().toISOString(),
                privacy_level: 'exact',
                _optimistic: true
              }],
              available_today: [],
              planned: []
            }
          }
        }

        const newWalkingNow = [...(oldData?.data?.walking_now || oldData?.walking_now || [])]
        const userAlreadyInList = newWalkingNow.some(
          item => item.user_id === currentUser.id && item.pet_id === petId
        )

        if (!userAlreadyInList) {
          newWalkingNow.unshift({
            id: `${currentUser.id}_${petId}`,
            user_id: currentUser.id,
            pet_id: petId,
            lat: null, // Sera mis à jour quand GPS disponible
            lon: null,
            pet_name: currentPet.name,
            owner_name: `${currentUser.first_name || ''} ${currentUser.last_name || ''}`.trim(),
            start_time: new Date().toISOString(),
            privacy_level: 'exact',
            _optimistic: true // Marqueur pour indiquer que c'est optimiste
          })
        }

        // Préserver la structure des données
        if (oldData.data) {
          return {
            ...oldData,
            data: {
              ...oldData.data,
              walking_now: newWalkingNow
            }
          }
        } else {
          return {
            ...oldData,
            walking_now: newWalkingNow
          }
        }
      })
      }) // Fermeture du forEach
    }

    return { previousStatus, previousMapData }
  }

  return { performOptimisticUpdate }
}

