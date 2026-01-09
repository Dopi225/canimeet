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
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
    staleTime: 5 * 60 * 1000, // 5 minutes
    refetchOnWindowFocus: false,
  })

  const userLocation = locationData?.data
  
  // 🔥 FIX : Utiliser le hook centralisé pour GPS
  const { getCurrentPosition } = useGeolocation({
    timeout: 10000,
  })

  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 NOUVEAU : Préparer les données de localisation avec priorité
      let locationDataToSend = {}
      
      // 🔥 FIX AUDIT: Feedback visuel pendant récupération GPS
      setIsGpsUpdating(true)
      
      // Priorité 1 : Essayer GPS immédiatement (non bloquant)
      try {
        const gpsPosition = await getCurrentPosition()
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
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible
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

      // 🔥 FIX CRITIQUE : Démarrer immédiatement avec la localisation disponible
      // Le backend géocodera automatiquement si nécessaire (ville/adresse)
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
    onSuccess: () => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries SANS délai
      syncAllWalkQueries(queryClient)
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement pour synchronisation immédiate
      window.dispatchEvent(new CustomEvent('walk-status-changed'))
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Forcer le refetch immédiat de toutes les queries actives
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'all' }).catch(() => {})
      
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
    onError: (error) => {
      logger.error('[StartWalk] Erreur démarrage balade:', error)
      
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
  }, [user, pets, activePetId, isLoadingPets, navigate, startWalkMutation])

  // Afficher un loader pendant le chargement des pets ou le traitement
  if (isLoadingPets || startWalkMutation.isPending) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        minHeight: '100vh',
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
      minHeight: '100vh',
      gap: '16px',
    }}>
      <div style={{ fontSize: '48px' }}>🚶</div>
      <div style={{ fontSize: '18px', color: '#666' }}>Préparation...</div>
    </div>
  )
}

