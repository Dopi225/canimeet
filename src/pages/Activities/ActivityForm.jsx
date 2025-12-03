import { useState, useEffect } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { activityApi, petApi, locationApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { reverseGeocode } from '@/lib/geocoding'
import { moderationReminders } from '@/services/moderationReminders'
import toast from 'react-hot-toast'
import './Activities.scss'

export default function ActivityForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { user } = useAuthStore()
  const isEditMode = !!id

  const { data: petsData } = useQuery({
    queryKey: ['pets', 'my'],
    queryFn: () => petApi.getAll({ user_id: user?.id }),
    enabled: !!user, 
  })

  const { data: locationData } = useQuery({
    queryKey: ['location'],
    queryFn: () => locationApi.getLocation(),
  })

  const { data: activityData } = useQuery({
    queryKey: ['activity', id],
    queryFn: () => activityApi.getOne(id),
    enabled: isEditMode && !!id,
  })

  const [formData, setFormData] = useState({
    pet_id: '',
    activity_type: 'walk',
    title: '',
    description: '',
    activity_date: '',
    duration_minutes: '',
    location_name: '',
    location_address: '',
    location_latitude: locationData?.data?.latitude || '',
    location_longitude: locationData?.data?.longitude || '',
    max_participants: 2,
  })
  const [isGeocoding, setIsGeocoding] = useState(false)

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
            console.error('Erreur lors du géocodage:', error)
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
          location_address: address,
          location_latitude: activity.location_latitude ? String(activity.location_latitude) : (locationData?.data?.latitude || ''),
          location_longitude: activity.location_longitude ? String(activity.location_longitude) : (locationData?.data?.longitude || ''),
          max_participants: activity.max_participants || 2,
        })
      }
      
      loadAddress()
    }
  }, [isEditMode, activityData, locationData])

  const createMutation = useMutation({
    mutationFn: (payload) => activityApi.create(payload),
    onMutate: async (payload) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activities'] })
      
      // Snapshot de la valeur précédente
      const previousActivities = queryClient.getQueryData(['activities'])
      
      // Mise à jour optimiste : créer une activité temporaire
      const tempActivity = {
        id: Date.now(), // ID temporaire
        ...payload,
        user_id: user?.id,
        is_active: true,
        participants_count: 1,
        created_at: new Date().toISOString()
      }
      
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return { data: [tempActivity] }
        return {
          ...oldData,
          data: [tempActivity, ...oldData.data]
        }
      })
      
      return { previousActivities }
    },
    onSuccess: () => {
      toast.success('Activité créée')
      
      // CRITIQUE : Invalider et refetch immédiat avec plusieurs tentatives
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      
      const refetchActivities = async () => {
        try {
          await queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
        } catch (error) {
          console.error('Erreur lors du refetch:', error)
        }
      }
      
      refetchActivities()
      setTimeout(() => refetchActivities(), 200)
      setTimeout(() => refetchActivities(), 500)
      
      navigate('/activities')
    },
    onError: (error, variables, context) => {
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la création')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (payload) => activityApi.update(id, payload),
    onMutate: async (payload) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['activities'] })
      await queryClient.cancelQueries({ queryKey: ['activity', id] })
      
      // Snapshot des valeurs précédentes
      const previousActivities = queryClient.getQueryData(['activities'])
      const previousActivity = queryClient.getQueryData(['activity', id])
      
      // Mise à jour optimiste
      queryClient.setQueryData(['activities'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(a => 
            a.id === Number(id) ? { ...a, ...payload } : a
          )
        }
      })
      
      queryClient.setQueryData(['activity', id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...payload }
        }
      })
      
      return { previousActivities, previousActivity }
    },
    onSuccess: () => {
      toast.success('Activité modifiée')
      
      // CRITIQUE : Invalider et refetch immédiat avec plusieurs tentatives
      queryClient.invalidateQueries({ queryKey: ['activities'] })
      queryClient.invalidateQueries({ queryKey: ['activity', id] })
      
      const refetchAll = async () => {
        try {
          await queryClient.refetchQueries({ queryKey: ['activities'], exact: false })
          await queryClient.refetchQueries({ queryKey: ['activity', id] })
        } catch (error) {
          console.error('Erreur lors du refetch:', error)
        }
      }
      
      refetchAll()
      setTimeout(() => refetchAll(), 200)
      setTimeout(() => refetchAll(), 500)
      
      navigate(`/activities/${id}`)
    },
    onError: (error, variables, context) => {
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousActivities) {
        queryClient.setQueryData(['activities'], context.previousActivities)
      }
      if (context?.previousActivity) {
        queryClient.setQueryData(['activity', id], context.previousActivity)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la modification')
    },
  })

  const formatActivityDateForApi = (value) => {
    if (!value) return ''
    // Input de type datetime-local => "YYYY-MM-DDTHH:MM"
    // L’API attend un datetime standard "YYYY-MM-DD HH:MM:SS"
    const withSpace = value.replace('T', ' ')
    return withSpace.length === 16 ? `${withSpace}:00` : withSpace
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    
    // Afficher le rappel de modération pour la création d'activité
    if (!isEditMode) {
      const hasSeenReminder = sessionStorage.getItem('activityModerationReminder')
      const reminder = moderationReminders.createActivity()
      
      // Ne pas afficher si tous les rappels sont désactivés ou si ce rappel spécifique est désactivé
      if (!moderationReminders.areAllRemindersDisabled() && 
          !moderationReminders.isReminderDisabled(reminder.key) &&
          !hasSeenReminder) {
        moderationReminders.showReminder(reminder, toast)
        sessionStorage.setItem('activityModerationReminder', 'true')
      }
    }
    
    if (!formData.pet_id) {
      toast.error('Veuillez sélectionner un animal organisateur')
      return
    }
    if (!formData.activity_date) {
      toast.error('Veuillez choisir une date')
      return
    }
    if (!formData.title || formData.title.trim() === '') {
      toast.error('Veuillez renseigner un titre')
      return
    }
    if (!formData.location_latitude || !formData.location_longitude) {
      toast.error('Veuillez renseigner une localisation (latitude et longitude)')
      return
    }

    const payload = {
      ...formData,
      activity_date: formatActivityDateForApi(formData.activity_date),
      pet_id: Number(formData.pet_id),
      duration_minutes: formData.duration_minutes ? Number(formData.duration_minutes) : null,
      max_participants: Number(formData.max_participants) || 2,
      location_latitude: formData.location_latitude ? Number(formData.location_latitude) : null,
      location_longitude: formData.location_longitude ? Number(formData.location_longitude) : null,
    }

    if (isEditMode) {
      // En mode édition, ne pas envoyer pet_id car il ne peut pas être modifié
      delete payload.pet_id
      updateMutation.mutate(payload)
    } else {
      createMutation.mutate(payload)
    }
  }

  const handleUseMyLocation = async () => {
    if (!locationData?.data || !locationData.data.latitude || !locationData.data.longitude) {
      toast.error('Aucune localisation enregistrée. Configurez-la dans "Ma localisation".')
      return
    }
    
    try {
      setIsGeocoding(true)
      const geocodeResult = await reverseGeocode(
        locationData.data.latitude,
        locationData.data.longitude
      )
      
      setFormData((prev) => ({
        ...prev,
        location_latitude: locationData.data.latitude,
        location_longitude: locationData.data.longitude,
        location_address: geocodeResult.address || '',
        location_name: geocodeResult.city || locationData.data.city || prev.location_name,
      }))
      toast.success('Position actuelle appliquée')
    } catch (error) {
      console.error('Erreur lors du géocodage:', error)
      setFormData((prev) => ({
        ...prev,
        location_latitude: locationData.data.latitude,
        location_longitude: locationData.data.longitude,
        location_name: locationData.data.city || prev.location_name,
      }))
      toast.success('Position actuelle appliquée (adresse non détectée)')
    } finally {
      setIsGeocoding(false)
    }
  }

  const myPets = petsData?.data || []

  // Vérifier que l'utilisateur est le propriétaire en mode édition
  if (isEditMode && activityData?.data && activityData.data.user_id !== user?.id) {
    return (
      <div className="activities-page">
        <div className="container">
          <div className="empty-state">
            <h2>Accès refusé</h2>
            <p>Vous n'êtes pas autorisé à modifier cette activité.</p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => navigate('/activities')}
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

        {!myPets.length && (
          <div className="card mb-3">
            <div className="card-body">
              <h2>Aucun animal disponible</h2>
              <p>Vous devez créer au moins un profil animal avant de pouvoir organiser une activité.</p>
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

        {!locationData?.data && (
          <div className="card mb-3">
            <div className="card-body">
              <h2>Localisation requise</h2>
              <p>Pour organiser une activité locale, configurez d’abord votre localisation.</p>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => navigate('/location')}
              >
                Configurer ma localisation
              </button>
            </div>
          </div>
        )}

        <div className="card">
          <form onSubmit={handleSubmit} className="activities-form">
            {!isEditMode && (
              <div className="form-group">
                <label>Animal organisateur *</label>
                <select
                  value={formData.pet_id}
                  onChange={(e) => setFormData({ ...formData, pet_id: e.target.value })}
                >
                  <option value="">Sélectionner un animal</option>
                  {myPets.map((pet) => (
                    <option key={pet.id} value={pet.id}>
                      {pet.name}
                    </option>
                  ))}
                </select>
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
                <small style={{ color: '#666', fontSize: '0.875rem' }}>
                  L'animal organisateur ne peut pas être modifié
                </small>
              </div>
            )}

            <div className="form-group">
              <label>Type d'activité *</label>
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
              <label>Titre *</label>
              <input
                type="text"
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Ex: Promenade au parc dimanche après-midi"
              />
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={4}
                placeholder="Décrivez l'activité, le niveau d'énergie souhaité, etc."
              />
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Date et heure *</label>
                <input
                  type="datetime-local"
                  value={formData.activity_date}
                  onChange={(e) => setFormData({ ...formData, activity_date: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Durée (minutes)</label>
                <input
                  type="number"
                  min="0"
                  value={formData.duration_minutes}
                  onChange={(e) => setFormData({ ...formData, duration_minutes: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Adresse du lieu</label>
              <input
                type="text"
                value={formData.location_address}
                onChange={(e) => setFormData({ ...formData, location_address: e.target.value })}
                placeholder="Ex: 123 Rue de la République, Paris"
              />
              <small>L'adresse sera détectée automatiquement si vous utilisez votre position, mais vous pouvez la modifier librement</small>
            </div>

            <div className="form-group">
              <label>Ville *</label>
              <input
                type="text"
                value={formData.location_name}
                onChange={(e) => setFormData({ ...formData, location_name: e.target.value })}
                placeholder="Ex: Paris"
                required
              />
              <small>La ville est remplie automatiquement si détectée</small>
            </div>

            <button
              type="button"
              className="btn btn-ghost mb-2"
              onClick={handleUseMyLocation}
              disabled={isGeocoding}
            >
              {isGeocoding ? 'Détection de l\'adresse...' : '📍 Utiliser ma localisation actuelle'}
            </button>
            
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
              <label>Nombre maximum de participants</label>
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
                {isEditMode
                  ? updateMutation.isPending
                    ? 'Modification...'
                    : 'Modifier l\'activité'
                  : createMutation.isPending
                  ? 'Création...'
                  : 'Créer l\'activité'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}


