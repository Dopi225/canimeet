import { useState, useEffect, useMemo, useRef } from 'react'
import { useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { reverseGeocode, suggestCities } from '@/lib/geocoding'
import { moderationReminders } from '@/services/moderationReminders'
import { debounce } from '@/lib/utils.js'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import ActivePetBadge from '@/components/ActivePetBadge/ActivePetBadge'
import ContextualHelp from '@/components/ContextualHelp/ContextualHelp'
import LightLoader from '@/components/LightLoader/LightLoader'
import Tooltip from '@/components/Tooltip/Tooltip'
import logger from '@/lib/logger.js'
import toast from 'react-hot-toast'
import './Activities.scss'

export default function ActivityForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const spotFromMapApplied = useRef(false)
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const isEditMode = !!id
  const { upgradeModal, setUpgradeModal } = useSubscriptionLimits() 

  const { data: petsData } = useQuery({
    queryKey: ['pets', { user_id: user?.id }],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user, 
  })

  const { data: locationData } = useQuery({
    queryKey: ['location', user?.id],
    queryFn: () => locationApi.getLocation(),
    enabled: !!user?.id,
  })

  // Pets disponibles (utilisé dans les updates optimistes pour afficher immédiatement les bons participants)
  const myPets = petsData?.data || []

  const { data: activityData } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
    enabled: isEditMode && !!id,
  })

  const [formData, setFormData] = useState({
    pet_id: '',
    pet_ids: [], // Pour la sélection multiple
    activity_type: 'walk',
    title: '',
    description: '',
    activity_date: '',
    duration_minutes: '',
    location_name: '',
    location_address: '',
    location_latitude: '',
    location_longitude: '',
    max_participants: 2,
  })
  const [isGeocoding, setIsGeocoding] = useState(false)
  const [citySuggestions, setCitySuggestions] = useState([])
  const [isSuggestingCity, setIsSuggestingCity] = useState(false)

  useEffect(() => {
    if (isEditMode || spotFromMapApplied.current) return
    const lat = searchParams.get('lat')
    const lng = searchParams.get('lng')
    const spotName = searchParams.get('spotName')
    if (!lat || !lng) return
    spotFromMapApplied.current = true
    let decodedName = ''
    if (spotName) {
      try {
        decodedName = decodeURIComponent(spotName)
      } catch {
        decodedName = spotName
      }
    }
    setFormData((prev) => ({
      ...prev,
      location_latitude: String(lat),
      location_longitude: String(lng),
      location_name: decodedName || prev.location_name,
    }))
    if (decodedName) {
      toast.success('Lieu prérempli depuis la carte')
    }
    navigate({ pathname: '/activities/new', search: '' }, { replace: true })
  }, [isEditMode, searchParams, navigate])

  const debouncedCitySuggest = useMemo(
    () =>
      debounce(async (value) => {
        const trimmed = value?.trim()
        if (!trimmed || trimmed.length < 2) {
          setCitySuggestions([])
          setIsSuggestingCity(false)
          return
        }
        setIsSuggestingCity(true)
        const results = await suggestCities(trimmed, 'FR', 6)
        setCitySuggestions(results)
        setIsSuggestingCity(false)
      }, 300),
    []
  )

  // Charger les données de l'activité en mode édition
  useEffect(() => {
    if (isEditMode && activityData?.data) {
      const activity = activityData.data
      // Convertir la date au format datetime-local
      const activityDate = new Date(activity.activity_date)
      const year = activityDate.getFullYear()
      const month = String(activityDate.getMonth() + 1).padStart(2, '0')
      const day = String(activityDate.getDate()).padStart(2, '0')
      const hours = String(activityDate.getHours()).padStart(2, '0')
      const minutes = String(activityDate.getMinutes()).padStart(2, '0')
      const datetimeLocal = `${year}-${month}-${day}T${hours}:${minutes}`

      const loadAddress = async () => {
        let address = ''
        if (activity.location_latitude && activity.location_longitude) {
          try {
            const geocodeResult = await reverseGeocode(
              activity.location_latitude,
              activity.location_longitude
            )
            address = geocodeResult.address || ''
          } catch (error) {
            logger.error('Erreur lors du géocodage:', error)
          }
        }

        setFormData({
          pet_id: String(activity.pet_id),
          activity_type: activity.activity_type,
          title: activity.title || '',
          description: activity.description || '',
          activity_date: datetimeLocal,
          duration_minutes: activity.duration_minutes ? String(activity.duration_minutes) : '',
          location_name: activity.location_name || '',
          location_address: address || activity.location_address || '',
          location_latitude: activity.location_latitude ? String(activity.location_latitude) : '',
          location_longitude: activity.location_longitude ? String(activity.location_longitude) : '',
          max_participants: activity.max_participants || 2,
        })
      }
      
      loadAddress()
    }
  }, [isEditMode, activityData, locationData])

  const createMutation = useMutation({
    mutationFn: (payload) => activityApi.create(payload),
    onMutate: async (payload) => {
      // Annuler les requêtes en cours sans bloquer la mutation (timeout 500ms)
      await Promise.race([
        queryClient.cancelQueries({ queryKey: ['activities'], exact: false }),
        new Promise((r) => setTimeout(r, 500)),
      ])
      
      // Snapshot de toutes les valeurs précédentes (toutes les variantes de queryKey)
      const previousQueries = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
      
      // Mise à jour optimiste : créer une activité temporaire
      const tempId = Date.now() // ID temporaire unique
      // Calculer les participants organisateurs pour un rendu instantané (pet_id principal + pet_ids supplémentaires)
      const selectedPetIds = [
        ...(payload?.pet_id ? [Number(payload.pet_id)] : []),
        ...(payload?.pet_ids ? payload.pet_ids.map(Number) : []),
      ].filter(Boolean)

      const organizerParticipants = selectedPetIds.map((petId) => {
        const pet = myPets.find(p => Number(p.id) === petId)
        return {
          id: `temp-${petId}-${Date.now()}`,
          user_id: user?.id,
          pet_id: petId,
          pet_name: pet?.name || 'Chien',
          pet_picture: pet?.profile_picture_url || null,
          status: 'accepted',
        }
      })

      const tempActivity = {
        id: tempId,
        ...payload,
        user_id: user?.id,
        is_active: true,
        participants_count: organizerParticipants.length,
        participants: organizerParticipants,
        created_at: new Date().toISOString(),
        _isOptimistic: true // Marqueur pour identifier les activités temporaires
      }
      
      // CRITIQUE : Mettre à jour TOUTES les variantes de queryKey (avec ou sans filtres)
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return { data: [tempActivity] }
          // Vérifier si l'activité temporaire n'existe pas déjà
          const exists = oldData.data.some(a =>
            Number(a?.id) === Number(tempId) ||
            (a?._isOptimistic && a?.title === tempActivity.title)
          )
          if (exists) return oldData
          return {
            ...oldData,
            data: [tempActivity, ...oldData.data]
          }
        }
      )
      
      return { previousQueries, tempId }
    },
    onSuccess: (response, variables, context) => {
      // Remplacer l'activité optimiste par les vraies données du serveur
      // response.data est directement l'activité (Response::success retourne { success: true, data: activity })
      const realActivity = response?.success && response?.data ? response.data : null
      const tempId = context?.tempId
      
      if (realActivity && realActivity.id) {
        
        // CRITIQUE : Mettre à jour TOUTES les variantes de queryKey (avec ou sans filtres)
        queryClient.setQueriesData(
          { queryKey: ['activities'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            // Remplacer l'activité temporaire par la vraie activité
            const filteredData = oldData.data.filter(a => {
              // Retirer l'activité temporaire (par ID temporaire ou marqueur)
              return !(Number(a?.id) === Number(tempId) || (a?._isOptimistic && Number(a?.id) === Number(tempId)))
            })
            
            // Vérifier si l'activité réelle existe déjà
            const exists = filteredData.some(a => Number(a?.id) === Number(realActivity.id))
            if (!exists) {
              // Ajouter la vraie activité en premier
              return {
                ...oldData,
                data: [realActivity, ...filteredData]
              }
            } else {
              // Mettre à jour l'activité existante
              return {
                ...oldData,
                data: filteredData.map(a => Number(a?.id) === Number(realActivity.id) ? realActivity : a)
              }
            }
          }
        )
      }
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
      toast.success('Activité créée', {
        duration: 1000,
        icon: '✅',
        className: 'success-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
      if ('vibrate' in navigator) {
        navigator.vibrate([50, 30, 50])
      }
      
      // Invalider en arrière-plan (sans bloquer l'UI) - seulement pour synchronisation finale
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['activities'], exact: false })
      }, 500)

      // Rediriger vers le détail de l'activité fraîchement créée
      // avec un état permettant au bouton "Retour" de savoir qu'on vient d'une création
      if (realActivity && realActivity.id) {
        navigate(`/activities/${realActivity.id}`, {
          replace: true,
          state: { from: 'create' },
        })
      } else {
        // Fallback de sécurité : revenir à la liste
        navigate('/activities')
      }
    },
    onError: (error, variables, context) => {
      // Gérer les erreurs 403 (limite atteinte)
      if (error.response?.status === 403) {
        const errorData = error.response.data || {}
        if (errorData.upgrade_action) {
          setUpgradeModal({
            error: {
              message: errorData.error || errorData.message || 'Limite atteinte',
              upgrade_message: errorData.upgrade_message,
            },
            upgradeAction: errorData.upgrade_action,
          })
          return
        }
      }
      
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      const errorMessage = error.response?.data?.error || 
                          error.response?.data?.message || 
                          error.message || 
                          'Erreur lors de la création'
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(errorMessage, {
        duration: 5000,
        icon: '❌',
        className: 'error-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  const updateMutation = useMutation({
    mutationFn: async (payload) => {
      logger.debug('[ActivityForm] mutationFn appelée avec:', { id, payload })
      try {
        const result = await activityApi.update(id, payload)
        logger.debug('[ActivityForm] mutationFn résultat:', result)
        return result
      } catch (error) {
        logger.error('[ActivityForm] mutationFn erreur:', {
          error: error.message,
          response: error.response?.data,
          status: error.response?.status
        })
        throw error
      }
    },
    onMutate: async (payload) => {
      // Annuler les requêtes en cours sans bloquer la mutation (timeout 500ms)
      await Promise.race([
        Promise.all([
          queryClient.cancelQueries({ queryKey: ['activities'], exact: false }),
          queryClient.cancelQueries({ queryKey: ['activity', id] }),
        ]),
        new Promise((r) => setTimeout(r, 500)),
      ])
      
      // Snapshot des valeurs précédentes
      const previousQueries = queryClient.getQueriesData({ queryKey: ['activities'], exact: false })
      const previousActivity = queryClient.getQueryData(['activity', id])
      
      // CRITIQUE : Mise à jour optimiste IMMÉDIATE pour TOUTES les variantes de queryKey
      queryClient.setQueriesData(
        { queryKey: ['activities'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(a => 
              Number(a?.id) === Number(id) ? { ...a, ...payload, id: Number(id) } : a
            )
          }
        }
      )
      
      queryClient.setQueryData(['activity', id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...payload }
        }
      })
      
      // Mettre à jour le formData immédiatement pour que l'UI se mette à jour
      setFormData(prev => ({
        ...prev,
        ...payload,
        // Convertir activity_date au format datetime-local si présent
        activity_date: payload.activity_date 
          ? payload.activity_date.replace(' ', 'T').slice(0, 16)
          : prev.activity_date,
        // Convertir les nombres en strings pour les inputs
        duration_minutes: payload.duration_minutes !== undefined 
          ? String(payload.duration_minutes) 
          : prev.duration_minutes,
        max_participants: payload.max_participants !== undefined 
          ? payload.max_participants 
          : prev.max_participants,
        location_latitude: payload.location_latitude !== undefined 
          ? String(payload.location_latitude) 
          : prev.location_latitude,
        location_longitude: payload.location_longitude !== undefined 
          ? String(payload.location_longitude) 
          : prev.location_longitude,
      }))
      
      return { previousQueries, previousActivity }
    },
    onSuccess: (response) => {
      logger.debug('[ActivityForm] onSuccess appelé avec:', {
        response,
        responseType: typeof response,
        hasData: !!response?.data,
        hasSuccess: response?.success,
        dataType: typeof response?.data
      })
      
      // activityApi.update retourne response.data (qui est déjà { success: true, data: activity, ... })
      // Donc response est directement { success: true, data: activity, message: '...' }
      // response.data contient l'activité elle-même
      const realActivity = response?.data
      
      logger.debug('[ActivityForm] Activité extraite:', {
        response,
        realActivity,
        hasSuccess: response?.success,
        activityId: realActivity?.id,
        activityKeys: realActivity ? Object.keys(realActivity) : null
      })
      
      // Vérifier que la réponse est valide : success doit être true ET data doit être un objet avec un id
      if (response?.success === true && realActivity && typeof realActivity === 'object' && realActivity.id) {
        // CRITIQUE : Mettre à jour avec les vraies données du serveur pour TOUTES les variantes
        queryClient.setQueriesData(
          { queryKey: ['activities'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: oldData.data.map(a => 
                Number(a?.id) === Number(id) ? realActivity : a
              )
            }
          }
        )
        queryClient.setQueryData(['activity', id], { data: realActivity })
        
        // 🔥 FEEDBACK INSTANTANÉ : Toast avec animation de succès
        toast.success('Activité modifiée', {
          duration: 3000,
          icon: '✅',
          className: 'success-feedback',
        })
        
        // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback
        if ('vibrate' in navigator) {
          navigator.vibrate([50, 30, 50])
        }
        
        // Rediriger IMMÉDIATEMENT vers la page de détail
        // Utiliser setTimeout pour s'assurer que le toast s'affiche
        setTimeout(() => {
          navigate(`/activities/${id}`, { replace: true })
        }, 100)
        
        // Invalider en arrière-plan après la redirection (sans bloquer l'UI) - seulement pour synchronisation finale
        setTimeout(() => {
          queryClient.invalidateQueries({ queryKey: ['activities'], exact: false })
          queryClient.invalidateQueries({ queryKey: ['activity', id] })
        }, 500)
      } else {
        logger.error('[ActivityForm] Réponse invalide dans onSuccess:', {
          response,
          realActivity,
          success: response?.success,
          hasData: !!realActivity,
          dataIsObject: typeof realActivity === 'object',
          hasId: realActivity?.id
        })
        // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
        toast.error('Réponse invalide du serveur', {
          duration: 4000,
          icon: '❌',
          className: 'error-feedback',
        })
        
        // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
        if ('vibrate' in navigator) {
          navigator.vibrate([100, 50, 100])
        }
      }
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousQueries) {
        context.previousQueries.forEach(([queryKey, data]) => {
          queryClient.setQueryData(queryKey, data)
        })
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', id], context.previousActivity)
      }
      // Logger l'erreur pour debug
      logger.error('Erreur lors de la modification d\'activité:', {
        error: error.response?.data || error.message,
        payload: variables,
        status: error.response?.status
      })
      
      const errorMessage = error.response?.data?.error || 
                          error.response?.data?.message || 
                          error.message || 
                          'Erreur lors de la modification'
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(errorMessage, {
        duration: 5000,
        icon: '❌',
        className: 'error-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  const formatActivityDateForApi = (value) => {
    if (!value) return ''
    // Input de type datetime-local => "YYYY-MM-DDTHH:MM"
    // L'API attend un datetime standard "YYYY-MM-DD HH:MM:SS"
    const withSpace = value.replace('T', ' ')
    // S'assurer que le format est correct : "YYYY-MM-DD HH:MM:SS"
    if (withSpace.length === 16) {
      return `${withSpace}:00`
    }
    // Si déjà au format "YYYY-MM-DD HH:MM:SS", retourner tel quel
    if (withSpace.match(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)) {
      return withSpace
    }
    return withSpace
  }

  const handleSubmit = (e) => {
    e.preventDefault()
  
  // Guard anti double-submit : ignorer si une requête est déjà en cours
  if (createMutation.isPending || updateMutation.isPending) {
    return
  }
    
    // Afficher le rappel de modération pour la création d'activité
    // Note: Le rappel est géré par le service moderationReminders qui utilise localStorage
    // pour persister les préférences même après reload
    if (!isEditMode) {
      const reminder = moderationReminders.reminders?.createActivity

      if (
        reminder &&
        !moderationReminders.areAllRemindersDisabled() &&
        !moderationReminders.isReminderDisabled(reminder.key)
      ) {
        moderationReminders.showReminder(reminder, toast, navigate)
      }
    }

    
    // Validation : au moins un pet_id requis seulement en mode création
    if (!isEditMode && (!formData.pet_id && (!formData.pet_ids || formData.pet_ids.length === 0))) {
      toast.error('Veuillez sélectionner au moins un animal organisateur')
      return
    }
    
    if (!formData.activity_date) {
      toast.error('Veuillez choisir une date')
      return
    }
    
    // 🎯 VISION PRODUIT : Limiter la durée à 1 mois maximum
    const activityDate = new Date(formData.activity_date)
    const now = new Date()
    const oneMonthFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
    
    if (activityDate > oneMonthFromNow) {
      toast.error('Les activités ne peuvent pas être planifiées plus de 1 mois à l\'avance')
      return
    }
    
    if (activityDate < now) {
      toast.error('La date de l\'activité ne peut pas être dans le passé')
      return
    }
    if (!formData.title || formData.title.trim() === '') {
      toast.error('Veuillez renseigner un titre')
      return
    }
    // Validation de la localisation : la ville est requise, les coordonnées GPS sont optionnelles
    // La localisation de l'activité est indépendante de celle de l'utilisateur
    if (!formData.location_name || formData.location_name.trim() === '') {
      toast.error('Veuillez renseigner au moins la ville où se déroulera l\'activité')
      return
    }
    
    // Valider les coordonnées GPS si elles sont fournies (optionnelles)
    // CRITIQUE : Les coordonnées GPS sont totalement optionnelles
    // L'utilisateur peut créer une activité avec juste la ville et l'adresse écrites en dur
    let lat = null 
    let lon = null
    
    // Convertir les coordonnées seulement si elles sont fournies et non vides
    if (formData.location_latitude && formData.location_latitude.toString().trim() !== '') {
      lat = Number(formData.location_latitude)
    }
    if (formData.location_longitude && formData.location_longitude.toString().trim() !== '') {
      lon = Number(formData.location_longitude)
    }
    
    // Si des coordonnées sont fournies, elles doivent être valides
    // Mais si elles sont vides, c'est OK - on peut créer l'activité avec juste la ville
    if (lat !== null && lon !== null) {
      if (isNaN(lat) || isNaN(lon)) {
        toast.error('Les coordonnées GPS ne sont pas valides. Tu pouvez laisser ces champs vides et renseigner uniquement la ville.')
        return
      }
      
      // Vérifier que les coordonnées sont dans des plages valides
      if (lat < -90 || lat > 90 || lon < -180 || lon > 180) {
        toast.error('Les coordonnées GPS doivent être entre -90/90 pour la latitude et -180/180 pour la longitude.')
        return
      }
    } else if (lat !== null || lon !== null) {
      // Si une seule coordonnée est fournie, c'est invalide
      toast.error('Veuillez renseigner les deux coordonnées GPS ou laissez les deux champs vides.')
      return
    }

    // Construire le payload - les coordonnées GPS sont optionnelles
    const payload = {
      activity_date: formatActivityDateForApi(formData.activity_date),
      activity_type: formData.activity_type,
      title: formData.title.trim(),
      description: formData.description ? formData.description.trim() : null,
      duration_minutes: formData.duration_minutes ? Number(formData.duration_minutes) : null,
      max_participants: Number(formData.max_participants) || 2,
      // CRITIQUE : Les coordonnées GPS sont optionnelles - null si non fournies
      location_latitude: (lat !== null && !isNaN(lat)) ? lat : null,
      location_longitude: (lon !== null && !isNaN(lon)) ? lon : null,
      // La ville est requise, l'adresse est optionnelle
      location_name: formData.location_name.trim(),
      location_address: formData.location_address ? formData.location_address.trim() : null,
    }

    if (isEditMode) {
      // En mode édition, ne pas envoyer pet_id car il ne peut pas être modifié
      // Le backend utilisera l'ID de l'activité pour identifier le pet_id
      // CRITIQUE : Le backend n'accepte que certains champs en mode update
      // Selon ActivityController.php, les champs autorisés sont :
      // 'title', 'description', 'location_latitude', 'location_longitude', 
      // 'location_name', 'activity_date', 'duration_minutes', 'max_participants'
      // Ne pas envoyer location_address ni activity_type car ils ne sont pas dans allowedFields
      const updatePayload = {}
      
      // Ajouter uniquement les champs autorisés et non vides
      // CRITIQUE : Le backend utilise isset() qui retourne false pour null
      // Donc on n'envoie que les champs qui ont une valeur
      // CRITIQUE : activity_date et title sont toujours requis
      if (payload.activity_date && payload.activity_date.trim() !== '') {
        // S'assurer que le format de date est correct
        const dateStr = payload.activity_date.trim()
        // Vérifier le format "YYYY-MM-DD HH:MM:SS"
        if (dateStr.match(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)) {
          updatePayload.activity_date = dateStr
        } else {
          toast.error('Format de date invalide')
          return
        }
      } else {
        toast.error('La date est requise')
        return
      }
      
      if (payload.title && payload.title.trim() !== '') {
        updatePayload.title = payload.title.trim()
      } else {
        toast.error('Le titre est requis')
        return
      }
      // Description peut être null ou chaîne vide
      if (payload.description !== null && payload.description !== undefined) {
        updatePayload.description = payload.description.trim() || null
      }
      
      // duration_minutes : nombre entier ou null (ne pas envoyer si null ou invalide)
      if (payload.duration_minutes !== null && payload.duration_minutes !== undefined && payload.duration_minutes !== '') {
        const duration = Number(payload.duration_minutes)
        if (!isNaN(duration) && duration >= 0) {
          updatePayload.duration_minutes = Math.floor(duration)
        }
      }
      
      // max_participants : nombre entier, minimum 1, maximum 100
      if (payload.max_participants !== null && payload.max_participants !== undefined) {
        const maxPart = Number(payload.max_participants)
        if (!isNaN(maxPart) && maxPart >= 1 && maxPart <= 100) {
          updatePayload.max_participants = Math.floor(maxPart)
        }
      }
      
      // location_latitude : nombre décimal ou null (ne pas envoyer si null ou invalide)
      if (payload.location_latitude !== null && payload.location_latitude !== undefined && payload.location_latitude !== '') {
        const lat = Number(payload.location_latitude)
        if (!isNaN(lat) && lat >= -90 && lat <= 90) {
          updatePayload.location_latitude = lat
        }
      }
      
      // location_longitude : nombre décimal ou null (ne pas envoyer si null ou invalide)
      if (payload.location_longitude !== null && payload.location_longitude !== undefined && payload.location_longitude !== '') {
        const lon = Number(payload.location_longitude)
        if (!isNaN(lon) && lon >= -180 && lon <= 180) {
          updatePayload.location_longitude = lon
        }
      }
      
      // location_name : chaîne non vide (requis)
      if (payload.location_name && payload.location_name.trim() !== '') {
        updatePayload.location_name = payload.location_name.trim()
      } else {
        toast.error('La ville est requise')
        return
      }
      
      // Logger le payload et l'ID pour debug (en développement uniquement)
      logger.debug('[ActivityForm] Modification d\'activité:', {
        id,
        updatePayload,
        payloadKeys: Object.keys(updatePayload),
        payloadValues: updatePayload
      })
      
      // Vérifier que l'ID est présent
      if (!id) {
        toast.error('ID d\'activité manquant')
        logger.error('[ActivityForm] ID manquant pour la modification')
        return
      }
      
      // Vérifier qu'il y a au moins un champ à modifier
      if (Object.keys(updatePayload).length === 0) {
        toast.error('Aucun champ à modifier')
        logger.error('[ActivityForm] Aucun champ dans le payload')
        return
      }
      
      logger.debug('[ActivityForm] Appel de updateMutation avec:', {
        id,
        payload: updatePayload,
        url: `/api/activities/${id}`
      })
      
      updateMutation.mutate(updatePayload)
    } else {
      // En mode création, pet_id est requis et tous les champs sont acceptés
      // Utiliser le premier chien de pet_ids (ou pet_id si pet_ids est vide) comme pet_id principal
      const selectedPetIds = formData.pet_ids && formData.pet_ids.length > 0 
        ? formData.pet_ids 
        : (formData.pet_id ? [formData.pet_id] : [])
      
      if (selectedPetIds.length === 0) {
        toast.error('Veuillez sélectionner au moins un animal organisateur')
        return
      }
      
      // Le premier chien sera le pet_id principal
      payload.pet_id = Number(selectedPetIds[0])
      
      // Envoyer tous les pet_ids sélectionnés pour qu'ils soient tous ajoutés comme participants
      // Exclure le premier car il est déjà dans pet_id (le backend l'ajoutera automatiquement)
      if (selectedPetIds.length > 1) {
        payload.pet_ids = selectedPetIds.slice(1).map(id => Number(id))
      }
      
      createMutation.mutate(payload)
      queryClient.invalidateQueries({ queryKey: ['activities', 'activity'] })
    }
  }

  const handleUseMyLocation = async () => {
    // Utiliser la localisation depuis locationData ou formData
    // Cette fonctionnalité est optionnelle - l'utilisateur peut créer une activité sans avoir configuré sa localisation
    const lat = locationData?.data?.latitude || formData.location_latitude
    const lon = locationData?.data?.longitude || formData.location_longitude
    
    if (!lat || !lon) {
      toast.error('Aucune localisation enregistrée. Tu pouvez quand même créer une activité en renseignant manuellement la ville et l\'adresse.', {
        duration: 5000,
      })
      return
    }
    
    try {
      setIsGeocoding(true)
      const geocodeResult = await reverseGeocode(
        Number(lat),
        Number(lon)
      )
      
      setFormData((prev) => ({
        ...prev,
        location_latitude: String(lat),
        location_longitude: String(lon),
        location_address: geocodeResult.address || locationData?.data?.address || prev.location_address,
        location_name: geocodeResult.city || locationData?.data?.city || prev.location_name,
      }))
      toast.success('Position actuelle appliquée')
    } catch (error) {
      logger.error('Erreur lors du géocodage:', error)
      setFormData((prev) => ({
        ...prev,
        location_latitude: String(lat),
        location_longitude: String(lon),
        location_name: locationData?.data?.city || prev.location_name,
        location_address: locationData?.data?.address || prev.location_address,
      }))
      toast.success('Position actuelle appliquée (adresse non détectée)')
    } finally {
      setIsGeocoding(false)
    }
  }

  // Vérifier que l'utilisateur est le propriétaire en mode édition
  if (isEditMode && activityData?.data && activityData.data.user_id !== user?.id) {
    return (
      <div className="activities-page">
        <div className="container">
          <div className="empty-state">
            <h2>Accès refusé</h2>
            <p>Tu n'es pas autorise a modifier cette activite.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate(-1)}
            >
              Retour aux activités
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="activities-page">
      <div className="container">
        <h1>{isEditMode ? 'Modifier l\'activité' : 'Créer une activité'}</h1>

        {/* 🎨 UX POLISH : Afficher le chien actif */}
        {myPets.length > 0 && (
          <div className="activity-form-active-pet">
            <ActivePetBadge 
              variant="banner" 
              showLabel={true}
              showGender={true}
              showAge={true}
              showActiveBadge={true}
            />
          </div>
        )}

        {/* 🎨 UX POLISH : Encadré d'aide contextuel pour créer une activité */}
        {!isEditMode && myPets.length > 0 && (
          <ContextualHelp
            title="Créer une activité"
            content="Sélectionnez les animaux organisateurs, choisissez le type d'activité, la date et le lieu. Les autres utilisateurs pourront voir et rejoindre Ton activité."
            icon="info"
            variant="tip"
            dismissible={true}
          />
        )}

        {!myPets.length && (
          <div className="card mb-3">
            <div className="card-body">
              <h2>Aucun animal disponible</h2>
              <p>Tu dois creer au moins un profil animal avant de pouvoir organiser une activite.</p>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => navigate('/pets/new')}
              >
                Créer mon premier animal
              </button>
            </div>
          </div>
        )}

        {/* Note : La localisation de l'activité est indépendante de celle de l'utilisateur */}
        {/* L'utilisateur peut créer une activité avec juste une ville, sans avoir configuré sa propre localisation */}

        <div className="card">
          <form onSubmit={handleSubmit} className="activities-form">
            {!isEditMode && (
              <div className="form-group">
                <Tooltip 
                  content="Sélectionnez un ou plusieurs animaux qui organiseront cette activité. Le premier sera l'organisateur principal."
                  position="top"
                >
                  <label>
                    Animaux organisateurs (obligatoire)
                    <span className="form-hint">Sélectionnez au moins un animal</span>
                  </label>
                </Tooltip>
                <div className="pets-selection">
                  {myPets.map((pet) => {
                    // Normaliser les IDs pour la comparaison (tous en nombres)
                    const petIdNum = Number(pet.id)
                    // Normaliser formData.pet_ids en nombres pour la comparaison
                    const petIdsNums = Array.isArray(formData.pet_ids) 
                      ? formData.pet_ids.map(id => Number(id)).filter(id => !isNaN(id))
                      : []
                    const petIdNumFromString = formData.pet_id ? Number(formData.pet_id) : null
                    // Vérifier si le chien est sélectionné
                    const isSelected = petIdsNums.includes(petIdNum) || (petIdNumFromString !== null && petIdNumFromString === petIdNum)
                    
                    return (
                      <label 
                        key={pet.id} 
                        className={`pet-checkbox-label ${isSelected ? 'selected' : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            // Utiliser directement formData.pet_ids pour avoir la valeur la plus récente
                            const currentPetIds = Array.isArray(formData.pet_ids) 
                              ? formData.pet_ids.map(id => Number(id)).filter(id => !isNaN(id))
                              : []
                            const currentPetIdNum = formData.pet_id ? Number(formData.pet_id) : null
                            
                            if (e.target.checked) {
                              // Ajouter le chien à la sélection
                              // Si pet_ids est vide mais pet_id existe, l'utiliser comme base
                              const baseIds = currentPetIds.length > 0 
                                ? currentPetIds 
                                : (currentPetIdNum ? [currentPetIdNum] : [])
                              
                              // Ajouter le nouveau chien s'il n'est pas déjà présent
                              const newPetIds = baseIds.includes(petIdNum) 
                                ? baseIds 
                                : [...baseIds, petIdNum]
                              
                              // S'assurer que pet_id est toujours le premier de pet_ids
                              setFormData({ 
                                ...formData, 
                                pet_ids: newPetIds,
                                pet_id: newPetIds.length > 0 ? String(newPetIds[0]) : ''
                              })
                            } else {
                              // Retirer le chien de la sélection
                              const baseIds = currentPetIds.length > 0 
                                ? currentPetIds 
                                : (currentPetIdNum ? [currentPetIdNum] : [])
                              const newPetIds = baseIds.filter(id => id !== petIdNum)
                              
                              // S'assurer que pet_id est toujours le premier de pet_ids (ou vide si aucun)
                              setFormData({ 
                                ...formData, 
                                pet_ids: newPetIds,
                                pet_id: newPetIds.length > 0 ? String(newPetIds[0]) : ''
                              })
                            }
                          }}
                        />
                        <div className="pet-checkbox-content">
                          {pet.profile_picture_url ? (
                            <div className="pet-checkbox-avatar">
                              <LazyImage
                                src={getImageUrl(pet.profile_picture_url)}
                                alt={pet.name}
                                placeholder="pet"
                              />
                            </div>
                          ) : (
                            <div className="pet-checkbox-avatar pet-checkbox-avatar--placeholder">
                              Pet
                            </div>
                          )}
                          <span className="pet-checkbox-text">{pet.name}</span>
                        </div>
                      </label>
                    )
                  })}
                </div>
                <small className="form-hint activity-form-inline-hint">
                  Tu peux selectionner plusieurs animaux. Le premier sera utilise comme organisateur principal.
                </small>
              </div>
            )}
            {isEditMode && activityData?.data && (
              <div className="form-group">
                <label>Animal organisateur</label>
                <input
                  type="text"
                  value={activityData.data.pet_name || ''}
                  disabled
                  className="disabled-input"
                />
                <small className="activity-form-muted">
                  L'animal organisateur ne peut pas être modifié
                </small>
              </div>
            )}

            <div className="form-group">
              <label>Type d'activité (obligatoire)</label>
              <select
                value={formData.activity_type}
                onChange={(e) => setFormData({ ...formData, activity_type: e.target.value })}
              >
                <option value="walk">Promenade</option>
                <option value="breeding">Saillie</option>
                <option value="meetup">Rencontre</option>
                <option value="other">Autre</option>
              </select>
            </div>

            <div className="form-group">
              <Tooltip 
                content="Donne un titre clair et descriptif a ton activite pour attirer les participants."
                position="top"
              >
                <label>
                  Titre (obligatoire)
                  <span className="form-hint">Titre clair et descriptif</span>
                </label>
              </Tooltip>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Ex: Promenade au parc dimanche après-midi"
                required
              />
            </div>

            <div className="form-group">
              <Tooltip 
                content="Decris ton activite en detail : niveau d'energie, duree prevue, ce que tu attends des participants, etc."
                position="top"
              >
                <label>
                  Description
                  <span className="form-hint">Optionnel mais recommandé</span>
                </label>
              </Tooltip>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={4}
                placeholder="Décrivez l'activité, le niveau d'énergie souhaité, etc."
              />
            </div>

            <div className="form-row">
              <div className="form-group">
              <label>Date et heure</label>
                <input
                  type="datetime-local"
                  value={formData.activity_date}
                  onChange={(e) => setFormData({ ...formData, activity_date: e.target.value })}
                  min={new Date().toISOString().slice(0, 16)}
                  max={new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().slice(0, 16)}
                required
                />
                <small className="activity-form-muted-small">
                  Maximum 1 mois a l'avance
                </small>
              </div>
              <div className="form-group">
              <label>Durée (min) (optionnel)</label>
                <input
                  type="number"
                  min="0"
                  value={formData.duration_minutes}
                  onChange={(e) => setFormData({ ...formData, duration_minutes: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Adresse du lieu (optionnel)</label>
              <input
                type="text"
                value={formData.location_address}
                onChange={(e) => setFormData({ ...formData, location_address: e.target.value })}
                placeholder="Ex: 123 Rue de la République, Paris"
              />
              <small>L'adresse sera detectee automatiquement si tu utilises ta position, mais tu peux la modifier librement</small>
            </div>

            <div className="form-group">
              <label>Ville</label>
              <input
                type="text"
                value={formData.location_name}
                onChange={(e) => {
                  const nextValue = e.target.value
                  setFormData({ ...formData, location_name: nextValue })
                  debouncedCitySuggest(nextValue)
                }}
                placeholder="Ex: Paris"
                required
                list="activity-city-suggestions"
              />
              <datalist id="activity-city-suggestions">
                {citySuggestions.map((suggestion) => (
                  <option key={`${suggestion.city}-${suggestion.postalCode}`} value={suggestion.city} label={suggestion.label} />
                ))}
              </datalist>
              <small>La ville est requise, l'adresse et les coordonnées restent optionnelles.</small>
              <small>
                {isSuggestingCity
                  ? 'Recherche de suggestions…'
                  : 'Commencez à taper pour voir des suggestions.'}
              </small>
            </div>

            <button
              type="button"
              className="btn btn-ghost mb-2"
              onClick={handleUseMyLocation}
              disabled={isGeocoding}
              title="Optionnel : utiliser ta localisation enregistree pour pre-remplir les champs"
            >
              {isGeocoding ? 'Detection de l\'adresse...' : 'Utiliser ma localisation actuelle (optionnel)'}
            </button>
            <small className="activity-form-muted mb-1">
              Les coordonnees GPS sont totalement optionnelles. Tu peux creer une activite en renseignant uniquement la ville et l'adresse ci-dessus.
            </small>
            
            {/* Les coordonnées GPS sont stockées mais cachées */}
            <input
              type="hidden"
              value={formData.location_latitude}
              onChange={(e) => setFormData({ ...formData, location_latitude: e.target.value })}
            />
            <input
              type="hidden"
              value={formData.location_longitude}
              onChange={(e) => setFormData({ ...formData, location_longitude: e.target.value })}
            />

            <div className="form-group">
              <label>Nombre max de participants (optionnel)</label>
              <input
                type="number"
                min="1"
                max="100"
                value={formData.max_participants}
                onChange={(e) =>
                  setFormData({ ...formData, max_participants: e.target.value })
                }
              />
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => navigate('/activities')}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isEditMode ? updateMutation.isPending : createMutation.isPending}
              >
                {(isEditMode ? updateMutation.isPending : createMutation.isPending) ? (
                  <>
                    <LightLoader size="small" variant="inline" />
                    <span>{isEditMode ? 'Modification...' : 'Création...'}</span>
                  </>
                ) : (
                  <span>{isEditMode ? 'Modifier l\'activité' : 'Créer l\'activité'}</span>
                )}
              </button>
            </div>
          </form>
        </div>
      </div>
      
      {/* Modal d'upgrade */}
      <UpgradeModal
        isOpen={!!upgradeModal}
        onClose={() => setUpgradeModal(null)}
        error={upgradeModal?.error}
        upgradeAction={upgradeModal?.upgradeAction}
      />
    </div>
  )
}



