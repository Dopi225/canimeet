import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { userApi } from '@/services/api'
import { useAuthStore } from '@/store/authStore'
import { getImageUrl } from '@/lib/imageUtils'
import LazyImage from '@/components/LazyImage/LazyImage'
import toast from 'react-hot-toast'
import './Profile.scss'

export default function Profile() {
  const { user, updateUser } = useAuthStore()
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
  const [isUploadingPicture, setIsUploadingPicture] = useState(false)
  const [formData, setFormData] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    phone_number: user?.phone_number || '',
    city: user?.city || '',
  })

  const { data: profileData } = useQuery({
    queryKey: ['user'],
    queryFn: () => userApi.getProfile(),
    enabled: !!user,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  const { data: statsData } = useQuery({
    queryKey: ['user-stats'],
    queryFn: () => userApi.getStats(),
    enabled: !!user,
    staleTime: 0, // 0 = toujours stale, refetch immédiat après invalidation
    refetchOnWindowFocus: true, // Refetch au retour sur la fenêtre
    refetchOnReconnect: true,
    refetchOnMount: 'always', // Toujours refetch au mount
    retry: 1,
    gcTime: 2 * 60 * 1000,
  })

  const updateMutation = useMutation({
    mutationFn: async (data) => {
      return await userApi.updateProfile(data)
    },
    onMutate: async (data) => {
      await queryClient.cancelQueries({ queryKey: ['user'] })
      const previousProfile = queryClient.getQueryData(['user'])
      queryClient.setQueryData(['user'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, ...data }
        }
      })
      updateUser({ ...user, ...data })
      return { previousProfile }
    },
    onSuccess: (response) => {
      if (response.success && response.data) {
        updateUser(response.data)
        queryClient.invalidateQueries({ queryKey: ['user'] })
        queryClient.invalidateQueries({ refetchType: 'active' })
        toast.success('Profil mis à jour')
        setIsEditing(false)
      } else {
        toast.error('Réponse inattendue du serveur')
      }
    },
    onError: (error, variables, context) => {
      if (context?.previousProfile) {
        queryClient.setQueryData(['user'], context.previousProfile)
      }
      if (user) {
        updateUser(user)
      }
      toast.error(error.response?.data?.error || error.message || 'Erreur lors de la mise à jour')
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    updateMutation.mutate(formData)
  }

  const pictureMutation = useMutation({
    mutationFn: async (file) => {
      setIsUploadingPicture(true)
      const response = await userApi.updateProfilePicture(file)
      setIsUploadingPicture(false)
      return response
    },
    onMutate: async (file) => {
      await queryClient.cancelQueries({ queryKey: ['user'] })
      const previousProfile = queryClient.getQueryData(['user'])
      const tempUrl = URL.createObjectURL(file)
      queryClient.setQueryData(['user'], (oldData) => {
        if (!oldData?.data) return oldData
        return {
          ...oldData,
          data: { ...oldData.data, profile_picture_url: tempUrl }
        }
      })
      updateUser({ ...user, profile_picture_url: tempUrl })
      return { previousProfile, tempUrl }
    },
    onSuccess: (response) => {
      if (response.success && response.data) {
        // Récupérer l'URL complète depuis la réponse
        const profilePictureUrl = response.data.profile_picture_url || response.data.profile_picture_url
        
        // Ajouter un timestamp pour forcer le rechargement de l'image
        const imageUrl = profilePictureUrl 
          ? `${profilePictureUrl}?v=${Date.now()}`
          : null
        
        const updatedUser = {
          ...user,
          ...response.data,
          profile_picture_url: imageUrl
        }
        
        // Mettre à jour le store immédiatement
        updateUser(updatedUser)
        
        // Mettre à jour le cache avec la nouvelle URL versionnée
        queryClient.setQueryData(['user'], (oldData) => {
          if (!oldData?.data) return { data: updatedUser }
          return {
            ...oldData,
            data: { ...oldData.data, ...updatedUser }
          }
        })
        
        // Invalider toutes les queries qui utilisent l'utilisateur
        queryClient.invalidateQueries({ queryKey: ['user'] })
        queryClient.invalidateQueries({ queryKey: ['pets'] })
        queryClient.invalidateQueries({ refetchType: 'active' })
        
        toast.success('Photo de profil mise à jour')
      } else {
        toast.error('Réponse inattendue du serveur pour la photo de profil')
      }
    },
    onError: (error, variables, context) => {
      setIsUploadingPicture(false)
      if (context?.previousProfile) {
        queryClient.setQueryData(['user'], context.previousProfile)
      }
      if (context?.tempUrl) {
        URL.revokeObjectURL(context.tempUrl)
      }
      if (user) {
        updateUser(user)
      }
      toast.error(error.response?.data?.error || error.message || 'Erreur lors du téléversement')
    },
  })

  const handleProfilePictureChange = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    if (!file.type.startsWith('image/')) {
      toast.error('Le fichier sélectionné doit être une image')
      return
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error('L’image est trop volumineuse (max 5 Mo)')
      return
    }

    pictureMutation.mutate(file)
  }

  const profile = profileData?.data || user
  const stats = statsData?.data

  return (
    <div className="profile-page">
      <div className="container">
        {!profile?.profile_picture_url && (
          <div className="card profile-warning-card">
            <div className="card-body">
              <h3>Ajoutez une photo de profil</h3>
              <p>
                Une photo claire de vous aide les autres propriétaires à vous identifier et renforce la confiance.
              </p>
            </div>
          </div>
        )}

        <div className="profile-header">
          <div className="profile-avatar">
            {getImageUrl(profile?.profile_picture_url) ? (
              <LazyImage 
                src={getImageUrl(profile.profile_picture_url)} 
                alt={profile.first_name}
                className="profile-picture"
                placeholder={`${profile?.first_name?.[0] || ''}${profile?.last_name?.[0] || ''}`}
                key={profile?.profile_picture_url} // Force le re-render si l'URL change
              />
            ) : null}
            {!getImageUrl(profile?.profile_picture_url) && (
              <div className="avatar-placeholder">
                {profile?.first_name?.[0]}{profile?.last_name?.[0]}
              </div>
            )}
          </div>
          <div className="profile-info">
            <h1>
              {profile?.first_name} {profile?.last_name}
              {profile?.is_verified && <span className="verified-badge">✔ Vérifié</span>}
            </h1>
            <p className="profile-email">{profile?.email}</p>
            <p className="profile-city">{profile?.city || 'Ville non renseignée'}</p>
            <div className="profile-picture-upload">
              <label className="btn btn-outline btn-sm">
                {profile?.profile_picture_url ? 'Changer la photo' : 'Ajouter une photo'}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleProfilePictureChange}
                  disabled={isUploadingPicture || pictureMutation.isPending}
                  style={{ display: 'none' }}
                />
              </label>
              {isUploadingPicture && <span className="upload-hint">Téléversement en cours...</span>}
            </div>
          </div>
          <button
            onClick={() => {
              if (!isEditing && profile) {
                // Remplir le formulaire lorsqu'on entre en mode édition
                setFormData({
                  first_name: profile.first_name || '',
                  last_name: profile.last_name || '',
                  phone_number: profile.phone_number || '',
                  city: profile.city || '',
                })
              }
              setIsEditing(!isEditing)
            }}
            className="btn btn-outline"
          >
            {isEditing ? 'Annuler' : 'Modifier'}
          </button>
        </div>

        {isEditing ? (
          <div className="card">
            <form onSubmit={handleSubmit} className="profile-form">
              <div className="form-group">
                <label>Prénom</label>
                <input
                  type="text"
                  value={formData.first_name}
                  onChange={(e) => setFormData({ ...formData, first_name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Nom</label>
                <input
                  type="text"
                  value={formData.last_name}
                  onChange={(e) => setFormData({ ...formData, last_name: e.target.value })}
                  required
                />
              </div>
              <div className="form-group">
                <label>Téléphone</label>
                <input
                  type="tel"
                  value={formData.phone_number}
                  onChange={(e) => setFormData({ ...formData, phone_number: e.target.value })}
                />
              </div>
              <div className="form-group">
                <label>Ville</label>
                <input
                  type="text"
                  value={formData.city}
                  onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                />
              </div>
              <button
                type="submit"
                className="btn btn-primary"
                disabled={updateMutation.isPending}
              >
                {updateMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </form>
          </div>
        ) : (
          <div className="card">
            <div className="card-body">
              <h3>Informations personnelles</h3>
              <div className="info-row">
                <span className="info-label">Email:</span>
                <span>{profile?.email}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Téléphone:</span>
                <span>{profile?.phone_number || 'Non renseigné'}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Ville:</span>
                <span>{profile?.city || 'Non renseignée'}</span>
              </div>
              <div className="info-row">
                <span className="info-label">Type de compte:</span>
                <span>{profile?.user_type || 'owner'}</span>
              </div>
            </div>
          </div>
        )}

        {stats && (
          <div className="card profile-stats">
            <div className="card-body">
              <h3>Statistiques</h3>
              <div className="stats-grid">
                <div className="stat-item">
                  <span className="stat-value">{stats.profile_views}</span>
                  <span className="stat-label"> Vues de profil</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.likes_received}</span>
                  <span className="stat-label"> Likes reçus</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.active_matches}</span>
                  <span className="stat-label"> Matches actifs</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.messages_sent}</span>
                  <span className="stat-label"> Messages envoyés</span>
                </div>
                <div className="stat-item">
                  <span className="stat-value">{stats.messages_received}</span>
                  <span className="stat-label"> Messages reçus</span>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

