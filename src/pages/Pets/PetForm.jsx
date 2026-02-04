import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { moderationReminders } from '@/services/moderationReminders'
import { validateUploadedFiles, compressImageFile } from '@/lib/utils.js'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
import { useActivePetStore } from '@/store/activePetStore'
import { useAuthStore } from '@/store/authStore'
import UpgradeModal from '@/components/Subscription/UpgradeModal'
import logger from '@/lib/logger.js'
import LegalDisclaimer from '@/components/LegalDisclaimer/LegalDisclaimer'
import toast from 'react-hot-toast'
import './PetForm.scss'

export default function PetForm() {
  const { id } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const isEdit = !!id
  const { upgradeModal, setUpgradeModal } = useSubscriptionLimits()
  const { setActivePet, activePetId } = useActivePetStore()
  const { user } = useAuthStore()

  const [selectedImages, setSelectedImages] = useState([])
  const [isUploadingImages, setIsUploadingImages] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false) 

  const [formData, setFormData] = useState({
    name: '',
    type: 'dog',
    gender: '',
    breed: '',
    age: '',
    weight: '',
    height: '',
    color: '',
    description: '',
    is_sterilized: false,
    has_vaccines: false,
    is_dominant: false,
    is_pedigree: false,
  })

  const [preferences, setPreferences] = useState({
    preferred_size: 'any',
    preferred_type: 'any',
    preferred_gender: 'any',
    preferred_age_min: 0,
    preferred_age_max: 20,
    preferred_breeds: [],
    preferred_activities: [],
  })

  const { data: petData } = useQuery({
    queryKey: ['pet', id],
    queryFn: () => petApi.getOne(Number(id)),
    enabled: isEdit,
  })

  useEffect(() => {
    if (isEdit && petData?.data) {
      const pet = petData.data
      setFormData({
        name: pet.name || '',
        type: pet.type || 'dog',
        gender: pet.gender || '',
        breed: pet.breed || '',
        age: pet.age || '',
        weight: pet.weight || '',
        height: pet.height || '',
        color: pet.color || '',
        description: pet.description || '',
        is_sterilized: pet.is_sterilized || false,
        has_vaccines: pet.has_vaccines || false,
        is_dominant: pet.is_dominant !== undefined ? pet.is_dominant : false,
        is_pedigree: pet.is_pedigree || false,
      })
    }
  }, [isEdit, petData])

  const createMutation = useMutation({
    onMutate: async (variables) => {
      const { data } = variables || {}
      await queryClient.cancelQueries({ queryKey: ['pets'], exact: false })

      const previousPets = queryClient.getQueryData(['pets'])
      const previousPetsByUser = user?.id ? queryClient.getQueryData(['pets', { user_id: user.id }]) : undefined

      const tempId = `temp-${Date.now()}`
      const optimisticPet = {
        id: tempId,
        user_id: user?.id,
        name: data?.name ?? '',
        type: data?.type ?? 'dog',
        gender: data?.gender ?? '',
        breed: data?.breed ?? '',
        age: data?.age ?? '',
        weight: data?.weight ?? null,
        height: data?.height ?? null,
        color: data?.color ?? '',
        description: data?.description ?? '',
        is_sterilized: data?.is_sterilized ?? false,
        has_vaccines: data?.has_vaccines ?? false,
        is_dominant: data?.is_dominant ?? false,
        is_pedigree: data?.is_pedigree ?? false,
        profile_picture_url: null,
        images: [],
        is_matching_active: !activePetId,
        __optimistic: true,
      }
      const addOptimistic = (old) => {
        const list = old?.data ? [...old.data, optimisticPet] : [optimisticPet]
        return old ? { ...old, data: list } : { data: list }
      }
      queryClient.setQueryData(['pets'], addOptimistic)
      if (user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], addOptimistic)
      }
      navigate('/pets', { replace: true })
      return { previousPets, previousPetsByUser, tempId }
    },
    mutationFn: async ({ data, images, preferences }) => {
      const response = await petApi.create(data)
      // Si la création échoue côté API, on lève une erreur pour que onError soit appelé
      if (!response?.success || !response?.data?.id) {
        throw new Error(response?.error || "Impossible de créer l'animal")
      }

      const petId = response.data.id

      // Upload des images immédiatement après la création
      if (images && images.length > 0) {
        setIsUploadingImages(true)
        try {
          await Promise.all(
            images.map((file, index) =>
              petApi.uploadImage(petId, file, index === 0) // première image = principale
            )
          )
        } finally {
          setIsUploadingImages(false)
        }
      }

      // Créer les préférences immédiatement après la création
      if (preferences) {
        try {
          await petApi.updatePreferences(petId, preferences)
        } catch (error) {
          logger.error('Erreur lors de la création des préférences:', error)
          // Ne pas bloquer la création si les préférences échouent
        }
      }

      // Récupérer le pet complet côté serveur (images, préférences, etc.) pour setQueryData avec réponse API
      const fullPetResponse = await petApi.getOne(petId)
      const fullPet = fullPetResponse?.data ?? fullPetResponse
      return { success: true, data: fullPet, petId }
    },
    onSuccess: (response, _variables, context) => {
      setIsSubmitting(false)

      const petId = response.petId || response.data?.id
      const petData = response.data
      const shouldActivate = petId && (!activePetId || petData?.is_matching_active === true)
      const tempId = context?.tempId
      
      // 🔥 FIX INSCRIPTION : Si c'est le premier animal ou si aucun animal n'est actif, l'activer automatiquement
      if (petId && petData) {
        if (shouldActivate) {
          logger.debug('[PetForm] Activation automatique du nouvel animal:', petId)
          setActivePet(petId, { ...petData, is_matching_active: true })
          toast.success('Animal créé et activé ! 🐾', {
            duration: 3000,
          })
        } else {
          toast.success('Animal créé avec succès ! 🐾', {
            duration: 3000,
          })
        }
      } else {
        toast.success('Animal, photos et préférences créés avec succès')
      }
      
      // setQueryData avec réponse API : pet complet serveur (images, préférences) — visibilité immédiate
      const newPet = { ...petData, id: petId, is_matching_active: !!shouldActivate }
      const replaceTempWithReal = (old) => {
        if (!old?.data) return { ...old, data: [newPet] }
        if (tempId) {
          const list = old.data.map((p) => (p?.id === tempId ? newPet : p))
          return { ...old, data: list }
        }
        const list = old.data.some((p) => p?.id === petId) ? old.data : [...old.data, newPet]
        return { ...old, data: list }
      }
      queryClient.setQueryData(['pets'], replaceTempWithReal)
      if (user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], replaceTempWithReal)
      }
      queryClient.setQueryData(['pet', petId], { success: true, data: newPet })
      queryClient.invalidateQueries({ queryKey: ['matching'], refetchType: 'active', exact: false })
    },
    onError: (error, variables, context) => {
      setIsSubmitting(false)
      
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
      
      // 🔥 FEEDBACK INSTANTANÉ : Rollback visuel immédiat
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      if (context?.previousPetsByUser != null && user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], context.previousPetsByUser)
      }
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(error.response?.data?.error || error.message || 'Erreur lors de la création', {
        duration: 4000,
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
    mutationFn: (data) => petApi.update(Number(id), data),
    onMutate: async (data) => {
      // Annuler les requêtes en cours (toutes les variantes pets)
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'], exact: false })
      
      // Snapshot des valeurs précédentes (les deux clés utilisées dans l'app)
      const previousPet = queryClient.getQueryData(['pet', id])
      const previousPets = queryClient.getQueryData(['pets'])
      const previousPetsByUser = user?.id ? queryClient.getQueryData(['pets', { user_id: user.id }]) : undefined
      
      // Mise à jour optimiste
      queryClient.setQueryData(['pet', id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data }
        }
      })
      
      const mergeUpdatedPet = (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(p =>
            p.id === Number(id) ? { ...p, ...data } : p
          )
        }
      }
      queryClient.setQueryData(['pets'], mergeUpdatedPet)
      if (user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], mergeUpdatedPet)
      }
      
      return { previousPet, previousPets, previousPetsByUser }
    },
    onSuccess: (response) => {
      setIsSubmitting(false)
      if (response?.success && response?.data) {
        const updatedPet = response.data
        queryClient.setQueryData(['pet', id], { success: true, data: updatedPet })
        const mergeUpdated = (old) => {
          if (!old?.data) return old
          return {
            ...old,
            data: old.data.map((p) => (p.id === Number(id) ? updatedPet : p)),
          }
        }
        queryClient.setQueryData(['pets'], mergeUpdated)
        if (user?.id) {
          queryClient.setQueryData(['pets', { user_id: user.id }], mergeUpdated)
        }
        queryClient.invalidateQueries({ queryKey: ['matching'], exact: false })
        toast.success('Animal mis à jour', {
          duration: 3000,
          icon: '✅',
          className: 'success-feedback',
        })
        if ('vibrate' in navigator) navigator.vibrate([50, 30, 50])
        navigate(`/pets/${id}`)
      }
    },
    onError: (error, variables, context) => {
      setIsSubmitting(false)
      // Restaurer les valeurs précédentes en cas d'erreur
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      if (context?.previousPetsByUser != null && user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], context.previousPetsByUser)
      }
      
      // 🔥 FEEDBACK INSTANTANÉ : Toast d'erreur avec animation
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour', {
        duration: 4000,
        icon: '❌',
        className: 'error-feedback',
      })
      
      // 🔥 FEEDBACK INSTANTANÉ : Haptic feedback d'erreur
      if ('vibrate' in navigator) {
        navigator.vibrate([100, 50, 100])
      }
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    
    // Protection contre les doubles soumissions
    if (isSubmitting || createMutation.isPending || updateMutation.isPending || isUploadingImages) {
      return
    }
    
    // Afficher le rappel de modération pour la modification de profil animal
    // Note: Le rappel est géré par le service moderationReminders qui utilise localStorage
    // pour persister les préférences même après reload
    if (isEdit) {
      const reminder = moderationReminders.reminders?.updatePetProfile
      
      // Ne pas afficher si tous les rappels sont désactivés ou si ce rappel spécifique est désactivé
      // Le service vérifie déjà localStorage pour la persistance
      if (reminder && !moderationReminders.areAllRemindersDisabled() && 
          !moderationReminders.isReminderDisabled(reminder.key)) {
        moderationReminders.showReminder(reminder, toast, navigate)
      }
    }
    
    const data = {
      ...formData,
      weight: formData.weight ? parseFloat(formData.weight) : null,
      height: formData.height ? parseFloat(formData.height) : null,
    }

    setIsSubmitting(true)
    
    if (isEdit) {
      updateMutation.mutate(data)
    } else {
      if (!selectedImages.length) {
        toast.error("Pour apparaître dans les suggestions, ajoutez au moins une photo de votre animal.")
        setIsSubmitting(false)
        return
      }
      createMutation.mutate({ data, images: selectedImages, preferences })
    }
  }

  const activitiesOptions = [
    { value: 'group_walk', label: 'Promenade en groupe' },
    { value: 'playmate', label: 'Compagnon de jeu' },
    { value: 'breeding', label: 'Reproduction' },
    { value: 'social', label: 'Socialisation' },
    { value: 'sport', label: 'Activités sportives' },
    { value: 'owner_meet', label: 'Rencontre de propriétaires' },
    { value: 'training', label: 'Éducation / renforcement comportemental' },
  ]

  const toggleActivity = (value) => {
    setPreferences((prev) => {
      const exists = prev.preferred_activities.includes(value)
      return {
        ...prev,
        preferred_activities: exists
          ? prev.preferred_activities.filter((v) => v !== value)
          : [...prev.preferred_activities, value],
      }
    })
  }

  const handleImagesChange = async (e) => {
    const files = Array.from(e.target.files || [])
    if (!files.length) return

    // Utiliser la validation stricte
    const { validFiles, errors } = validateUploadedFiles(files, {
      // Limite relevée côté client, compression appliquée ensuite
      maxSize: 15 * 1024 * 1024,
      allowedTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'],
    })

    // Afficher les erreurs
    if (errors.length > 0) {
      errors.forEach(error => toast.error(error))
    }

    if (validFiles.length > 0) {
      // Compression légère côté client avant upload, avec fallback silencieux
      try {
        const compressed = await Promise.all(
          validFiles.map((file) => compressImageFile(file, {
            maxWidth: 1920,
            maxHeight: 1920,
            quality: 0.86,
          }))
        )
        setSelectedImages(compressed)
      } catch {
        // En cas de problème de compression, on garde les fichiers validés
        setSelectedImages(validFiles)
      }
    }
  }

  // UX AMÉLIORÉ : Calculer la complétude du profil pour feedback visuel
  const calculateProfileCompleteness = () => {
    if (isEdit) return null // Pas de calcul en édition
    
    let filled = 0
    let total = 0
    
    // Champs obligatoires
    total += 2
    if (formData.name) filled++
    if (formData.type) filled++
    
    // Champs optionnels mais importants
    total += 6
    if (formData.gender) filled++
    if (formData.breed) filled++
    if (formData.age) filled++
    if (formData.description) filled++
    if (selectedImages.length > 0) filled++
    if (formData.is_sterilized !== undefined || formData.has_vaccines !== undefined) filled++
    
    return Math.round((filled / total) * 100)
  }
  
  const profileCompleteness = calculateProfileCompleteness()
  const isProfileComplete = profileCompleteness !== null && profileCompleteness >= 70

  return (
    <div className="pet-form-page">
      <div className="container">
        <div className="page-header">
          <h1>{isEdit ? 'Modifier l\'animal' : 'Créer le profil de votre animal'}</h1>
          {!isEdit && (
            <p className="page-subtitle">
              Un profil complet augmente vos chances de trouver des matches pertinents. 
              {profileCompleteness !== null && (
                <span style={{ display: 'block', marginTop: '0.5rem', fontWeight: 600, color: isProfileComplete ? '#10b981' : '#f59e0b' }}>
                  Profil complété à {profileCompleteness}%
                </span>
              )}
            </p>
          )}
        </div>

        {!formData.is_sterilized && formData.gender === 'female' && (
          <LegalDisclaimer type="breeding" />
        )}

        <div className="card">
          <form onSubmit={handleSubmit} className="pet-form">
            {/* UX AMÉLIORÉ : Section informations de base avec guidance */}
            <div className="form-section">
              <h3 className="form-section-title">
                <span className="section-number">1</span>- 
                Informations de base
              </h3>
              <p className="form-section-hint">
                Les informations marquées d'un * sont obligatoires pour créer le profil.
              </p>
              
            <div className="form-row">
              <div className="form-group">
                  <label htmlFor="pet-name">
                    Nom de l'animal<br />
                    <span className="field-hint">Comment vous l'appelez au quotidien</span>
                  </label>
                <input
                    id="pet-name"
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                    placeholder="ex: Max, Luna, Charlie..."
                />
              </div>

              <div className="form-group">
                  <label htmlFor="pet-type">
                    Type d'animal<br />
                    <span className="field-hint">Chien, chat ou autre</span>
                  </label>
                <select
                    id="pet-type"
                  value={formData.type}
                  onChange={(e) => setFormData({ ...formData, type: e.target.value })}
                  required
                >
                  <option value="dog">Chien</option>
                  <option value="cat">Chat</option>
                  <option value="other">Autre</option>
                </select>
              </div>

              <div className="form-group">
                  <label htmlFor="pet-gender">
                    Sexe (optionnel)<br />
                    <span className="field-hint">Important pour le matching et la reproduction</span>
                  </label>
                <select
                    id="pet-gender"
                  value={formData.gender}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                >
                  <option value="">Non spécifié</option>
                  <option value="male">Mâle</option>
                  <option value="female">Femelle</option>
                </select>
              </div>
            </div>
            </div>

            {/* UX AMÉLIORÉ : Section détails avec guidance */}
            <div className="form-section">
              <h3 className="form-section-title">
                <span className="section-number">2</span>- 
                Détails physiques
              </h3>
              <p className="form-section-hint">
                Plus vous renseignez de détails, plus le matching sera précis.
              </p>

            <div className="form-row">
              <div className="form-group">
                  <label htmlFor="pet-breed">
                    Race (optionnel) <br />
                    <span className="field-hint">ex: Labrador, Persan, Berger Allemand...</span>
                  </label>
                <input
                    id="pet-breed"
                  type="text"
                  value={formData.breed}
                  onChange={(e) => setFormData({ ...formData, breed: e.target.value })}
                    placeholder="ex: Labrador"
                />
              </div>

              <div className="form-group">
                  <label htmlFor="pet-age">
                    Âge (optionnel) <br />
                    <span className="field-hint">ex: 3 ans, 18 mois, 5 ans...</span>
                  </label>
                <input
                    id="pet-age"
                  type="text"
                  value={formData.age}
                  onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                  placeholder="ex: 3 ans"
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                  <label htmlFor="pet-weight">
                    Poids (kg, optionnel) <br />
                    <span className="field-hint">Utile pour le matching de taille</span>
                  </label>
                <input
                    id="pet-weight"
                  type="number"
                  step="0.1"
                  value={formData.weight}
                  onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                    placeholder="ex: 25.5"
                />
              </div>

              <div className="form-group">
                  <label htmlFor="pet-height">
                    Taille (cm, optionnel) <br />
                    <span className="field-hint">Hauteur au garrot</span>
                  </label>
                <input
                    id="pet-height"
                  type="number"
                  step="0.1"
                  value={formData.height}
                  onChange={(e) => setFormData({ ...formData, height: e.target.value })}
                    placeholder="ex: 55"
                />
              </div>
            </div>

            <div className="form-group">
                <label htmlFor="pet-color">
                    Couleur (optionnel)<br />
                  <span className="field-hint">ex: Noir et blanc, Roux, Tricolore...</span>
                </label>
              <input
                  id="pet-color"
                type="text"
                value={formData.color}
                onChange={(e) => setFormData({ ...formData, color: e.target.value })}
                  placeholder="ex: Noir et blanc"
              />
            </div>

            <div className="form-group">
                <label htmlFor="pet-description">
                  Description (optionnel)<br />
                  <span className="field-hint">
                    Décrivez le caractère, les habitudes, ce qui rend votre animal unique. 
                    {formData.description && formData.description.length > 0 && (
                      <span style={{ color: formData.description.length > 100 ? '#10b981' : '#f59e0b' }}>
                        {' '}({formData.description.length} caractères)
                      </span>
                    )}
                  </span>
                </label>
              <textarea
                  id="pet-description"
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={4}
                  placeholder="Décrivez votre animal : caractère, habitudes, ce qui le rend unique..."
                  maxLength={5000}
                />
                {formData.description && (
                  <small style={{ display: 'block', marginTop: '0.25rem', opacity: 0.7 }}>
                    {formData.description.length} / 5000 caractères
                  </small>
                )}
              </div>
            </div>

            {/* UX AMÉLIORÉ : Section santé et statut avec explications */}
            <div className="form-section">
              <h3 className="form-section-title">
                <span className="section-number">3</span>- 
                Santé et statut
              </h3>
              <p className="form-section-hint">
                Ces informations aident les autres propriétaires à mieux connaître votre animal.
              </p>

            <div className="form-checkboxes">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_sterilized}
                  onChange={(e) => setFormData({ ...formData, is_sterilized: e.target.checked })}
                />
                  <div>
                <span>Stérilisé</span><br />
                    <small className="checkbox-hint">Important pour la reproduction et le matching</small>
                  </div>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.has_vaccines}
                  onChange={(e) => setFormData({ ...formData, has_vaccines: e.target.checked })}
                />
                  <div>
                    <span>Vacciné à jour</span><br />
                    <small className="checkbox-hint">Requis pour participer à des activités</small>
                  </div>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_dominant}
                  onChange={(e) => setFormData({ ...formData, is_dominant: e.target.checked })}
                />
                  <div>
                    <span>Caractère dominant</span> <br />
                    <small className="checkbox-hint">Aide à trouver des compagnons compatibles</small>
                  </div>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_pedigree}
                  onChange={(e) => setFormData({ ...formData, is_pedigree: e.target.checked })}
                />
                  <div>
                <span>🏆 Pedigree / LOF</span><br />
                    <small className="checkbox-hint">Certification officielle de race</small>
                  </div>
              </label>
              </div>
            </div>

            {!isEdit && (
              <>
                {/* UX AMÉLIORÉ : Section photos avec guidance claire */}
                <div className="form-section">
                  <h3 className="form-section-title">
                    <span className="section-number">4</span>- 
                    Photos de votre animal
                  </h3>
                  <p className="form-section-hint">
                    <strong>Obligatoire :</strong> Au moins une photo est nécessaire pour que votre animal apparaisse dans les suggestions.
                    <br />
                    <span style={{ fontSize: '0.875rem', opacity: 0.8 }}>
                      💡 Astuce : Ajoutez plusieurs photos sous différents angles pour un meilleur matching.
                    </span>
                  </p>
                  
                <div className="form-group">
                    <label htmlFor="pet-images">
                      Photos (obligatoire)<br />
                      <span className="field-hint">
                        Formats acceptés : JPG, PNG, WebP (max 15 Mo par photo)
                      </span>
                    </label>
                  <input
                      id="pet-images"
                    type="file"
                      accept="image/jpeg,image/jpg,image/png,image/webp,image/gif"
                    multiple
                    onChange={handleImagesChange}
                  />
                    {selectedImages.length > 0 ? (
                      <div className="photo-selection-status is-ready" role="status" aria-live="polite">
                        <p className="status-title">
                          ✓ {selectedImages.length} photo{selectedImages.length > 1 ? 's' : ''} sélectionnée{selectedImages.length > 1 ? 's' : ''}
                        </p>
                        <small className="status-hint">
                          {selectedImages.length === 1 
                            ? 'Ajoutez plus de photos pour améliorer votre profil'
                            : 'Parfait ! Votre profil sera plus attractif.'}
                        </small>
                      </div>
                    ) : (
                      <div className="photo-selection-status is-missing" role="status" aria-live="polite">
                        <p className="status-title">
                          ⚠️ Aucune photo sélectionnée. Ajoutez au moins une photo pour continuer.
                        </p>
                      </div>
                  )}
                  </div>
                </div>

                {/* UX AMÉLIORÉ : Section préférences avec guidance */}
                <div className="form-section preferences-section">
                  <h3 className="form-section-title">
                    <span className="section-number">5</span>- 
                    Préférences de matching
                  </h3>
                  <p className="form-section-hint">
                    Configurez les critères pour trouver les meilleurs matches. 
                    <strong> Vous pourrez toujours les modifier plus tard</strong> depuis la fiche de votre animal.
                  </p>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Taille préférée<br />
                        <span className="field-hint">ex: Moyenne, Grande, Petite...</span>
                      </label>
                      <select
                        value={preferences.preferred_size}
                        onChange={(e) => setPreferences({ ...preferences, preferred_size: e.target.value })}
                      >
                        <option value="any">Toutes</option>
                        <option value="small">Petite</option>
                        <option value="medium">Moyenne</option>
                        <option value="large">Grande</option>
                      </select>
                    </div>

                    <div className="form-group">
                      <label>Type préféré<br />
                        <span className="field-hint">ex: Chien, Chat, Autre...</span>
                      </label>
                      <select
                        value={preferences.preferred_type}
                        onChange={(e) => setPreferences({ ...preferences, preferred_type: e.target.value })}
                      >
                        <option value="any">Tous</option>
                        <option value="dog">Chien</option>
                        <option value="cat">Chat</option>
                        <option value="other">Autre</option>
                      </select>
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Sexe préféré<br />
                      <span className="field-hint">ex: Mâle, Femelle...</span>
                    </label>
                    <select
                      value={preferences.preferred_gender}
                      onChange={(e) => setPreferences({ ...preferences, preferred_gender: e.target.value })}
                    >
                      <option value="any">Tous</option>
                      <option value="male">Mâle</option>
                      <option value="female">Femelle</option>
                    </select>
                    <small>Choisissez le sexe préféré pour le matching (important pour la reproduction)</small>
                  </div>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Âge minimum (années)<br />
                        <span className="field-hint">ex: 1 an, 2 ans, 3 ans...</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        value={preferences.preferred_age_min}
                        onChange={(e) => setPreferences({ ...preferences, preferred_age_min: parseInt(e.target.value) || 0 })}
                      />
                    </div>

                    <div className="form-group">
                      <label>Âge maximum (années)<br />
                        <span className="field-hint">ex: 10 ans, 15 ans, 20 ans...</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        value={preferences.preferred_age_max}
                        onChange={(e) => setPreferences({ ...preferences, preferred_age_max: parseInt(e.target.value) || 20 })}
                      />
                    </div>
                  </div>

                  <div className="form-group">
                    <label>Activités recherchées<br />
                      <span className="field-hint">ex: Promenade en groupe, Compagnon de jeu, Reproduction, Socialisation, Activités sportives, Rencontre de propriétaires, Éducation / renforcement comportemental...</span>
                    </label>
                    <div className="activities-checkboxes">
                      {activitiesOptions.map((activity) => (
                        <label key={activity.value} className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={preferences.preferred_activities.includes(activity.value)}
                            onChange={() => toggleActivity(activity.value)}
                          />
                          <span>{activity.label}</span>
                        </label>
                      ))}
                    </div>
                    <small>
                      Ces activités sont utilisées pour proposer des profils et événements pertinents (matching intelligent).
                    </small>
                  </div>
                </div>
              </>
            )}

            {/* UX AMÉLIORÉ : Actions avec feedback visuel */}
            <div className="form-actions">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="btn btn-ghost"
                disabled={isSubmitting || createMutation.isPending || updateMutation.isPending || isUploadingImages}
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting || createMutation.isPending || updateMutation.isPending || isUploadingImages}
              >
                {isUploadingImages ? (
                  <>
                    <span className="spinner-small"></span>
                    <span>Upload des photos...</span>
                  </>
                ) : createMutation.isPending || updateMutation.isPending ? (
                  <>
                    <span className="spinner-small"></span>
                    <span>Enregistrement...</span>
                  </>
                ) : isEdit ? (
                  '✓ Mettre à jour'
                ) : (
                  <>
                    {!selectedImages.length && '⚠️ '}
                    Créer le profil
                    {profileCompleteness !== null && profileCompleteness < 50 && (
                      <span style={{ fontSize: '0.875rem', opacity: 0.8, marginLeft: '0.5rem' }}>
                        (profil incomplet)
                      </span>
                    )}
                  </>
                )}
              </button>
            </div>
            
            {/* UX AMÉLIORÉ : Aide contextuelle pour nouveaux profils */}
            {!isEdit && profileCompleteness !== null && profileCompleteness < 70 && (
              <div className="profile-hint">
                <p>
                  <strong>💡 Pour un meilleur matching :</strong>
                  <br />
                  Complétez votre profil en ajoutant une description, plusieurs photos et les informations de santé. 
                  Les profils complets reçoivent plus de likes !
                </p>
              </div>
            )}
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

