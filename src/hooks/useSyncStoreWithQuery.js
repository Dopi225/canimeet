import { useEffect } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { useActivityParticipationStore } from '@/store/activityParticipationStore'

/**
 * Hook pour synchroniser les stores Zustand avec React Query cache
 * 
 * Ce hook écoute les changements dans React Query et met à jour les stores
 * pour garantir une synchronisation bidirectionnelle parfaite
 */
export function useSyncStoreWithQuery() {
  const queryClient = useQueryClient()
  const { setActivePet, clearActivePet, updateActivePet } = useActivePetStore()
  const { setParticipation, removeParticipation } = useActivityParticipationStore()

  useEffect(() => {
    // CRITIQUE : Utiliser un debounce pour éviter les mises à jour trop fréquentes
    let updateTimeout = null
    let lastPetsDataHash = null
    let isProcessing = false // Flag pour éviter les traitements simultanés
    
    // CRITIQUE : Fonction de normalisation robuste pour créer un hash stable
    const normalizeValue = (val) => {
      if (val === null || val === undefined || val === '') return ''
      if (typeof val === 'boolean') return val ? '1' : '0'
      return String(val).trim()
    }
    
    // CRITIQUE : Créer un hash stable et robuste des données pets
    const createPetsHash = (petsArray) => {
      if (!Array.isArray(petsArray) || petsArray.length === 0) {
        return ''
      }
      // Trier par ID pour garantir l'ordre stable
      const sortedPets = [...petsArray].sort((a, b) => (a.id || 0) - (b.id || 0))
      return sortedPets
        .map(p => {
          const id = normalizeValue(p.id)
          const isActive = normalizeValue(p.is_matching_active)
          const name = normalizeValue(p.name)
          const url = normalizeValue(p.profile_picture_url)
          return `${id}:${isActive}:${name}:${url}`
        })
        .join('|')
    }
    
    // Écouter les changements dans le cache React Query
    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.type === 'updated' && event?.query) {
        const queryKey = event.query.queryKey

        // Synchroniser le chien actif depuis les queries ['pets']
        if (queryKey[0] === 'pets') {
          // CRITIQUE : Éviter les traitements simultanés
          if (isProcessing) {
            return
          }
          
          const petsData = queryClient.getQueryData(queryKey)
          if (petsData?.data && Array.isArray(petsData.data)) {
            // CRITIQUE : Créer un hash stable pour détecter les vrais changements
            const petsHash = createPetsHash(petsData.data)
            
            // Si le hash n'a pas changé, ignorer complètement la mise à jour (évite les boucles)
            if (petsHash === lastPetsDataHash) {
              return
            }
            lastPetsDataHash = petsHash
            
            // Debounce pour éviter les mises à jour trop fréquentes
            if (updateTimeout) {
              clearTimeout(updateTimeout)
            }
            
            updateTimeout = setTimeout(() => {
              // CRITIQUE : Marquer comme en traitement pour éviter les traitements simultanés
              isProcessing = true
              
              // 🔥 FIX CRITIQUE : Définir currentActivePetId avant le try pour l'utiliser dans le catch
              const currentActivePetId = useActivePetStore.getState().activePetId
              
              try {
                // CRITIQUE : Re-vérifier le hash avant de mettre à jour (double protection)
                // Au cas où les données auraient changé pendant le debounce
                const currentPetsData = queryClient.getQueryData(queryKey)
                if (!currentPetsData?.data || !Array.isArray(currentPetsData.data)) {
                  isProcessing = false
                  return
                }
                
                const currentHash = createPetsHash(currentPetsData.data)
                
                // Si le hash a changé pendant le debounce, ignorer cette mise à jour
                if (currentHash !== lastPetsDataHash) {
                  lastPetsDataHash = currentHash // Mettre à jour le hash
                  isProcessing = false
                  return
                }
                
                const activePet = currentPetsData.data.find(pet => pet.is_matching_active === true)
            
                // CRITIQUE : Éviter les mises à jour inutiles qui causent des boucles
                // Ne mettre à jour que si quelque chose a vraiment changé
            if (activePet) {
              // Si le chien actif a changé, mettre à jour le store
              if (currentActivePetId !== activePet.id) {
                setActivePet(activePet.id, activePet)
              } else {
                    // CRITIQUE : Vérifier si les données ont vraiment changé avant de mettre à jour
                    // Éviter les mises à jour inutiles qui causent des boucles infinies
                    const currentActivePet = useActivePetStore.getState().activePet
                    if (!currentActivePet) {
                      updateActivePet(activePet)
                    } else {
                      // Comparaison optimisée : vérifier seulement les champs critiques
                      // Normaliser null/undefined pour éviter les faux positifs
                      const normalizeUrl = (url) => {
                        if (!url || url === null || url === undefined || url === '') return null
                        return String(url).trim()
                      }
                      const hasChanged = 
                        currentActivePet.id !== activePet.id ||
                        currentActivePet.is_matching_active !== activePet.is_matching_active ||
                        String(currentActivePet.name || '').trim() !== String(activePet.name || '').trim() ||
                        normalizeUrl(currentActivePet.profile_picture_url) !== normalizeUrl(activePet.profile_picture_url)
                      
                      if (hasChanged) {
                updateActivePet(activePet)
                      }
                    }
              }
            } else if (currentActivePetId) {
              // Si aucun chien n'est actif mais qu'on en avait un dans le store, le réinitialiser
                  const petStillExists = currentPetsData.data.find(p => p.id === currentActivePetId)
              if (!petStillExists || !petStillExists.is_matching_active) {
                clearActivePet()
              }
            }
              } catch (error) {
                // 🔥 FIX CRITIQUE : Logger toutes les erreurs avec contexte
                import('@/lib/logger').then(({ default: logger }) => {
                  logger.error('[useSyncStoreWithQuery] Erreur lors de la synchronisation:', {
                    error,
                    queryKey,
                    activePetId: currentActivePetId,
                    stack: error.stack
                  })
                }).catch(() => {
                  // Fallback si logger non disponible
                  console.error('[useSyncStoreWithQuery] Erreur:', error)
                })
              } finally {
                // CRITIQUE : Toujours réinitialiser le flag, même en cas d'erreur
                isProcessing = false
              }
            }, 150) // Debounce de 150ms pour éviter les mises à jour trop fréquentes
          }
        }

        // Synchroniser les participations depuis les queries ['activities'] et ['activity']
        if (queryKey[0] === 'activities' || queryKey[0] === 'activity') {
          const activityData = queryClient.getQueryData(queryKey)
          const storeState = useActivityParticipationStore.getState()
          
          if (queryKey[0] === 'activities' && activityData?.data && Array.isArray(activityData.data)) {
            // Parcourir toutes les activités pour synchroniser les participations
            activityData.data.forEach(activity => {
              if (activity.participants && Array.isArray(activity.participants)) {
                const userParticipation = activity.participants.find(
                  p => p.status === 'accepted'
                )
                
                if (userParticipation) {
                  setParticipation(activity.id, userParticipation.pet_id, 'accepted')
                } else {
                  // Vérifier si on avait une participation dans le store mais plus dans les données
                  const storeParticipation = storeState.getParticipation(activity.id)
                  if (storeParticipation) {
                    removeParticipation(activity.id)
                  }
                }
              }
            })
          } else if (queryKey[0] === 'activity' && activityData?.data) {
            const activity = activityData.data
            if (activity.participants && Array.isArray(activity.participants)) {
              const userParticipation = activity.participants.find(
                p => p.status === 'accepted'
              )
              
              if (userParticipation) {
                setParticipation(activity.id, userParticipation.pet_id, 'accepted')
              } else {
                // Vérifier si on avait une participation dans le store mais plus dans les données
                const storeParticipation = storeState.getParticipation(activity.id)
                if (storeParticipation) {
                  removeParticipation(activity.id)
                }
              }
            }
          }
        }
      }
    })

    return () => {
      if (updateTimeout) {
        clearTimeout(updateTimeout)
      }
      unsubscribe()
    }
  }, [queryClient, setActivePet, clearActivePet, updateActivePet, setParticipation, removeParticipation])
}

