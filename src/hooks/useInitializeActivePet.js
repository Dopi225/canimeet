import { useEffect, useRef } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { petApi } from '@/services/api'
import logger from '@/lib/logger'

/**
 * Hook pour initialiser activePetId au chargement de l'application
 * 
 * Ce hook :
 * - Charge les pets depuis le cache React Query
 * - Définit activePetId si aucun n'est défini
 * - Synchronise le store avec les données React Query
 * - Évite les boucles infinies avec des refs de suivi
 * 
 * À utiliser dans Layout pour que toutes les pages en bénéficient
 */
export function useInitializeActivePet() {
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const { activePetId, setActivePet, clearActivePet } = useActivePetStore()
  
  // Refs pour éviter les boucles infinies
  const initializationRef = useRef(false)
  const lastInitializedPetIdRef = useRef(null)
  const retryTimeoutRef = useRef(null)
  const fallbackRetryRef = useRef(null)
  const fallbackRetry2Ref = useRef(null)

  useEffect(() => {
    if (!user?.id) {
      initializationRef.current = false
      lastInitializedPetIdRef.current = null

      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
      if (fallbackRetryRef.current) {
        clearTimeout(fallbackRetryRef.current)
        fallbackRetryRef.current = null
      }
      return
    }

    const initializePets = async (retryCount = 0) => {
      try {
        let petsData = queryClient.getQueryData(['pets', { user_id: user.id }])
        const queryState = queryClient.getQueryState(['pets', { user_id: user.id }])
        const isFetching = queryState?.isFetching || false

        const needsFetch = !petsData || !petsData.data || !Array.isArray(petsData.data) || petsData.data.length === 0

        if (needsFetch && retryCount < 3) {
          logger.debug(`[useInitializeActivePet] Cache vide ou incomplet (tentative ${retryCount + 1}/3), chargement des pets...`)

          if (isFetching && retryCount > 0) {
            retryTimeoutRef.current = setTimeout(() => {
              initializePets(retryCount + 1)
            }, 500)
            return
          }

          try {
            petsData = await queryClient.ensureQueryData({
              queryKey: ['pets', { user_id: user.id }],
              queryFn: async () => await petApi.getAll({ user_id: user.id }),
              staleTime: 0,
            })
          } catch (fetchError) {
            logger.error('[useInitializeActivePet] Erreur lors du fetch:', fetchError)
            if (retryCount < 2) {
              const delay = Math.pow(2, retryCount) * 1000
              retryTimeoutRef.current = setTimeout(() => {
                initializePets(retryCount + 1)
              }, delay)
            }
            return
          }
        }

        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          if (!activePetId && !initializationRef.current) {
            const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
            setActivePet(activePet.id, activePet)
            initializationRef.current = true
            lastInitializedPetIdRef.current = activePet.id
            if (fallbackRetryRef.current) {
              clearTimeout(fallbackRetryRef.current)
              fallbackRetryRef.current = null
            }
          } else if (activePetId) {
            const petExists = petsData.data.find(p => p.id === activePetId)
            if (!petExists && lastInitializedPetIdRef.current !== activePetId) {
              clearActivePet()
              initializationRef.current = false
              lastInitializedPetIdRef.current = null

              const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
              if (activePet) {
                setActivePet(activePet.id, activePet)
                initializationRef.current = true
                lastInitializedPetIdRef.current = activePet.id
              }
            } else if (petExists && lastInitializedPetIdRef.current !== activePetId) {
              lastInitializedPetIdRef.current = activePetId
            }
          }
        } else if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length === 0) {
          logger.warn('[useInitializeActivePet] L\'utilisateur n\'a pas de pets')
          initializationRef.current = false
        } else if (retryCount < 2 && !initializationRef.current) {
          retryTimeoutRef.current = setTimeout(() => {
            initializePets(retryCount + 1)
          }, 1000 * (retryCount + 1))
        }
      } catch (error) {
        logger.error('[useInitializeActivePet] Erreur lors du chargement des pets:', error)
        initializationRef.current = false
        if (retryCount < 2) {
          const delay = Math.pow(2, retryCount) * 1000
          retryTimeoutRef.current = setTimeout(() => {
            initializePets(retryCount + 1)
          }, delay)
        }
      }
    }

    initializePets(0).catch(error => {
      logger.error('[useInitializeActivePet] Erreur non gérée:', error)
    })

    // Fallback : 2 tentatives espacées (3s, 8s) au lieu d'un setInterval 2s pendant 20s
    // Réduit les réveils CPU/batterie tout en couvrant le cas où les pets arrivent en retard.
    // La subscription au cache React Query réagit déjà aux mises à jour ['pets'].
    if (!initializationRef.current && !activePetId) {
      fallbackRetryRef.current = setTimeout(() => {
        fallbackRetryRef.current = null
        if (initializationRef.current || activePetId) return
        initializePets(0).catch(err => logger.error('[useInitializeActivePet] Fallback 1:', err))
      }, 3000)
      fallbackRetry2Ref.current = setTimeout(() => {
        if (fallbackRetryRef.current) clearTimeout(fallbackRetryRef.current)
        fallbackRetryRef.current = null
        fallbackRetry2Ref.current = null
        if (initializationRef.current || activePetId) return
        initializePets(0).catch(err => logger.error('[useInitializeActivePet] Fallback 2:', err))
      }, 8000)
    }

    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
      if (fallbackRetryRef.current) {
        clearTimeout(fallbackRetryRef.current)
        fallbackRetryRef.current = null
      }
      if (fallbackRetry2Ref.current) {
        clearTimeout(fallbackRetry2Ref.current)
        fallbackRetry2Ref.current = null
      }
    }
  }, [user?.id, activePetId, setActivePet, clearActivePet, queryClient])

  useEffect(() => {
    if (!user?.id) return

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      if (event?.query?.queryKey?.[0] === 'pets' &&
          event?.query?.queryKey?.[1]?.user_id === user.id &&
          event.type === 'updated') {
        const petsData = event.query.state.data

        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          if (!activePetId && !initializationRef.current) {
            const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
            if (activePet && lastInitializedPetIdRef.current !== activePet.id) {
              setActivePet(activePet.id, activePet)
              initializationRef.current = true
              lastInitializedPetIdRef.current = activePet.id
            }
          } else if (activePetId) {
            const petExists = petsData.data.find(p => p.id === activePetId)
            if (!petExists && lastInitializedPetIdRef.current !== activePetId) {
              const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
              if (activePet) {
                setActivePet(activePet.id, activePet)
                lastInitializedPetIdRef.current = activePet.id
              }
            }
          }
        }
      }
    })

    return unsubscribe
  }, [user?.id, activePetId, setActivePet, queryClient])
}
