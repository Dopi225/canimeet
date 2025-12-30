import { useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { walkStatusApi } from '@/services/api'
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
  const { activePetId, pets } = useActivePetStore()
  const queryClient = useQueryClient()
  
  // 🔥 FIX : Utiliser le hook centralisé pour GPS
  const { getCurrentPosition } = useGeolocation({
    timeout: 10000,
  })

  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 FIX : Utiliser le hook centralisé pour GPS
      let locationData = {}
      const gpsPosition = await getCurrentPosition()
      
      if (gpsPosition) {
        locationData = {
          latitude: gpsPosition.latitude,
          longitude: gpsPosition.longitude,
        }
      } else {
        logger.warn('[StartWalk] Balade démarrée sans position GPS')
      }

      return await walkStatusApi.updateStatus({
        pet_id: petId,
        status: 'walking_now',
        ...locationData,
      })
    },
    onSuccess: (data, variables) => {
      // 🔥 SYNCHRONISATION INSTANTANÉE : Synchroniser immédiatement toutes les queries SANS délai
      syncAllWalkQueries(queryClient)
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Dispatcher l'événement pour synchronisation immédiate
      window.dispatchEvent(new CustomEvent('walk-status-changed'))
      
      // 🔥 SYNCHRONISATION INSTANTANÉE : Forcer le refetch immédiat de toutes les queries actives
      queryClient.refetchQueries({ queryKey: ['walk-status'], exact: false, refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-history'], refetchType: 'all' }).catch(() => {})
      queryClient.refetchQueries({ queryKey: ['walk-status', 'map-data'], exact: false, refetchType: 'all' }).catch(() => {})
      
      // 🔥 FIX : Message différent selon si GPS disponible
      const hasGps = variables && (variables.latitude !== undefined || variables.longitude !== undefined)
      if (hasGps) {
        toast.success('Balade démarrée ! 🚶 Vous êtes visible sur la carte.', {
          duration: 3000,
        })
      } else {
        toast.success('Balade démarrée ! 🚶 (sans position GPS)', {
          duration: 3000,
        })
      }
      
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

    // Si pas d'animaux, rediriger vers création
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
      startWalkMutation.mutate({ petId: activePetId })
      return
    }

    // Sinon, rediriger vers la Home pour sélection
    toast('Sélectionnez un animal pour démarrer la balade', {
      icon: '🐾',
    })
    navigate('/', { replace: true })
  }, [user, pets, activePetId, navigate, startWalkMutation])

  // Afficher un loader pendant le traitement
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
      <div style={{ fontSize: '18px', color: '#666' }}>Démarrage de la balade...</div>
    </div>
  )
}

