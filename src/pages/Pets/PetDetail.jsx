import { useState, useRef } from 'react'
import { useParams, Link, useLocation, useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import { validateUploadedFiles, compressImageFile } from '@/lib/utils.js'
import logger from '@/lib/logger.js'
import toast from 'react-hot-toast'
import './PetDetail.scss'

export default function PetDetail() {
  const { id } = useParams()
  const _location = useLocation()
  const navigate = useNavigate()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [previewImages, setPreviewImages] = useState([])
  const [uploadProgress, setUploadProgress] = useState({})
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)
  const [lightboxImage, setLightboxImage] = useState(null)
  const [isDeletingPet, setIsDeletingPet] = useState(false)

  const { data, isLoading, error } = useQuery({
    queryKey: ['pet', id],
    queryFn: async () => {
      return await petApi.getOne(Number(id))
    },
    enabled: !!id,
  })

  const uploadMutation = useMutation({
    mutationFn: ({ file, isPrimary }) => petApi.uploadImage(Number(id), file, isPrimary),
    onMutate: async ({ file, isPrimary }) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      
      // Snapshot des valeurs précédentes
      const previousPet = queryClient.getQueryData(['pet', id])
      
      // Créer une URL temporaire pour l'image
      const tempUrl = URL.createObjectURL(file)
      const tempImage = {
        id: `temp-${Date.now()}`,
        pet_id: Number(id),
        image_url: tempUrl,
        is_primary: isPrimary,
        created_at: new Date().toISOString(),
        _isOptimistic: true
      }
      
      // Mise à jour optimiste : ajouter l'image immédiatement
      queryClient.setQueryData(['pet', id], (oldData) => {
        if (!oldData?.data) return oldData
        const currentImages = oldData.data.images || []
        // Si c'est la photo principale, désactiver les autres
        const updatedImages = isPrimary 
          ? currentImages.map(img => ({ ...img, is_primary: false }))
          : currentImages
        return {
          ...oldData,
          data: {
            ...oldData.data,
            images: [...updatedImages, tempImage],
            profile_picture_url: isPrimary ? tempUrl : oldData.data.profile_picture_url
          }
        }
      })
      
      // Mise à jour optimiste dans la liste des pets
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(pet => {
              if (pet.id === Number(id)) {
                const currentImages = pet.images || []
                const updatedImages = isPrimary 
                  ? currentImages.map(img => ({ ...img, is_primary: false }))
                  : currentImages
                return {
                  ...pet,
                  images: [...updatedImages, tempImage],
                  profile_picture_url: isPrimary ? tempUrl : pet.profile_picture_url
                }
              }
              return pet
            })
          }
        }
      )
      
      return { previousPet, tempUrl, tempImage }
    },
    onSuccess: (response, variables, context) => {
      const fileName = variables.file.name
      setUploadProgress(prev => ({ ...prev, [fileName]: 100 }))
      
      // Utiliser les données complètes du pet retournées par le backend pour synchronisation instantanée
      if (response.success && response.data) {
        // Si le backend retourne les données complètes du pet, les utiliser directement
        if (response.data.pet) {
          // Mettre à jour avec les données complètes du serveur (source de vérité)
          queryClient.setQueryData(['pet', id], {
            success: true,
            data: response.data.pet
          })
          
          // Mettre à jour aussi dans la liste des pets
          queryClient.setQueriesData(
            { queryKey: ['pets'], exact: false },
            (oldData) => {
              if (!oldData?.data) return oldData
              return {
                ...oldData,
                data: oldData.data.map(pet => 
                  pet.id === Number(id) ? response.data.pet : pet
                )
              }
            }
          )
        } else if (response.data.image) {
          // Fallback : si le backend retourne seulement l'image (ancien format)
          const imageData = {
            ...response.data.image,
            image_url: response.data.image.image_url 
              ? `${response.data.image.image_url}?v=${Date.now()}`
              : response.data.image.image_url
          }
          
          queryClient.setQueryData(['pet', id], (oldData) => {
            if (!oldData?.data) return oldData
            const images = oldData.data.images || []
            const updatedImages = images.map(img => 
              img._isOptimistic && img.id === context.tempImage.id
                ? { ...imageData, _isOptimistic: false }
                : img
            )
            return {
              ...oldData,
              data: {
                ...oldData.data,
                images: updatedImages,
                profile_picture_url: imageData.is_primary 
                  ? imageData.image_url 
                  : oldData.data.profile_picture_url
              }
            }
          })
          
          // Mettre à jour aussi dans la liste des pets
          queryClient.setQueriesData(
            { queryKey: ['pets'], exact: false },
            (oldData) => {
              if (!oldData?.data) return oldData
              return {
                ...oldData,
                data: oldData.data.map(pet => {
                  if (pet.id === Number(id)) {
                    const images = pet.images || []
                    const updatedImages = images.map(img => 
                      img._isOptimistic && img.id === context.tempImage.id
                        ? { ...imageData, _isOptimistic: false }
                        : img
                    )
                    return {
                      ...pet,
                      images: updatedImages,
                      profile_picture_url: imageData.is_primary 
                        ? imageData.image_url 
                        : pet.profile_picture_url
                    }
                  }
                  return pet
                })
              }
            }
          )
        }
      }
      
      setUploadProgress(prev => {
        const newProgress = { ...prev }
        delete newProgress[fileName]
        return newProgress
      })
      setPreviewImages(prev => prev.filter(img => img.name !== fileName))
      toast.success('Image ajoutée avec succès')
      setUploading(false)
      
      // Libérer l'URL temporaire
      if (context?.tempUrl) {
        URL.revokeObjectURL(context.tempUrl)
      }
      
      // NE PAS invalider immédiatement - les données sont déjà à jour
      // Invalider seulement après un délai pour synchroniser en arrière-plan
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['pet', id], refetchType: 'none' })
        queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'none' })
      }, 1000)
    },
    onError: (error, variables, context) => {
      const fileName = variables.file.name
      setUploadProgress(prev => {
        const newProgress = { ...prev }
        delete newProgress[fileName]
        return newProgress
      })
      setPreviewImages(prev => prev.filter(img => img.name !== fileName))
      
      // Rollback : restaurer les données précédentes
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      
      // Libérer l'URL temporaire
      if (context?.tempUrl) {
        URL.revokeObjectURL(context.tempUrl)
      }
      
      toast.error(error.response?.data?.error || 'Erreur lors de l\'upload')
      setUploading(false)
    },
  })

  const deleteImageMutation = useMutation({
    mutationFn: (imageId) => petApi.deleteImage(Number(id), imageId),
    onMutate: async (imageId) => {
      // Annuler les requêtes en cours
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'] })
      
      // Snapshot des valeurs précédentes
      const previousPet = queryClient.getQueryData(['pet', id])
      
      // Récupérer l'image à supprimer pour le rollback
      const petData = previousPet?.data
      const imageToDelete = petData?.images?.find(img => img.id === imageId)
      const wasPrimary = imageToDelete?.is_primary
      
      // Mise à jour optimiste : retirer l'image immédiatement
      queryClient.setQueryData(['pet', id], (oldData) => {
        if (!oldData?.data) return oldData
        const images = (oldData.data.images || []).filter(img => img.id !== imageId)
        // Si on supprime l'image principale, prendre la première image restante comme principale
        let profilePictureUrl = oldData.data.profile_picture_url
        if (wasPrimary && images.length > 0) {
          const newPrimary = images[0]
          profilePictureUrl = newPrimary.image_url
          images[0] = { ...newPrimary, is_primary: true }
        } else if (wasPrimary && images.length === 0) {
          profilePictureUrl = null
        }
        return {
          ...oldData,
          data: {
            ...oldData.data,
            images,
            profile_picture_url: profilePictureUrl
          }
        }
      })
      
      // Mise à jour optimiste dans la liste des pets
      queryClient.setQueriesData(
        { queryKey: ['pets'], exact: false },
        (oldData) => {
          if (!oldData?.data) return oldData
          return {
            ...oldData,
            data: oldData.data.map(pet => {
              if (pet.id === Number(id)) {
                const images = (pet.images || []).filter(img => img.id !== imageId)
                let profilePictureUrl = pet.profile_picture_url
                if (wasPrimary && images.length > 0) {
                  const newPrimary = images[0]
                  profilePictureUrl = newPrimary.image_url
                  images[0] = { ...newPrimary, is_primary: true }
                } else if (wasPrimary && images.length === 0) {
                  profilePictureUrl = null
                }
                return {
                  ...pet,
                  images,
                  profile_picture_url: profilePictureUrl
                }
              }
              return pet
            })
          }
        }
      )
      
      return { previousPet, imageToDelete }
    },
    onSuccess: (response, imageId, context) => {
      // 🔥 FIX UX : Feedback amélioré si image principale supprimée
      const wasPrimary = context?.imageToDelete?.is_primary
      if (wasPrimary && response.data?.pet?.images?.length > 0) {
        toast.success('Image principale supprimée. Une nouvelle image principale a été sélectionnée.', {
          duration: 4000,
        })
      } else {
      toast.success('Image supprimée')
      }
      
      // Utiliser les données complètes du pet retournées par le backend pour synchronisation instantanée
      if (response.success && response.data?.pet) {
        // Mettre à jour avec les données complètes du serveur (source de vérité)
        queryClient.setQueryData(['pet', id], {
          success: true,
          data: response.data.pet
        })
        
        // Mettre à jour aussi dans la liste des pets
        queryClient.setQueriesData(
          { queryKey: ['pets'], exact: false },
          (oldData) => {
            if (!oldData?.data) return oldData
            return {
              ...oldData,
              data: oldData.data.map(pet => 
                pet.id === Number(id) ? response.data.pet : pet
              )
            }
          }
        )
      }
      
      // NE PAS invalider immédiatement - les données sont déjà à jour
      // Invalider seulement après un délai pour synchroniser en arrière-plan
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['pet', id], refetchType: 'none' })
        queryClient.invalidateQueries({ queryKey: ['pets'], refetchType: 'none' })
      }, 1000)
    },
    onError: (error, variables, context) => {
      // Rollback : restaurer les données précédentes
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    },
  })

  const handleImageSelect = async (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return
 
    // Utiliser la validation stricte
    const { validFiles, errors } = validateUploadedFiles(files, {
      maxSize: 15 * 1024 * 1024,
      allowedTypes: ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'],
    })

    // Afficher les erreurs
    if (errors.length > 0) {
      errors.forEach(error => toast.error(error))
    }

    if (validFiles.length === 0) {
      if (e.target) e.target.value = '' // Réinitialiser l'input
      return
    }

    // Compression légère côté client avant upload, avec fallback silencieux
    let filesToUse = validFiles
    try {
      const compressed = await Promise.all(
        validFiles.map((file) => compressImageFile(file, {
          maxWidth: 1920,
          maxHeight: 1920,
          quality: 0.86,
        }))
      )
      filesToUse = compressed
    } catch {
      // Garder les fichiers validés si la compression échoue
      filesToUse = validFiles
    }

    // Créer des prévisualisations
    const newPreviews = filesToUse.map(file => ({
      file,
      name: file.name,
      preview: URL.createObjectURL(file),
    }))
    setPreviewImages(prev => [...prev, ...newPreviews])
  }

  const handleRemovePreview = (previewName) => {
    setPreviewImages(prev => {
      const updated = prev.filter(img => img.name !== previewName)
      // Libérer l'URL de l'objet
      const removed = prev.find(img => img.name === previewName)
      if (removed) {
        URL.revokeObjectURL(removed.preview)
      }
      return updated
    })
  }

  const handleUploadAll = () => {
    if (previewImages.length === 0) return

    const pet = data?.data
    const isFirstImage = pet?.images?.length === 0

    setUploading(true)
    
    // Uploader chaque image avec un indicateur de progression simulé
    previewImages.forEach((preview, index) => {
      const isPrimary = isFirstImage && index === 0
      
      // Simuler la progression (0% -> 50% -> 100%)
      setUploadProgress(prev => ({ ...prev, [preview.name]: 0 }))
      setTimeout(() => {
        setUploadProgress(prev => ({ ...prev, [preview.name]: 50 }))
      }, 100)
      
      uploadMutation.mutate({ file: preview.file, isPrimary })
    })
  }


  const handleDeleteImage = (imageId) => {
    if (confirm('Êtes-vous sûr de vouloir supprimer cette image ?')) {
      deleteImageMutation.mutate(imageId)
    }
  }

  const deletePetMutation = useMutation({
    mutationFn: () => petApi.delete(Number(id)),
    onMutate: async () => {
      setIsDeletingPet(true)
      await queryClient.cancelQueries({ queryKey: ['pet', id] })
      await queryClient.cancelQueries({ queryKey: ['pets'] })

      const previousPet = queryClient.getQueryData(['pet', id])
      const previousPets = queryClient.getQueryData(['pets'])
      const previousPetsByUser = user?.id ? queryClient.getQueryData(['pets', { user_id: user.id }]) : undefined

      const removePetFromList = (oldData) => {
        if (!oldData?.data) return oldData
        const filtered = oldData.data.filter((p) => p.id !== Number(id))
        const wasActive = previousPet?.data?.is_matching_active
        if (wasActive && filtered.length > 0) {
          return {
            ...oldData,
            data: filtered.map((p, index) =>
              index === 0 ? { ...p, is_matching_active: true } : { ...p, is_matching_active: false }
            ),
          }
        }
        return { ...oldData, data: filtered }
      }
      queryClient.setQueryData(['pets'], removePetFromList)
      if (user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], removePetFromList)
      }

      return { previousPet, previousPets, previousPetsByUser }
    },
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ['pet', id] })
      queryClient.invalidateQueries({ queryKey: ['matching'], exact: false })
      toast.success('Animal supprimé', { duration: 3000 })
      navigate('/pets')
    },
    onError: (error, _vars, context) => {
      if (context?.previousPet) {
        queryClient.setQueryData(['pet', id], context.previousPet)
      }
      if (context?.previousPets) {
        queryClient.setQueryData(['pets'], context.previousPets)
      }
      if (context?.previousPetsByUser != null && user?.id) {
        queryClient.setQueryData(['pets', { user_id: user.id }], context.previousPetsByUser)
      }
      toast.error(error?.response?.data?.error || 'Erreur lors de la suppression de l’animal')
      setIsDeletingPet(false)
    },
    onSettled: () => {
      setIsDeletingPet(false)
    },
  })

  // La réponse du backend est { success: true, data: {...} }
  const pet = data?.data
  const isOwner = pet && user && pet.user_id === user.id

  if (isLoading) {
    return (
      <div className="pet-detail-page">
        <div className="container">
          <div className="loading-state">Chargement...</div>
        </div>
      </div>
    )
  }

  if (error) {
    logger.error('Erreur lors du chargement de l\'animal:', error)
    return (
      <div className="pet-detail-page">
        <div className="container">
          <div className="error-state">
            <h2>Erreur lors du chargement</h2>
            <p>{error.response?.data?.error || error.message || 'Une erreur est survenue'}</p>
            <Link to="/pets" className="btn btn-primary">Retour à la liste</Link>
          </div>
        </div>
      </div>
    )
  }

  if (!pet || !pet.id) {
    return (
      <div className="pet-detail-page">
        <div className="container">
          <button
            onClick={() => {
              if (window.history.length > 1) {
                navigate(-1)
              } else {
                navigate('/pets')
              }
            }}
            className="back-link"
          >
            Retour
          </button>
          <div className="error-state">
            <h2>Animal non trouvé</h2>
            <p>L'animal que vous recherchez n'existe pas ou a été supprimé.</p>
            <Link to="/pets" className="btn btn-primary">Retour à la liste</Link>
          </div>
        </div>
      </div>
    )
  }

  const handleDeletePet = () => {
    if (!isOwner || isDeletingPet) return
    // 🔥 FIX UX : Confirmation améliorée avec nom de l'animal
    const petName = pet?.name || 'cet animal'
    const isActive = pet?.is_matching_active
    const confirmed = window.confirm(
      `Êtes-vous sûr de vouloir supprimer définitivement ${petName} ?\n\n` +
      (isActive 
        ? "⚠️ Cet animal est actuellement actif pour le matching. Un autre animal sera automatiquement activé.\n\n"
        : "") +
      "Cette action supprimera également ses photos, préférences et données de matching associées."
    )
    if (!confirmed) return
    deletePetMutation.mutate()
  }

  // ------------------------------------------------------------
  // UX: "profil prêt" (sans modifier la logique métier)
  // ------------------------------------------------------------
  const imagesCount = Array.isArray(pet?.images) ? pet.images.length : 0
  const hasPhoto = !!pet?.profile_picture_url || imagesCount > 0
  const hasDescription = !!(pet?.description && String(pet.description).trim().length >= 20)
  const prefs = pet?.preferences
  const hasPreferences = !!(
    prefs &&
    (
      prefs.preferred_type ||
      prefs.preferred_size ||
      prefs.preferred_gender ||
      (Array.isArray(prefs.preferred_breeds) && prefs.preferred_breeds.length > 0) ||
      (Array.isArray(prefs.preferred_activities) && prefs.preferred_activities.length > 0) ||
      prefs.preferred_age_min !== undefined ||
      prefs.preferred_age_max !== undefined
    )
  )
  // NOTE: le statut "actif" se gère sur l’écran "Mes Animaux" (pour éviter les ambiguïtés).
  const readinessScore = [hasPhoto, hasDescription, hasPreferences].filter(Boolean).length

  return (
    <div className="pet-detail-page">
      <div className="container">
        <button onClick={() => {
          // 🔥 BUG 1 FIX : Utiliser l'historique réel, fallback seulement si historique vide
          if (window.history.length > 1) {
            navigate(-1)
          } else {
            navigate('/pets')
          }
        }}
        className="back-link"
      >
        Retour
      </button>

        <div className="pet-detail">
          <div className="pet-images">
            {pet.images && pet.images.length > 0 ? (
              <div className="image-gallery">
                {pet.images.map((img) => {
                  // Utiliser l'URL telle quelle depuis la base de données (déjà au bon format)
                  const imageUrl = img.image_url 
                    ? (img.image_url.startsWith('/uploads') ? `/api${img.image_url}` : 
                       img.image_url.startsWith('/api') ? img.image_url : 
                       img.image_url.startsWith('http') ? img.image_url : `/api/uploads/${img.image_url}`)
                    : null
                  
                  return (
                    <div key={img.id} className="image-item">
                      <LazyImage
                        src={imageUrl} 
                        alt={pet.name}
                        className="pet-image-gallery"
                        onClick={() => setLightboxImage(imageUrl)}
                        style={{ cursor: 'pointer' }}
                        aspectRatio="1 / 1"
                      />
                      {img.is_primary && <span className="primary-badge">Principale</span>}
                      {isOwner && (
                        <button
                          className="delete-image-btn"
                          onClick={() => handleDeleteImage(img.id)}
                          disabled={deleteImageMutation.isPending}
                        >
                          ×
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            ) : (
              <div className="no-image">🐾 Aucune image</div>
            )}
            {isOwner && (
              <div className="upload-section">
                {/* Prévisualisations avant upload */}
                {previewImages.length > 0 && (
                  <div className="preview-gallery" role="status" aria-live="polite">
                    {previewImages.map((preview) => (
                      <div key={preview.name} className="preview-item">
                        <img src={preview.preview} alt={`Prévisualisation ${preview.name}`} loading="lazy" />
                        <button
                          type="button"
                          className="remove-preview-btn"
                          onClick={() => handleRemovePreview(preview.name)}
                          disabled={uploading}
                        >
                          ×
                        </button>
                        {uploadProgress[preview.name] !== undefined && (
                          <div className="progress-bar">
                            <div
                              className="progress-fill"
                              style={{ width: `${uploadProgress[preview.name]}%` }}
                            />
                          </div>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn btn-primary upload-all-btn"
                      onClick={handleUploadAll}
                      disabled={uploading}
                    >
                      {uploading ? 'Upload en cours...' : `Uploader ${previewImages.length} image${previewImages.length > 1 ? 's' : ''}`}
                    </button>
                  </div>
                )}
                
                {/* Bouton pour sélectionner des images */}
                <label className="upload-btn">
                  {uploading ? 'Upload en cours...' : '+ Ajouter des images'}
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={handleImageSelect}
                    disabled={uploading}
                    style={{ display: 'none' }}
                  />
                </label>
                <p className="upload-hint">
                  La première photo ajoutée devient votre photo principale.
                </p>
              </div>
            )}
          </div>

          <div className="pet-content">
            <div className="pet-header">
              <div>
                <h1>{pet.name}</h1>
                {pet.is_pedigree && (
                  <span className="pedigree-badge-inline" title="Animal avec pedigree">
                    🏆 Pedigree / LOF
                  </span>
                )}
              </div>
              {isOwner && (
                <div className="pet-header-actions">
                  <Link to={`/pets/${id}/edit`} className="btn btn-outline">
                    Modifier
                  </Link>
                  <button
                    type="button"
                    className="btn btn-ghost btn-danger"
                    onClick={handleDeletePet}
                    disabled={isDeletingPet || deletePetMutation.isPending}
                  >
                    {isDeletingPet || deletePetMutation.isPending ? 'Suppression…' : 'Supprimer'}
                  </button>
                </div>
              )}
            </div>

            {isOwner && (
              <div className="pet-readiness-panel">
                <div className="pet-readiness-panel__top">
                  <div className="pet-readiness-panel__badge">
                    {readinessScore >= 2 ? '✅' : '📝'} Profil {readinessScore >= 2 ? 'bien avancé' : 'à compléter'} ({readinessScore}/3)
                  </div>
                  <div className="pet-readiness-panel__hint">
                    Une photo nette + 2 phrases de description suffisent pour démarrer.
                  </div>
                </div>

                <div className="pet-readiness-panel__items">
                  <span className={hasPhoto ? 'ok' : 'todo'}>📷 Photo{imagesCount > 1 ? ` (${imagesCount})` : ''}</span>
                  <span className={hasDescription ? 'ok' : 'todo'}>✍️ Description</span>
                  <span className={hasPreferences ? 'ok' : 'todo'}>🎯 Préférences</span>
                </div>

                <div className="pet-readiness-panel__actions">
                  {!hasPhoto && (
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Ajouter une photo
                    </button>
                  )}
                  {!hasDescription && (
                    <Link to={`/pets/${id}/edit`} className="btn btn-sm btn-outline">
                      Ajouter une description
                    </Link>
                  )}
                  {!hasPreferences && (
                    <Link to={`/pets/${id}/preferences`} className="btn btn-sm btn-outline">
                      Régler les préférences
                    </Link>
                  )}
                  <Link to="/pets" className="btn btn-sm btn-ghost" title="Choisir l’animal actif pour le matching">
                    Choisir l’animal actif
                  </Link>
                </div>
              </div>
            )}

            <div className="pet-owner card">
              <h3>Propriétaire</h3>
              <div className="pet-owner-content">
                <div className="owner-avatar">
                  {getImageUrl(pet.owner_profile_picture_url) ? (
                    <LazyImage 
                      src={getImageUrl(pet.owner_profile_picture_url)} 
                      alt={pet.owner_first_name}
                      placeholder={`${pet.owner_first_name?.[0] || ''}${pet.owner_last_name?.[0] || ''}`}
                    />
                  ) : (
                    <div className="avatar-placeholder">
                      {pet.owner_first_name?.[0]}
                      {pet.owner_last_name?.[0]}
                    </div>
                  )}
                </div>
                <div className="owner-info">
                  <p className="owner-name">
                    {pet.owner_first_name} {pet.owner_last_name}
                  </p>
                  <p className="owner-city">
                    {pet.owner_city || 'Ville non renseignée'}
                  </p>
                </div>
              </div>
            </div>

            <div className="pet-info-grid">
              <div className="info-item">
                <span className="label">Type:</span>
                <span className="value">{pet.type}</span>
              </div>
              <div className="info-item">
                <span className="label">Sexe:</span>
                <span className="value">
                  {pet.gender === 'male' ? 'Mâle' : pet.gender === 'female' ? 'Femelle' : 'Non spécifié'}
                </span>
              </div>
              <div className="info-item">
                <span className="label">Race:</span>
                <span className="value">{pet.breed || 'Non spécifiée'}</span>
              </div>
              <div className="info-item">
                <span className="label">Âge:</span>
                <span className="value">{pet.age || 'Non spécifié'}</span>
              </div>
              <div className="info-item">
                <span className="label">Poids:</span>
                <span className="value">{pet.weight ? `${pet.weight} kg` : 'Non spécifié'}</span>
              </div>
              <div className="info-item">
                <span className="label">Taille:</span>
                <span className="value">{pet.height ? `${pet.height} cm` : 'Non spécifiée'}</span>
              </div>
              <div className="info-item">
                <span className="label">Couleur:</span>
                <span className="value">{pet.color || 'Non spécifiée'}</span>
              </div>
              <div className="info-item">
                <span className="label">Stérilisé:</span>
                <span className="value">{pet.is_sterilized ? 'Oui' : 'Non'}</span>
              </div>
              <div className="info-item">
                <span className="label">Vacciné:</span>
                <span className="value">{pet.has_vaccines ? 'Oui' : 'Non'}</span>
              </div>
              <div className="info-item">
                <span className="label">Dominant:</span>
                <span className="value">{pet.is_dominant ? 'Oui' : 'Non'}</span>
              </div>
              <div className="info-item">
                <span className="label">Pedigree / LOF:</span>
                <span className="value">{pet.is_pedigree ? 'Oui' : 'Non'}</span>
              </div>
            </div>

            {pet.description && (
              <div className="pet-description">
                <h3>Description</h3>
                <p>{pet.description}</p>
              </div>
            )}

            {pet.preferences && (
              <div className="pet-preferences">
                <h3>Préférences de matching</h3>
                <div className="preferences-list">
                  <div className="pref-item">
                    <span>Taille préférée:</span>
                    <span>
                      {pet.preferences.preferred_size === 'any' ? 'Toutes' : 
                       pet.preferences.preferred_size === 'small' ? 'Petite' :
                       pet.preferences.preferred_size === 'medium' ? 'Moyenne' : 'Grande'}
                    </span>
                  </div>
                  <div className="pref-item">
                    <span>Type préféré:</span>
                    <span>
                      {pet.preferences.preferred_type === 'any' ? 'Tous' :
                       pet.preferences.preferred_type === 'dog' ? 'Chien' :
                       pet.preferences.preferred_type === 'cat' ? 'Chat' : 'Autre'}
                    </span>
                  </div>
                  <div className="pref-item">
                    <span>Sexe préféré:</span>
                    <span>
                      {pet.preferences.preferred_gender === 'any' ? 'Tous' :
                       pet.preferences.preferred_gender === 'male' ? 'Mâle' : 'Femelle'}
                    </span>
                  </div>
                  {(pet.preferences.preferred_age_min !== null || pet.preferences.preferred_age_max !== null) && (
                    <div className="pref-item">
                      <span>Âge préféré:</span>
                      <span>
                        {pet.preferences.preferred_age_min || 0} - {pet.preferences.preferred_age_max || 20} ans
                      </span>
                    </div>
                  )}
                </div>
                {isOwner && (
                  <Link to={`/pets/${id}/preferences`} className="btn btn-outline btn-sm">
                    Modifier les préférences
                  </Link>
                )}
              </div>
            )}

            {pet.gender === 'female' && (
              <div className="pet-heat-period">
                <h3>Périodes de chaleurs ♀️</h3>
                {pet.heat_period ? (
                  <div className="heat-info">
                    {pet.heat_period.is_tracking ? (
                      <>
                        {pet.heat_period.last_heat_period && (
                          <div className="info-item">
                            <span className="label">Dernière période:</span>
                            <span className="value">{new Date(pet.heat_period.last_heat_period).toLocaleDateString('fr-FR')}</span>
                          </div>
                        )}
                        {pet.heat_period.next_heat_period && (
                          <div className="info-item">
                            <span className="label">Prochaine période:</span>
                            <span className="value">{new Date(pet.heat_period.next_heat_period).toLocaleDateString('fr-FR')}</span>
                          </div>
                        )}
                        <div className="info-item">
                          <span className="label">Cycle:</span>
                          <span className="value">{pet.heat_period.cycle_length} jours</span>
                        </div>
                      </>
                    ) : (
                      <p className="heat-status">Suivi non activé</p>
                    )}
                  </div>
                ) : (
                  <p className="heat-status">Aucune information de période de chaleur enregistrée</p>
                )}
                {isOwner && (
                  <Link to={`/pets/${id}/heat-period`} className="btn btn-outline btn-sm">
                    {pet.heat_period ? 'Gérer les périodes' : 'Ajouter le suivi des périodes'}
                  </Link>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox pour les images */}
      {lightboxImage && (
        <div 
          className="lightbox-overlay"
          onClick={() => setLightboxImage(null)}
        >
          <div className="lightbox-content" onClick={(e) => e.stopPropagation()}>
            <button 
              className="lightbox-close"
              onClick={() => setLightboxImage(null)}
              aria-label="Fermer"
            >
              ×
            </button>
            <LazyImage src={lightboxImage} alt={pet.name} className="lightbox-image" />
          </div>
        </div>
      )}
    </div>
  )
}

