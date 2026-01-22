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
  const checkIntervalRef = useRef(null)

  useEffect(() => {
    // Ne rien faire si pas d'utilisateur
    if (!user?.id) {
      initializationRef.current = false
      lastInitializedPetIdRef.current = null
      // Nettoyer les timeouts/intervals
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current)
        checkIntervalRef.current = null
      }
      return
    }

    // 🔥 FIX CRITIQUE MOBILE : Déclencher le chargement des pets avec retry et vérification périodique
    // Cela garantit que les pets sont chargés même sur mobile avec réseau lent
    const initializePets = async (retryCount = 0) => {
      try {
        // Vérifier d'abord le cache
        let petsData = queryClient.getQueryData(['pets', { user_id: user.id }])
        
        // Vérifier aussi si une query est en cours
        const queryState = queryClient.getQueryState(['pets', { user_id: user.id }])
        const isFetching = queryState?.isFetching || false
        
        // Si le cache est vide ou si on a moins de 3 tentatives, déclencher le chargement
        const needsFetch = !petsData || !petsData.data || !Array.isArray(petsData.data) || petsData.data.length === 0
        
        if (needsFetch && retryCount < 3) {
          logger.debug(`[useInitializeActivePet] Cache vide ou incomplet (tentative ${retryCount + 1}/3), chargement des pets...`)
          
          // Si une requête est déjà en cours, attendre un peu avant de réessayer
          if (isFetching && retryCount > 0) {
            logger.debug('[useInitializeActivePet] Requête en cours, attente...')
            // Réessayer après 500ms
            retryTimeoutRef.current = setTimeout(() => {
              initializePets(retryCount + 1)
            }, 500)
            return
          }
          
          // Utiliser ensureQueryData pour charger les pets si nécessaire
          try {
            petsData = await queryClient.ensureQueryData({
              queryKey: ['pets', { user_id: user.id }],
              queryFn: async () => {
                return await petApi.getAll({ user_id: user.id })
              },
              staleTime: 0, // Toujours considérer comme stale pour forcer le fetch
            })
          } catch (fetchError) {
            logger.error('[useInitializeActivePet] Erreur lors du fetch:', fetchError)
            // Réessayer après un délai exponentiel (1s, 2s, 4s)
            if (retryCount < 2) {
              const delay = Math.pow(2, retryCount) * 1000
              logger.debug(`[useInitializeActivePet] Réessai dans ${delay}ms...`)
              retryTimeoutRef.current = setTimeout(() => {
                initializePets(retryCount + 1)
              }, delay)
            }
            return
          }
        }
        
        // Si on a des données et qu'aucun activePetId n'est défini
        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          // Si activePetId n'est pas défini, le définir (une seule fois)
          if (!activePetId && !initializationRef.current) {
            // Chercher un pet avec is_matching_active = true
            const activePet = petsData.data.find(pet => pet.is_matching_active === true)
            
            if (activePet) {
              logger.debug('[useInitializeActivePet] Définition du chien actif:', activePet.id)
              setActivePet(activePet.id, activePet)
              initializationRef.current = true
              lastInitializedPetIdRef.current = activePet.id
              // Nettoyer les intervals une fois initialisé
              if (checkIntervalRef.current) {
                clearInterval(checkIntervalRef.current)
                checkIntervalRef.current = null
              }
            } else {
              // Sinon, prendre le premier pet
              const firstPet = petsData.data[0]
              logger.debug('[useInitializeActivePet] Définition du premier chien comme actif:', firstPet.id)
              setActivePet(firstPet.id, firstPet)
              initializationRef.current = true
              lastInitializedPetIdRef.current = firstPet.id
              // Nettoyer les intervals une fois initialisé
              if (checkIntervalRef.current) {
                clearInterval(checkIntervalRef.current)
                checkIntervalRef.current = null
              }
            }
          } else if (activePetId) {
            // Vérifier que le activePetId existe toujours dans les données
            const petExists = petsData.data.find(p => p.id === activePetId)
            if (!petExists && lastInitializedPetIdRef.current !== activePetId) {
              // Si le pet n'existe plus et que ce n'est pas celui qu'on vient d'initialiser, le réinitialiser
              logger.debug('[useInitializeActivePet] Le chien actif n\'existe plus, réinitialisation')
              clearActivePet()
              initializationRef.current = false
              lastInitializedPetIdRef.current = null
              
              // Définir un nouveau chien actif
              const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
              if (activePet) {
                setActivePet(activePet.id, activePet)
                initializationRef.current = true
                lastInitializedPetIdRef.current = activePet.id
              }
            } else if (petExists && lastInitializedPetIdRef.current !== activePetId) {
              // Si le pet existe mais que ce n'est pas celui qu'on a initialisé, mettre à jour la ref
              lastInitializedPetIdRef.current = activePetId
            }
          }
        } else if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length === 0) {
          // Si l'utilisateur n'a pas de pets, logger pour debug
          logger.warn('[useInitializeActivePet] L\'utilisateur n\'a pas de pets')
          // Réinitialiser le flag pour permettre une nouvelle tentative si des pets sont ajoutés plus tard
          initializationRef.current = false
        } else if (retryCount < 2 && !initializationRef.current) {
          // Si on n'a toujours pas de données après plusieurs tentatives, réessayer après un délai
          logger.debug('[useInitializeActivePet] Pas de données, réessai programmé...')
          retryTimeoutRef.current = setTimeout(() => {
            initializePets(retryCount + 1)
          }, 1000 * (retryCount + 1))
        }
      } catch (error) {
        logger.error('[useInitializeActivePet] Erreur lors du chargement des pets:', error)
        // Ne pas bloquer l'initialisation en cas d'erreur, permettre une nouvelle tentative
        initializationRef.current = false
        
        // Réessayer après un délai si on n'a pas dépassé le nombre max de tentatives
        if (retryCount < 2) {
          const delay = Math.pow(2, retryCount) * 1000
          logger.debug(`[useInitializeActivePet] Réessai après erreur dans ${delay}ms...`)
          retryTimeoutRef.current = setTimeout(() => {
            initializePets(retryCount + 1)
          }, delay)
        }
      }
    }

    // Lancer l'initialisation
    initializePets(0).catch(error => {
      logger.error('[useInitializeActivePet] Erreur non gérée:', error)
    })

    // 🔥 FIX MOBILE : Vérifier périodiquement si les pets sont chargés (pour mobile avec réseau lent)
    // Seulement si on n'a pas encore initialisé et qu'on n'a pas déjà un intervalle
    if (!initializationRef.current && !checkIntervalRef.current && !activePetId) {
      checkIntervalRef.current = setInterval(() => {
        // Arrêter la vérification si on a déjà initialisé
        if (initializationRef.current || activePetId) {
          if (checkIntervalRef.current) {
            clearInterval(checkIntervalRef.current)
            checkIntervalRef.current = null
          }
          return
        }
        
        const petsData = queryClient.getQueryData(['pets', { user_id: user.id }])
        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          logger.debug('[useInitializeActivePet] Pets détectés lors de la vérification périodique')
          // Nettoyer l'intervalle avant d'initialiser
          if (checkIntervalRef.current) {
            clearInterval(checkIntervalRef.current)
            checkIntervalRef.current = null
          }
          initializePets(0).catch(error => {
            logger.error('[useInitializeActivePet] Erreur lors de la vérification périodique:', error)
          })
        }
      }, 2000) // Vérifier toutes les 2 secondes, max 10 fois (20 secondes)
      
      // Arrêter automatiquement après 20 secondes pour éviter les vérifications infinies
      setTimeout(() => {
        if (checkIntervalRef.current) {
          clearInterval(checkIntervalRef.current)
          checkIntervalRef.current = null
        }
      }, 20000)
    }

    // Nettoyage
    return () => {
      if (retryTimeoutRef.current) {
        clearTimeout(retryTimeoutRef.current)
        retryTimeoutRef.current = null
      }
      if (checkIntervalRef.current) {
        clearInterval(checkIntervalRef.current)
        checkIntervalRef.current = null
      }
    }
  }, [user?.id, activePetId, setActivePet, clearActivePet, queryClient])

  // Écouter les mises à jour du cache React Query pour synchroniser (avec protection contre les boucles)
  useEffect(() => {
    if (!user?.id) return

    const unsubscribe = queryClient.getQueryCache().subscribe((event) => {
      // Si la query pets est mise à jour
      if (event?.query?.queryKey?.[0] === 'pets' && 
          event?.query?.queryKey?.[1]?.user_id === user.id &&
          event.type === 'updated') {
        const petsData = event.query.state.data
        
        if (petsData?.data && Array.isArray(petsData.data) && petsData.data.length > 0) {
          // Si activePetId n'est pas défini et qu'on n'a pas encore initialisé, le définir
          if (!activePetId && !initializationRef.current) {
            const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
            if (activePet && lastInitializedPetIdRef.current !== activePet.id) {
              logger.debug('[useInitializeActivePet] Synchronisation du chien actif depuis React Query:', activePet.id)
              setActivePet(activePet.id, activePet)
              initializationRef.current = true
              lastInitializedPetIdRef.current = activePet.id
            }
          } else if (activePetId) {
            // Vérifier que le activePetId existe toujours
            const petExists = petsData.data.find(p => p.id === activePetId)
            if (!petExists && lastInitializedPetIdRef.current !== activePetId) {
              // Si le pet n'existe plus et que ce n'est pas celui qu'on vient d'initialiser
              const activePet = petsData.data.find(pet => pet.is_matching_active === true) || petsData.data[0]
              if (activePet) {
                logger.debug('[useInitializeActivePet] Réinitialisation du chien actif:', activePet.id)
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

