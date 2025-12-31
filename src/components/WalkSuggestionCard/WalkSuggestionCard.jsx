import { useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router-dom'
import { walkHistoryApi, walkStatusApi, petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { useActivePetStore } from '@/store/activePetStore'
import { useGeolocation } from '@/hooks/useGeolocation'
import { useOptimisticWalkStart } from '@/hooks/useOptimisticWalkStart'
import { syncAllWalkQueries } from '@/utils/walkSync'
import toast from 'react-hot-toast'
import logger from '@/lib/logger'
import './WalkSuggestionCard.scss'

/**
 * Carte de suggestion intelligente de balade
 * 
 * Justification produit : Réduire la friction cognitive avec suggestions basées sur habitudes
 * Analyse les heures de balade habituelles et suggère des moments optimaux
 * 
 * 🔥 FIX : Utilise directement les actions de balade au lieu de naviguer vers /start-walk
 * pour éviter les redirections inutiles vers la création d'animal
 */
export default function WalkSuggestionCard() {
  const { user } = useAuthStore()
  const { activePetId, pets } = useActivePetStore()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  
  // 🔥 FIX : Charger les pets depuis React Query si nécessaire
  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: async () => {
      if (!user?.id) return { data: [] }
      return await petApi.getAll({ user_id: user.id })
    },
    enabled: !!user && !!user?.id && (!pets || pets.length === 0),
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })
  
  const allPets = useMemo(() => {
    // Utiliser pets du store si disponible, sinon depuis React Query
    if (pets && pets.length > 0) return pets
    return petsData?.data || []
  }, [pets, petsData?.data])
  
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
  
  // 🔥 FIX P2 : Hook personnalisé pour optimistic update
  const { performOptimisticUpdate } = useOptimisticWalkStart({
    user,
    pets: allPets
  })

  // Query pour l'historique récent (30 derniers jours) pour analyser les habitudes
  const { data: historyData } = useQuery({
    queryKey: ['walk-history', 'recent', activePetId],
    queryFn: async () => {
      if (!activePetId) return null
      return await walkHistoryApi.getHistory({ pet_id: activePetId, limit: 50 })
    },
    enabled: !!user && !!activePetId,
    staleTime: 10 * 60 * 1000, // 10 minutes
    gcTime: 30 * 60 * 1000,
  })

  const walks = useMemo(() => {
    return historyData?.data?.data || []
  }, [historyData])

  // Analyser les habitudes de balade
  const suggestion = useMemo(() => {
    if (!walks || walks.length < 3) {
      return null // Pas assez de données pour une suggestion
    }

    // Extraire les heures de balade
    const walkHours = walks
      .filter(w => w.start_time)
      .map(w => {
        const date = new Date(w.start_time)
        return date.getHours()
      })

    if (walkHours.length < 3) {
      return null
    }

    // Calculer l'heure moyenne de balade
    const avgHour = Math.round(
      walkHours.reduce((sum, h) => sum + h, 0) / walkHours.length
    )

    // Déterminer le moment de la journée
    let timeOfDay = ''
    let suggestionTime = ''
    let emoji = ''

    if (avgHour >= 6 && avgHour < 12) {
      timeOfDay = 'matin'
      suggestionTime = `${avgHour}h`
      emoji = '🌅'
    } else if (avgHour >= 12 && avgHour < 18) {
      timeOfDay = 'après-midi'
      suggestionTime = `${avgHour}h`
      emoji = '☀️'
    } else {
      timeOfDay = 'soir'
      suggestionTime = `${avgHour}h`
      emoji = '🌆'
    }

    // Vérifier si l'utilisateur sort généralement à cette heure aujourd'hui
    const now = new Date()
    const currentHour = now.getHours()
    const hoursUntilSuggested = avgHour > currentHour ? avgHour - currentHour : (24 - currentHour) + avgHour

    return {
      timeOfDay,
      suggestionTime,
      emoji,
      hoursUntilSuggested,
      avgHour,
      confidence: walkHours.length >= 5 ? 'high' : 'medium'
    }
  }, [walks])

  // 🔥 FIX : Mutation pour démarrer une balade directement
  // ⚠️ IMPORTANT : Hook doit être appelé avant tout early return (règle des hooks React)
  // Le hook est défini même si suggestion est null, mais ne sera pas utilisé dans ce cas
  const startWalkMutation = useMutation({
    mutationFn: async ({ petId }) => {
      // 🔥 NOUVEAU : Préparer les données de localisation avec priorité
      let locationDataToSend = {}
      
      // Priorité 1 : Essayer GPS immédiatement (non bloquant)
      try {
        const gpsPosition = await getCurrentPosition()
        if (gpsPosition) {
          locationDataToSend = {
            latitude: gpsPosition.latitude,
            longitude: gpsPosition.longitude,
          }
        } else {
          throw new Error('GPS non disponible')
        }
      } catch {
        // Priorité 2 : Utiliser la ville de l'utilisateur si GPS indisponible
        if (userLocation?.city) {
          locationDataToSend = {
            city: userLocation.city,
            country: userLocation.country || 'FR',
          }
          logger.info('[WalkSuggestionCard] GPS indisponible, utilisation de la ville:', userLocation.city)
        } else {
          // Priorité 3 : Utiliser l'adresse si disponible
          if (userLocation?.address) {
            locationDataToSend = {
              address: userLocation.address,
            }
            logger.info('[WalkSuggestionCard] GPS indisponible, utilisation de l\'adresse')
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
                logger.warn('[WalkSuggestionCard] Erreur mise à jour GPS:', error)
              })
            }
          })
          .catch((error) => {
            logger.warn('[WalkSuggestionCard] GPS non disponible en arrière-plan:', error)
          })
      }

      return await updatePromise
    },
    onMutate: async ({ petId }) => {
      return await performOptimisticUpdate(petId)
    },
    onSuccess: () => {
      syncAllWalkQueries(queryClient, { wait: false })
      toast.success('Balade démarrée ! 🚶 Vous êtes visible sur la carte.', {
        duration: 3000,
      })
      // Optionnel : naviguer vers la carte
      // navigate('/live-map')
    },
    onError: (error, variables, context) => {
      // Rollback en cas d'erreur
      if (context?.previousStatus && variables?.petId) {
        queryClient.setQueryData(['walk-status', 'my', variables.petId], context.previousStatus)
      }
      if (context?.previousMapData) {
        queryClient.setQueryData(['walk-status', 'map-data'], context.previousMapData)
      }
      
      logger.error('[WalkSuggestionCard] Erreur démarrage balade:', error)
      
      let errorMessage = 'Erreur lors du démarrage de la balade'
      if (error?.response?.status === 409) {
        errorMessage = 'Une balade est déjà en cours. Terminez-la d\'abord.'
      } else if (error?.response?.data?.error) {
        errorMessage = error.response.data.error
      } else if (error?.message) {
        errorMessage = error.message
      }
      
      toast.error(errorMessage, {
        duration: 6000,
        icon: '❌',
      })
    },
  })

  // 🔥 FIX : Handler pour démarrer une balade
  const handleStartNow = () => {
    // Vérifier qu'on a un animal actif
    if (!activePetId) {
      // Si pas d'animal actif mais qu'on a des animaux, utiliser le premier
      if (allPets && allPets.length > 0) {
        startWalkMutation.mutate({ petId: allPets[0].id })
        return
      }
      // Sinon, rediriger vers la Home pour sélection
      toast('Sélectionnez un animal pour démarrer la balade', {
        icon: '🐾',
        duration: 3000,
      })
      navigate('/')
      return
    }
    
    // Vérifier que l'animal actif existe toujours
    const activePetExists = allPets.some(p => p.id === activePetId)
    if (!activePetExists && allPets.length > 0) {
      // Utiliser le premier animal disponible
      logger.warn('[WalkSuggestionCard] activePetId ne correspond à aucun animal, utilisation du premier')
      startWalkMutation.mutate({ petId: allPets[0].id })
      return
    }
    
    if (!activePetExists) {
      toast.error('Aucun animal disponible. Créez d\'abord un profil pour votre animal.')
      navigate('/pets/new')
      return
    }
    
    startWalkMutation.mutate({ petId: activePetId })
  }

  // Ne suggérer que si c'est dans les 2 prochaines heures ou si c'est l'heure habituelle
  // ⚠️ Vérifier suggestion avant d'accéder à ses propriétés
  const shouldShow = suggestion && (
    suggestion.hoursUntilSuggested <= 2 || 
    Math.abs(suggestion.avgHour - new Date().getHours()) <= 1
  )

  // Ne pas afficher si pas d'utilisateur, pas d'animal actif, pas de suggestion, ou pas le bon moment
  if (!user || !activePetId || !suggestion || !shouldShow) {
    return null
  }

  return (
    <div className="walk-suggestion-card">
      <div className="suggestion-header">
        <div className="suggestion-icon">{suggestion.emoji}</div>
        <div className="suggestion-info">
          <h3>Suggestion de balade</h3>
          <p className="suggestion-text">
            Vous sortez généralement à {suggestion.suggestionTime} le {suggestion.timeOfDay}
          </p>
        </div>
      </div>

      <div className="suggestion-actions">
        <button
          className="btn-suggest-now"
          onClick={handleStartNow}
          disabled={startWalkMutation.isPending}
          aria-label="Démarrer une balade maintenant"
          aria-busy={startWalkMutation.isPending}
        >
          {startWalkMutation.isPending ? '⏳ Démarrage...' : '🚶 Je sors maintenant'}
        </button>
        <button
          className="btn-suggest-later"
          onClick={() => {
            // TODO: Ouvrir modal de planification avec heure suggérée
            // Pour l'instant, rediriger vers la Home où il y a le modal de planification
            navigate('/')
          }}
        >
          📅 Planifier pour {suggestion.suggestionTime}
        </button>
      </div>
    </div>
  )
}

