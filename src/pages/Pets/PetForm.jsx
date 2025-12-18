import { useState, useEffect } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { moderationReminders } from '@/services/moderationReminders'
import { validateUploadedFiles, compressImageFile } from '@/lib/utils.js'
import { useSubscriptionLimits } from '@/hooks/useSubscriptionLimits'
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
    onMutate: async () => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      
      // Snapshot de la valeur précédente
      const previousPets = queryClient.getQueryData(['pets'])
      
      return { previousPets }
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

      return { ...response, petId }
    },
    onSuccess: () => {
      setIsSubmitting(false)
      toast.success('Animal, photos et préférences créés avec succès')
      // Invalider toutes les queries liées aux pets pour forcer le rechargement
      queryClient.invalidateQueries({ queryKey: ['pets'] })
      queryClient.invalidateQueries({ queryKey: ['matching'] })
      queryClient.invalidateQueries({ refetchType: 'active' })
      // Attendre un peu pour s'assurer que la navigation se fait après l'invalidation
      setTimeout(() => {
        navigate('/pets')
      }, 100)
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
      
      // Restaurer la valeur précédente en cas d'erreur
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      toast.error(error.response?.data?.error || error.message || 'Erreur lors de la création')
    },
  })

  const updateMutation = useMutation({
    mutationFn: (data) => petApi.update(Number(id), data),
    onMutate: async (data) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      
      // Snapshot des valeurs précédentes
      const previousPet = queryClient.getQueryData(['pet', id])
      const previousPets = queryClient.getQueryData(['pets'])
      
      // Mise à jour optimiste
      queryClient.setQueryData(['pet', id], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data }
        }
      })
      
      queryClient.setQueryData(['pets'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: oldData.data.map(p => 
            p.id === Number(id) ? { ...p, ...data } : p
          )
        }
      })
      
      return { previousPet, previousPets }
    },
    onSuccess: (response) => {
      setIsSubmitting(false)
      if (response.success) {
        toast.success('Animal mis à jour')
        // Invalider pour synchronisation complète
        queryClient.invalidateQueries({ queryKey: ['pet', id] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        queryClient.invalidateQueries({ queryKey: ['matching'] })
      queryClient.invalidateQueries({ refetchType: 'active' })
        // Attendre un peu pour s'assurer que la navigation se fait après l'invalidation
        setTimeout(() => {
          navigate(`/pets/${id}`)
        }, 100)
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
      toast.error(error.response?.data?.error || 'Erreur lors de la mise à jour')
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
      const reminder = moderationReminders.updatePetProfile()
      
      // Ne pas afficher si tous les rappels sont désactivés ou si ce rappel spécifique est désactivé
      // Le service vérifie déjà localStorage pour la persistance
      if (!moderationReminders.areAllRemindersDisabled() && 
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

  return (
    <div className="pet-form-page">
      <div className="container">
        <h1>{isEdit ? 'Modifier l\'animal' : 'Nouvel animal'}</h1>

        {!formData.is_sterilized && formData.gender === 'female' && (
          <LegalDisclaimer type="breeding" />
        )}

        <div className="card">
          <form onSubmit={handleSubmit} className="pet-form">
            <div className="form-row">
              <div className="form-group">
                <label>Nom *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  required
                />
              </div>

              <div className="form-group">
                <label>Type *</label>
                <select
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
                <label>Sexe</label>
                <select
                  value={formData.gender}
                  onChange={(e) => setFormData({ ...formData, gender: e.target.value })}
                >
                  <option value="">Non spécifié</option>
                  <option value="male">Mâle</option>
                  <option value="female">Femelle</option>
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Race</label>
                <input
                  type="text"
                  value={formData.breed}
                  onChange={(e) => setFormData({ ...formData, breed: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label>Âge</label>
                <input
                  type="text"
                  value={formData.age}
                  onChange={(e) => setFormData({ ...formData, age: e.target.value })}
                  placeholder="ex: 3 ans"
                />
              </div>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label>Poids (kg)</label>
                <input
                  type="number"
                  step="0.1"
                  value={formData.weight}
                  onChange={(e) => setFormData({ ...formData, weight: e.target.value })}
                />
              </div>

              <div className="form-group">
                <label>Taille (cm)</label>
                <input
                  type="number"
                  step="0.1"
                  value={formData.height}
                  onChange={(e) => setFormData({ ...formData, height: e.target.value })}
                />
              </div>
            </div>

            <div className="form-group">
              <label>Couleur</label>
              <input
                type="text"
                value={formData.color}
                onChange={(e) => setFormData({ ...formData, color: e.target.value })}
              />
            </div>

            <div className="form-group">
              <label>Description</label>
              <textarea
                value={formData.description}
                onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                rows={4}
              />
            </div>

            <div className="form-checkboxes">
              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_sterilized}
                  onChange={(e) => setFormData({ ...formData, is_sterilized: e.target.checked })}
                />
                <span>Stérilisé</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.has_vaccines}
                  onChange={(e) => setFormData({ ...formData, has_vaccines: e.target.checked })}
                />
                <span>Vacciné</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_dominant}
                  onChange={(e) => setFormData({ ...formData, is_dominant: e.target.checked })}
                />
                <span>Dominant</span>
              </label>

              <label className="checkbox-label">
                <input
                  type="checkbox"
                  checked={formData.is_pedigree}
                  onChange={(e) => setFormData({ ...formData, is_pedigree: e.target.checked })}
                />
                <span>🏆 Pedigree / LOF</span>
              </label>
            </div>

            {!isEdit && (
              <>
                <div className="form-group">
                  <label>Photos de votre animal *</label>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImagesChange}
                  />
                  <small>Ajoutez au moins une photo claire pour améliorer le matching.</small>
                  {selectedImages.length > 0 && (
                    <p className="selected-images-hint">
                      {selectedImages.length} image{selectedImages.length > 1 ? 's' : ''} sélectionnée
                      {selectedImages.length > 1 ? 's' : ''}.
                    </p>
                  )}
                </div>

                <div className="preferences-section">
                  <h3>Préférences de matching</h3>
                  <p className="section-description">
                    Configurez les préférences pour trouver les meilleurs matches pour votre animal.
                  </p>

                  <div className="form-row">
                    <div className="form-group">
                      <label>Taille préférée</label>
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
                      <label>Type préféré</label>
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
                    <label>Sexe préféré</label>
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
                      <label>Âge minimum (années)</label>
                      <input
                        type="number"
                        min="0"
                        max="30"
                        value={preferences.preferred_age_min}
                        onChange={(e) => setPreferences({ ...preferences, preferred_age_min: parseInt(e.target.value) || 0 })}
                      />
                    </div>

                    <div className="form-group">
                      <label>Âge maximum (années)</label>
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
                    <label>Activités recherchées</label>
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

            <div className="form-actions">
              <button
                type="button"
                onClick={() => navigate(-1)}
                className="btn btn-ghost"
              >
                Annuler
              </button>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={isSubmitting || createMutation.isPending || updateMutation.isPending || isUploadingImages}
              >
                {createMutation.isPending || updateMutation.isPending
                  ? 'Enregistrement...'
                  : isEdit
                  ? 'Mettre à jour'
                  : 'Créer'}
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

