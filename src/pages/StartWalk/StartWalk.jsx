import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query'
import { walkStatusApi, petApi, locationApi } from '@/services/api'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import { useGeolocation } from '@/hooks/useGeolocation'
import { syncAllWalkQueries } from '@/utils/walkSync'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'

/**
 * Page de démarrage rapide de balade
 * Accessible via le shortcut PWA "Je sors"
 * 
 * Objectif : Démarrer une balade en 1 clic depuis le shortcut
 */
export default function StartWalk() {
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const { activePetId } = useActivePetStore()
  const queryClient = useQueryClient()
  
  // 🔥 FIX AUDIT: État pour feedback GPS pendant démarrage balade
  const [isGpsUpdating, setIsGpsUpdating] = useState(false)
  
  // 🔥 FIX CRITIQUE : Charger les pets depuis React Query (le store n'a pas de propriété pets)
  const { data: petsData, isLoading: isLoadingPets } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) throw new Error('User ID not available')
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id,
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })
  
  const pets = useMemo(() => petsData?.data || [], [petsData?.data])
  
  // 🔥 NOUVEAU : Récupérer la localisation de l'utilisateur (pour fallback ville si GPS indisponible)
  const { data: locationData } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  })

  const userLocation = locationData?.data
  
  // 🔥 OPTIMISATION INSTANTANÉITÉ : Réduire timeout GPS à 2s max pour démarrage immédiat
  const { getCurrentPosition } = useGeolocation({
    timeout: 2000, // 2s max au lieu de 10s pour instantanéité
  })

  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 OBLIGATOIRE : Vérifier que la localisation est validée AVANT de démarrer
      // Cette vérification est déjà faite dans useEffect, mais on la refait ici pour sécurité
      const hasValidLocation = (() => {
        if (userLocation?.address_validated === true) return true
        
        // Vérifier coordonnées GPS valides (pas 0,0)
        if (userLocation?.latitude != null && userLocation?.longitude != null) {
          const lat = Number(userLocation.latitude)
          const lon = Number(userLocation.longitude)
          if (!isNaN(lat) && !isNaN(lon) && 
              lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
              !(lat === 0 && lon === 0)) {
            return true
          }
        }
        
        // Vérifier ville configurée
        if (userLocation?.city && userLocation.city.trim() !== '') {
          return true
        }
        
        return false
      })()
      
      if (!hasValidLocation) {
        throw new Error('LOCATION_REQUIRED')
      }
      
      // 🔥 OPTIMISATION INSTANTANÉITÉ : Préparer les données de localisation avec priorité
      // Stratégie : GPS avec timeout court (2s), fallback immédiat sur ville
      let locationDataToSend = {}
      
      // 🔥 OPTIMISATION INSTANTANÉITÉ : Essayer GPS avec Promise.race pour timeout strict
      setIsGpsUpdating(true)
      
      // Priorité 1 : Essayer GPS avec timeout strict de 2s
      try {
        const gpsPromise = getCurrentPosition()
        const timeoutPromise = new Promise((_, reject) => 
          setTimeout(() => reject(new Error('GPS_TIMEOUT')), 2000)
        )
        
        const gpsPosition = await Promise.race([gpsPromise, timeoutPromise])
        if (gpsPosition) {
          locationDataToSend = {
            latitude: gpsPosition.latitude,
            longitude: gpsPosition.longitude,
          }
          setIsGpsUpdating(false)
        } else {
          throw new Error('GPS non disponible')
        }
      } catch {
        setIsGpsUpdating(false)
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible (fallback immédiat)
        if (userLocation?.city) {
          locationDataToSend = {
            city: userLocation.city,
            country: userLocation.country || 'FR',
          }
          logger.info('[StartWalk] GPS indisponible, utilisation de la ville:', userLocation.city)
        } else {
          // Priorité 3 : Utiliser l'adresse si disponible
          if (userLocation?.address) {
            locationDataToSend = {
              address: userLocation.address,
            }
            logger.info('[StartWalk] GPS indisponible, utilisation de l\'adresse')
          }
          // Si rien n'est disponible, le backend utilisera la position depuis locations comme fallback
        }
      }

      // 🔥 OPTIMISATION INSTANTANÉITÉ : Démarrer immédiatement avec la localisation disponible
      // Le backend géocodera automatiquement si nécessaire (ville/adresse)
      // Pas d'attente, démarrage optimiste en parallèle
      const updatePromise = walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        ...locationDataToSend, // GPS, ville, ou adresse selon disponibilité
      })

      // 🔥 PHASE 2.1 : Si GPS n'était pas disponible au démarrage, essayer de le récupérer en arrière-plan
      if (!locationDataToSend.latitude && !locationDataToSend.longitude) {
        getCurrentPosition()
          .then((gpsPosition) => {
            if (gpsPosition) {
              // Mettre à jour le statut avec la position GPS (plus précise)
              walkStatusApi.updateStatus({
                pet_id: petId,
                status: 'walking_now',
                latitude: gpsPosition.latitude,
                longitude: gpsPosition.longitude,
              }).catch((error) => {
                logger.warn('[StartWalk] Erreur mise à jour GPS:', error)
              })
            }
          })
          .catch((error) => {
            logger.warn('[StartWalk] GPS non disponible en arrière-plan:', error)
          })
      }

      return await updatePromise
    },
    // 🔥 OPTIMISATION INSTANTANÉITÉ : Mise à jour optimiste pour démarrage immédiat (< 50ms perçu)
    onMutate: async ({ petId }) => {
      // Annuler les requêtes en cours pour éviter les conflits
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'my', petId] })
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'map-data'] })
      await queryClient.cancelQueries({ queryKey: ['walk-status', 'nearby'] })
      
      // Snapshot des valeurs précédentes pour rollback si erreur
      const previousMyStatus = queryClient.getQueryData(['walk-status', 'my', petId])
      const previousMapData = queryClient.getQueryData(['walk-status', 'map-data'])
      
      // 🔥 OPTIMISATION INSTANTANÉITÉ : Mise à jour optimiste immédiate (< 50ms)
      queryClient.setQueryData(['walk-status', 'my', petId], (oldData) => {
        if (!oldData) {
          return {
            success: true,
            data: {
              status: 'walking_now',
              pet_id: petId,
              start_time: new Date().toISOString(),
            }
          }
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            status: 'walking_now',
            start_time: new Date().toISOString(),
          }
        }
      })
      
      return { previousMyStatus, previousMapData }
    },
    onSuccess: () => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries SANS délai
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries SANS délai
      // syncAllWalkQueries invalide déjà les queries et dispatche l'événement avec protection
      syncAllWalkQueries(queryClient)
      
      // 🔥 FIX BOUCLE : Ne pas refetch manuellement ni dispatcher - syncAllWalkQueries le fait déjà
      // Utiliser 'active' uniquement pour éviter les boucles infinies
      
      // 🔥 FIX : Message cohérent (GPS sera mis à jour en arrière-plan)
      toast.success('Balade démarrée ! 🚶 Vous êtes visible sur la carte.', {
        duration: 3000,
      })
      // Avertir discrètement si GPS pas encore disponible
      setTimeout(() => {
        toast('💡 Position GPS en cours de mise à jour...', {
          duration: 2000,
          icon: '📍',
        })
      }, 500)
      
      // Rediriger vers la Home
      navigate('/', { replace: true })
    },
    onError: (error, variables, context) => {
      // 🔥 OPTIMISATION INSTANTANÉITÉ : Rollback en cas d'erreur
      if (context?.previousMyStatus && variables?.petId) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousMyStatus)
      }
      if (context?.previousMapData) {
        queryClient.setQueryData(['walk-status', 'map-data'], context.previousMapData)
      }
      
      logger.error('[StartWalk] Erreur démarrage balade:', error)
      
      // 🔥 OBLIGATOIRE : Gérer l'erreur de localisation requise
      if (error?.message === 'LOCATION_REQUIRED') {
        toast.error('Configurez votre localisation avant de démarrer une balade', {
          icon: '📍',
          duration: 4000,
        })
        navigate('/location', { replace: true })
        return
      }
      
      // 🔥 FIX : Messages d'erreur plus clairs
      let errorMessage = 'Erreur lors du démarrage de la balade'
      if (error?.response?.status === 409) {
        errorMessage = 'Une balade est déjà en cours. Terminez-la d\'abord.'
      } else if (error?.response?.data?.error) {
        errorMessage = error.response.data.error
      } else if (error?.message) {
        errorMessage = error.message
      }
      
      toast.error(errorMessage, {
        duration: 5000,
      })
      
      // Rediriger vers la Home même en cas d'erreur
      navigate('/', { replace: true })
    },
  })

  useEffect(() => {
    // Si pas d'utilisateur, rediriger vers login
    if (!user) {
      navigate('/login', { replace: true })
      return
    }

    // Attendre que les pets soient chargés
    if (isLoadingPets) {
      return
    }

    // 🔥 FIX CRITIQUE : Vérifier si l'utilisateur a des animaux
    // Ne rediriger vers création QUE si vraiment aucun animal n'existe
    if (!pets || pets.length === 0) {
      toast.error('Créez d\'abord un profil pour votre animal')
      navigate('/pets/new', { replace: true })
      return
    }
    
    // 🔥 OBLIGATOIRE : Vérifier que la localisation est validée avant de démarrer une balade
    const hasValidLocation = (() => {
      if (userLocation?.address_validated === true) return true
      
      // Vérifier coordonnées GPS valides (pas 0,0)
      if (userLocation?.latitude != null && userLocation?.longitude != null) {
        const lat = Number(userLocation.latitude)
        const lon = Number(userLocation.longitude)
        if (!isNaN(lat) && !isNaN(lon) && 
            lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180 &&
            !(lat === 0 && lon === 0)) {
          return true
        }
      }
      
      // Vérifier ville configurée
      if (userLocation?.city && userLocation.city.trim() !== '') {
        return true
      }
      
      return false
    })()
    
    if (!hasValidLocation) {
      toast.error('Configurez votre localisation avant de démarrer une balade', {
        icon: '📍',
        duration: 4000,
      })
      navigate('/location', { replace: true })
      return
    }

    // Si un seul animal, démarrer directement
    if (pets.length === 1) {
      startWalkMutation.mutate({ petId: pets[0].id })
      return
    }

    // Si plusieurs animaux et animal actif disponible
    if (activePetId) {
      // 🔥 FIX CRITIQUE : Vérifier que l'animal actif existe toujours dans la liste
      const activePetExists = pets.some(p => p.id === activePetId)
      if (activePetExists) {
        startWalkMutation.mutate({ petId: activePetId })
        return
      }
      // Si l'animal actif n'existe plus, utiliser le premier disponible
      logger.warn('[StartWalk] activePetId ne correspond à aucun animal, utilisation du premier')
      startWalkMutation.mutate({ petId: pets[0].id })
      return
    }

    // Sinon, rediriger vers la Home pour sélection
    toast('Sélectionnez un animal pour démarrer la balade', {
      icon: '🐾',
      duration: 3000,
    })
    navigate('/', { replace: true })
  }, [user, pets, activePetId, isLoadingPets, navigate, startWalkMutation, userLocation])

  // Afficher un loader pendant le chargement des pets ou le traitement
  if (isLoadingPets || startWalkMutation.isPending) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100dvh',
        gap: '16px',
      }}>
        <div style={{ fontSize: '48px' }}>🚶</div>
        <div style={{ fontSize: '18px', color: '#666' }}>
          {isLoadingPets ? 'Chargement...' : (isGpsUpdating ? '📍 Récupération de votre position...' : 'Démarrage de la balade...')}
        </div>
        {isGpsUpdating && (
          <div style={{ fontSize: '14px', color: '#999', marginTop: '8px' }}>
            Cela ne prend que quelques secondes
          </div>
        )}
      </div>
    )
  }

  // Si pas d'utilisateur ou pas de pets, le useEffect gère la redirection
  // On affiche un loader en attendant
  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '100dvh',
      gap: '16px',
    }}>
      <div style={{ fontSize: '48px' }}>🚶</div>
      <div style={{ fontSize: '18px', color: '#666' }}>Préparation...</div>
    </div>
  )
}

