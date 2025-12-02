import { useState, useRef } from 'react'
import { useParams, Link, useLocation } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { petApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import toast from 'react-hot-toast'
import './PetDetail.scss'

export default function PetDetail() {
  const { id } = useParams()
  const location = useLocation()
  const { user } = useAuthStore()
  const queryClient = useQueryClient()
  const [previewImages, setPreviewImages] = useState([])
  const [uploadProgress, setUploadProgress] = useState({})
  const [uploading, setUploading] = useState(false)
  const fileInputRef = useRef(null)
  const [lightboxImage, setLightboxImage] = useState(null)

  const { data, isLoading, error } = useQuery({
    queryKey: ['pet', id],
    queryFn: async () => {
      return await petApi.getOne(Number(id))
    },
    enabled: !!id,
  })

  const uploadMutation = useMutation({
    mutationFn: ({ file, isPrimary }) => petApi.uploadImage(Number(id), file, isPrimary),
    onSuccess: (_, variables) => {
      const fileName = variables.file.name
      setUploadProgress(prev => ({ ...prev, [fileName]: 100 }))
      setTimeout(() => {
        setUploadProgress(prev => {
          const newProgress = { ...prev }
          delete newProgress[fileName]
          return newProgress
        })
        setPreviewImages(prev => prev.filter(img => img.name !== fileName))
        toast.success('Image ajoutée avec succès')
        // Invalider toutes les queries liées aux pets pour forcer le rechargement
        queryClient.invalidateQueries({ queryKey: ['pet', id] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        setUploading(false)
      }, 500)
    },
    onError: (error, variables) => {
      const fileName = variables.file.name
      setUploadProgress(prev => {
        const newProgress = { ...prev }
        delete newProgress[fileName]
        return newProgress
      })
      setPreviewImages(prev => prev.filter(img => img.name !== fileName))
      toast.error(error.response?.data?.error || 'Erreur lors de l\'upload')
      setUploading(false)
    },
  })

  const deleteImageMutation = useMutation({
    mutationFn: (imageId) => petApi.deleteImage(Number(id), imageId),
    onSuccess: () => {
      toast.success('Image supprimée')
      // Invalider toutes les queries liées aux pets pour forcer le rechargement
      queryClient.invalidateQueries({ queryKey: ['pet', id] })
      queryClient.invalidateQueries({ queryKey: ['pets'] })
    },
    onError: (error) => {
      toast.error(error.response?.data?.error || 'Erreur lors de la suppression')
    },
  })

  const handleImageSelect = (e) => {
    const files = Array.from(e.target.files || [])
    if (files.length === 0) return

    // Vérifier la taille de chaque fichier (max 5MB)
    const validFiles = []
    files.forEach(file => {
      if (file.size > 5 * 1024 * 1024) {
        toast.error(`L'image ${file.name} est trop volumineuse (max 5MB)`)
      } else {
        validFiles.push(file)
      }
    })

    if (validFiles.length === 0) return

    // Créer des prévisualisations
    const newPreviews = validFiles.map(file => ({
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
    console.error('Erreur lors du chargement de l\'animal:', error)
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

  // La réponse du backend est { success: true, data: {...} }
  const pet = data?.data
  const isOwner = pet && user && pet.user_id === user.id
  const fromMatching = location.state?.from === 'matching'

  if (!pet || !pet.id) {
    return (
      <div className="pet-detail-page">
        <div className="container">
          <Link to={fromMatching ? '/matching' : '/pets'} className="back-link">← Retour</Link>
          <div className="error-state">
            <h2>Animal non trouvé</h2>
            <p>L'animal que vous recherchez n'existe pas ou a été supprimé.</p>
            <Link to="/pets" className="btn btn-primary">Retour à la liste</Link>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="pet-detail-page">
      <div className="container">
        <Link to={fromMatching ? '/matching' : '/pets'} className="back-link">← Retour</Link>

        <div className="pet-detail">
          <div className="pet-images">
            {pet.images && pet.images.length > 0 ? (
              <div className="image-gallery">
                {pet.images.map((img) => (
                  <div key={img.id} className="image-item">
                    <img 
                      src={getImageUrl(img.image_url)} 
                      alt={pet.name}
                      onClick={() => setLightboxImage(getImageUrl(img.image_url))}
                      style={{ cursor: 'pointer' }}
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
                ))}
              </div>
            ) : (
              <div className="no-image">🐾 Aucune image</div>
            )}
            {isOwner && (
              <div className="upload-section">
                {/* Prévisualisations avant upload */}
                {previewImages.length > 0 && (
                  <div className="preview-gallery">
                    {previewImages.map((preview) => (
                      <div key={preview.name} className="preview-item">
                        <img src={preview.preview} alt="Preview" />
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
                <Link to={`/pets/${id}/edit`} className="btn btn-outline">
                  Modifier
                </Link>
              )}
            </div>

            <div className="pet-owner card">
              <h3>Propriétaire</h3>
              <div className="pet-owner-content">
                <div className="owner-avatar">
                  {getImageUrl(pet.owner_profile_picture_url) ? (
                    <img src={getImageUrl(pet.owner_profile_picture_url)} alt={pet.owner_first_name} />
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
            <img src={lightboxImage} alt={pet.name} className="lightbox-image" />
          </div>
        </div>
      )}
    </div>
  )
}

